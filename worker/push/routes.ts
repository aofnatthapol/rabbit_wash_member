import { Hono } from "hono";
import { z } from "zod";
import { allShopNotificationTopics } from "../../shared/shop-notifications";
import { requireRole, type AccountContext } from "../accounts/account-routes";
import { readJson } from "../http";
import { pushKeys, supportedPushEndpoint } from "./config";

const push = new Hono<AccountContext>();
const admin = requireRole("admin");
const endpoint = z.string().max(2048).refine(supportedPushEndpoint);
const device = z.strictObject({ endpoint });
const subscription = device.extend({
  keys: z.strictObject({
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
  topics: z.number().int().min(1).max(allShopNotificationTopics),
});
const liveSession = `EXISTS (SELECT 1 FROM session s JOIN users u ON u.id=s.userId
  WHERE s.id=? AND u.id=? AND u.role='admin' AND u.active=1 AND julianday(s.expiresAt)>julianday('now'))`;
const availableSlot = `(SELECT count(*) FROM active_shop_push_subscriptions WHERE user_id=?) < 5`;

// Cached member clients recognize a null key as disabled.
push.get("/member/push/config", requireRole("member"), (c) => c.json({ publicKey: null }));
push.get("/admin/push/config", admin, (c) => c.json({ publicKey: pushKeys(c.env)?.publicKey ?? null }));

push.post("/admin/push/status", admin, async (c) => {
  const input = device.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_subscription" }, 400);
  const found = await c.env.DB.prepare(`SELECT topics FROM active_shop_push_subscriptions WHERE endpoint=? AND user_id=? AND session_id=?`)
    .bind(input.data.endpoint, c.var.userId, c.var.sessionId).first<{ topics: number }>();
  return c.json({ topics: found?.topics ?? 0 });
});

push.post("/admin/push/subscribe", admin, async (c) => {
  if (!pushKeys(c.env)) return c.json({ error: "push_unavailable" }, 503);
  const limit = await c.env.AUTH_RATE_LIMIT.limit({ key: "push-subscribe:" + c.var.userId });
  if (!limit.success) return c.json({ error: "try_again_later" }, 429);
  const input = subscription.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_subscription" }, 400);
  const { endpoint: url, keys, topics } = input.data;
  const { userId, sessionId } = c.var;
  const db = c.env.DB;
  const [, , updated] = await db.batch([
    // Match both device keys before replacing an enrollment from another session and discarding its queued jobs.
    db.prepare(`DELETE FROM shop_push_subscriptions
      WHERE endpoint=? AND p256dh=? AND auth=? AND session_id<>? AND ${liveSession}
      AND (${availableSlot} OR (user_id=? AND EXISTS (SELECT 1 FROM active_shop_push_subscriptions a WHERE a.id=shop_push_subscriptions.id)))`)
      .bind(url, keys.p256dh, keys.auth, sessionId, sessionId, userId, userId, userId),
    db.prepare(`INSERT INTO shop_push_subscriptions (id, user_id, session_id, endpoint, p256dh, auth, topics)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${liveSession} AND ${availableSlot} ON CONFLICT(endpoint) DO NOTHING`)
      .bind(crypto.randomUUID(), userId, sessionId, url, keys.p256dh, keys.auth, topics, sessionId, userId, userId),
    db.prepare(`UPDATE shop_push_subscriptions SET topics=?
      WHERE endpoint=? AND user_id=? AND session_id=? AND p256dh=? AND auth=? AND ${liveSession}
      RETURNING topics`)
      .bind(topics, url, userId, sessionId, keys.p256dh, keys.auth, sessionId, userId),
    db.prepare(`DELETE FROM shop_push_outbox WHERE subscription_id IN (
      SELECT id FROM active_shop_push_subscriptions WHERE endpoint=? AND user_id=? AND session_id=? AND topics=?
    ) AND (topic & ?) = 0`).bind(url, userId, sessionId, topics, topics),
  ]);
  if (!updated.results.length) return c.json({ error: "subscription_unavailable" }, 409);
  return c.json({ topics });
});

push.post("/admin/push/unsubscribe", admin, async (c) => {
  const input = device.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_subscription" }, 400);
  await c.env.DB.prepare("DELETE FROM shop_push_subscriptions WHERE endpoint=? AND user_id=? AND session_id=?")
    .bind(input.data.endpoint, c.var.userId, c.var.sessionId).run();
  return c.json({ topics: 0 });
});

export default push;
