import { slipRetentionMs } from "../shared/point-claims";

const day = 86_400_000;
const batchSize = 30;

export async function retainPointSlips(env: Env, now = Date.now()) {
  const db = env.POINT_SLIPS;
  const reviews = await env.DB.prepare(`SELECT id, slip_key AS key, reviewed_at AS reviewedAt
    FROM point_claims WHERE reviewed_at IS NOT NULL AND slip_expiry_synced = 0 ORDER BY reviewed_at LIMIT ?`)
    .bind(batchSize).all<{ id: string; key: string; reviewedAt: string }>();
  if (reviews.results.length) {
    await db.batch(reviews.results.map(({ key, reviewedAt }) => db.prepare(
      "UPDATE point_slips SET attached = 1, expires_at = ? WHERE storage_key = ?",
    ).bind(Date.parse(reviewedAt) + slipRetentionMs, key)));
    await env.DB.batch(reviews.results.map(({ id }) => env.DB.prepare("UPDATE point_claims SET slip_expiry_synced = 1 WHERE id = ?").bind(id)));
  }
  await db.prepare(`DELETE FROM point_slips WHERE storage_key IN (
    SELECT storage_key FROM point_slips WHERE expires_at IS NOT NULL AND expires_at <= ? ORDER BY expires_at LIMIT ?
  )`).bind(now, batchSize).run();

  // Interrupted uploads may be missing their link in the member database.
  const uploads = await db.prepare("SELECT storage_key AS key FROM point_slips WHERE attached = 0 AND created_at < ? ORDER BY created_at LIMIT ?")
    .bind(now - day, batchSize).all<{ key: string }>();
  if (!uploads.results.length) return;
  const keys = uploads.results.map(({ key }) => key);
  const linked = await env.DB.prepare(`SELECT slip_key AS key FROM point_claims WHERE slip_key IN (${keys.map(() => "?").join(",")})`)
    .bind(...keys).all<{ key: string }>();
  const attached = new Set(linked.results.map(({ key }) => key));
  await db.batch(keys.map((key) => db.prepare(attached.has(key)
    ? "UPDATE point_slips SET attached = 1 WHERE storage_key = ?"
    : "DELETE FROM point_slips WHERE storage_key = ? AND attached = 0").bind(key)));
}
