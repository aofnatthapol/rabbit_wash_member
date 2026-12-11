import { Hono } from "hono";
import { z } from "zod";
import { requireRole, type AccountContext } from "../accounts/account-routes";
import { readJson } from "../http";
import { pushKeys, supportedPushEndpoint } from "./config";

const push = new Hono<AccountContext>();
const member = requireRole("member");
const endpoint = z.string().max(2048).refine(supportedPushEndpoint);
const device = z.strictObject({ endpoint });
const subscription = device.extend({ keys: z.strictObject({
  p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
}) });
const liveSession = `EXISTS (SELECT 1 FROM session s JOIN users u ON u.id=s.userId
  WHERE s.id=? AND u.id=? AND u.role='member' AND u.active=1 AND julianday(s.expiresAt)>julianday('now'))`;
const availableSlot = `(SELECT count(*) FROM push_subscriptions WHERE member_id=?) < 5`;

push.get("/member/push/config", member, (c) => c.json({ publicKey: pushKeys(c.env)?.publicKey ?? null }));

push.post("/member/push/status", member, async (c) => {
  const input = device.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_subscription" }, 400);
  const found = await c.env.DB.prepare(`SELECT 1 FROM push_subscriptions WHERE endpoint=? AND member_id=? AND session_id=?`)
    .bind(input.data.endpoint, c.var.userId, c.var.sessionId).first();
  return c.json({ subscribed: found !== null });
});

push.post("/member/push/subscribe", member, async (c) => {
  if (!pushKeys(c.env)) return c.json({ error: "push_unavailable" }, 503);
  const limit = await c.env.AUTH_RATE_LIMIT.limit({ key: "push-subscribe:" + c.var.userId });
  if (!limit.success) return c.json({ error: "try_again_later" }, 429);
  const input = subscription.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_subscription" }, 400);
  const { endpoint: url, keys } = input.data;
  const { userId, sessionId } = c.var;
  const db = c.env.DB;
  const [, , stored] = await db.batch([
    // Re-enrolling the same browser needs both subscription keys. Deleting the old row drops its pending jobs.
    db.prepare(`DELETE FROM push_subscriptions
      WHERE endpoint=? AND p256dh=? AND auth=? AND session_id<>? AND ${liveSession}
      AND (member_id=? OR ${availableSlot})`)
      .bind(url, keys.p256dh, keys.auth, sessionId, sessionId, userId, userId, userId),
    db.prepare(`INSERT INTO push_subscriptions (id, member_id, session_id, endpoint, p256dh, auth)
      SELECT ?, ?, ?, ?, ?, ? WHERE ${liveSession} AND ${availableSlot} ON CONFLICT(endpoint) DO NOTHING`)
      .bind(crypto.randomUUID(), userId, sessionId, url, keys.p256dh, keys.auth, sessionId, userId, userId),
    db.prepare(`SELECT 1 FROM push_subscriptions WHERE endpoint=? AND member_id=? AND session_id=? AND p256dh=? AND auth=?`)
      .bind(url, userId, sessionId, keys.p256dh, keys.auth),
  ]);
  if (!stored.results.length) return c.json({ error: "subscription_unavailable" }, 409);
  return c.json({ subscribed: true });
});

push.post("/member/push/unsubscribe", member, async (c) => {
  const input = device.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_subscription" }, 400);
  await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint=? AND member_id=? AND session_id=?")
    .bind(input.data.endpoint, c.var.userId, c.var.sessionId).run();
  return c.json({ subscribed: false });
});

export default push;
