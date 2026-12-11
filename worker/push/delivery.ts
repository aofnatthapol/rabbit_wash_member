import { buildPushPayload } from "@block65/webcrypto-web-push";
import { pushKeys, supportedPushEndpoint } from "./config";

const maxAge = 60 * 60;
const maxAttempts = 5;

type Job = { id: number; subscription_id: string; topic: number; attempts: number };
type Device = { endpoint: string; p256dh: string; auth: string };

export async function deliverShopPush(env: Env) {
  const vapid = pushKeys(env);
  if (!vapid) return;
  const now = Math.floor(Date.now() / 1000);
  const db = env.DB;
  const [, , claim] = await db.batch([
    db.prepare(`DELETE FROM shop_push_subscriptions WHERE id IN (
      SELECT p.id FROM shop_push_subscriptions p
      WHERE NOT EXISTS (SELECT 1 FROM active_shop_push_subscriptions active WHERE active.id=p.id) LIMIT 50
    )`),
    db.prepare(`DELETE FROM shop_push_outbox WHERE id IN (
      SELECT id FROM shop_push_outbox
      WHERE created_at<=? OR (attempts>=? AND due_at<=?) LIMIT 50
    )`).bind(now - maxAge, maxAttempts, now),
    db.prepare(`UPDATE shop_push_outbox SET attempts=attempts+1, due_at=?
      WHERE id IN (
        SELECT id FROM shop_push_outbox
        WHERE due_at<=? AND created_at>? AND attempts<? ORDER BY due_at, id LIMIT 4
      ) RETURNING id, subscription_id, topic, attempts`)
      .bind(now + 60, now, now - maxAge, maxAttempts),
  ]);

  await Promise.all((claim.results as Job[]).map(async (job) => {
    const { id, subscription_id: subscription, topic, attempts } = job;
    const device = await db.prepare(`SELECT p.endpoint, p.p256dh, p.auth
      FROM shop_push_outbox o JOIN active_shop_push_subscriptions p ON p.id=o.subscription_id
      WHERE o.id=? AND o.attempts=? AND (p.topics & o.topic) != 0`)
      .bind(id, attempts).first<Device>();
    const finish = () => db.prepare("DELETE FROM shop_push_outbox WHERE id=? AND attempts=?")
      .bind(id, attempts).run();
    if (!device) { await finish(); return; }
    if (!supportedPushEndpoint(device.endpoint)) {
      await db.prepare("DELETE FROM shop_push_subscriptions WHERE id=?").bind(subscription).run();
      return;
    }

    let status: number;
    let stage = "encrypt";
    let retryAfter = 0;
    try {
      const tag = "rws-" + id;
      const payload = await buildPushPayload({
        data: { tag, topic },
        options: { ttl: 300, topic: tag },
      }, { endpoint: device.endpoint, expirationTime: null, keys: { p256dh: device.p256dh, auth: device.auth } }, vapid);
      stage = "send";
      const response = await fetch(device.endpoint, {
        ...payload, body: Uint8Array.from(payload.body), redirect: "manual", signal: AbortSignal.timeout(8000),
      });
      status = response.status;
      console.log({ event: "shop_push_provider_response", jobId: id, topic, status });
      const header = response.headers.get("retry-after");
      if (header) retryAfter = /^\d+$/.test(header) ? Number(header) : Math.ceil(Date.parse(header) / 1000) - now;
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      console.warn({ event: "shop_push_attempt_failed", stage, type: error instanceof Error ? error.name : "unknown" });
      status = 503;
    }

    if (status === 404 || status === 410) {
      await db.prepare("DELETE FROM shop_push_subscriptions WHERE id=?").bind(subscription).run();
    } else if ((status >= 200 && status < 300) || attempts >= maxAttempts || (status < 500 && status !== 429)) {
      await finish();
    } else {
      const providerDelay = Number.isFinite(retryAfter) ? Math.min(retryAfter, maxAge) : 0;
      const delay = Math.max(providerDelay, Math.min(900, 60 * 2 ** (attempts - 1)));
      await db.prepare("UPDATE shop_push_outbox SET due_at=? WHERE id=? AND attempts=?")
        .bind(now + delay, id, attempts).run();
    }
  }));
}
