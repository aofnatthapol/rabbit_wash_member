import { buildPushPayload } from "@block65/webcrypto-web-push";
import { pushKeys, supportedPushEndpoint } from "./config";

const maxAge = 60 * 60;
const maxAttempts = 5;

type Job = { subscription_id: string; transaction_id: number; attempts: number };
type Device = { endpoint: string; p256dh: string; auth: string };

export async function deliverPointPush(env: Env) {
  const vapid = pushKeys(env);
  if (!vapid) return;
  const now = Math.floor(Date.now() / 1000);
  const db = env.DB;
  const [, , claim] = await db.batch([
    db.prepare(`DELETE FROM push_subscriptions WHERE id IN (
      SELECT p.id FROM push_subscriptions p JOIN session s ON s.id=p.session_id
      WHERE julianday(s.expiresAt)<=julianday('now') LIMIT 50
    )`),
    db.prepare(`DELETE FROM push_outbox WHERE (subscription_id, transaction_id) IN (
      SELECT subscription_id, transaction_id FROM push_outbox
      WHERE created_at<=? OR (attempts>=? AND due_at<=?) LIMIT 50
    )`).bind(now - maxAge, maxAttempts, now),
    db.prepare(`UPDATE push_outbox SET attempts=attempts+1, due_at=?
      WHERE (subscription_id, transaction_id) IN (
        SELECT subscription_id, transaction_id FROM push_outbox
        WHERE due_at<=? AND created_at>? AND attempts<? ORDER BY due_at, transaction_id LIMIT 4
      ) RETURNING subscription_id, transaction_id, attempts`)
      .bind(now + 60, now, now - maxAge, maxAttempts),
  ]);

  await Promise.all((claim.results as Job[]).map(async (job) => {
    const { subscription_id: id, transaction_id: transaction, attempts } = job;
    const device = await db.prepare(`SELECT p.endpoint, p.p256dh, p.auth
      FROM push_outbox o JOIN push_subscriptions p ON p.id=o.subscription_id
      JOIN session s ON s.id=p.session_id JOIN users u ON u.id=p.member_id
      WHERE o.subscription_id=? AND o.transaction_id=? AND o.attempts=? AND u.active=1
      AND u.role='member' AND s.userId=u.id AND julianday(s.expiresAt)>julianday('now')`)
      .bind(id, transaction, attempts).first<Device>();
    const finish = () => db.prepare("DELETE FROM push_outbox WHERE subscription_id=? AND transaction_id=? AND attempts=?")
      .bind(id, transaction, attempts).run();
    if (!device) { await finish(); return; }
    if (!supportedPushEndpoint(device.endpoint)) {
      await db.prepare("DELETE FROM push_subscriptions WHERE id=?").bind(id).run();
      return;
    }

    let status: number;
    let stage = "encrypt";
    let retryAfter = 0;
    try {
      const tag = "rwm-points-" + transaction;
      const payload = await buildPushPayload({
        data: { tag },
        options: { ttl: 300, topic: tag },
      }, { endpoint: device.endpoint, expirationTime: null, keys: { p256dh: device.p256dh, auth: device.auth } }, vapid);
      stage = "send";
      const response = await fetch(device.endpoint, {
        ...payload, body: Uint8Array.from(payload.body), redirect: "manual", signal: AbortSignal.timeout(8000),
      });
      status = response.status;
      const header = response.headers.get("retry-after");
      if (header) retryAfter = /^\d+$/.test(header) ? Number(header) : Math.ceil(Date.parse(header) / 1000) - now;
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      console.warn({ event: "point_push_attempt_failed", stage, type: error instanceof Error ? error.name : "unknown" });
      status = 503;
    }

    if (status === 404 || status === 410) {
      await db.prepare("DELETE FROM push_subscriptions WHERE id=?").bind(id).run();
    } else if ((status >= 200 && status < 300) || attempts >= maxAttempts || (status < 500 && status !== 429)) {
      await finish();
    } else {
      const providerDelay = Number.isFinite(retryAfter) ? Math.min(retryAfter, maxAge) : 0;
      const delay = Math.max(providerDelay, Math.min(900, 60 * 2 ** (attempts - 1)));
      await db.prepare("UPDATE push_outbox SET due_at=? WHERE subscription_id=? AND transaction_id=? AND attempts=?")
        .bind(now + delay, id, transaction, attempts).run();
    }
  }));
}
