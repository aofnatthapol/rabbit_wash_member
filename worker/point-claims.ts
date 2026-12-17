import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { claimReview, claimStatusLabels, claimSubmission, machineFields, slipMaxBytes, slipRetentionMs, type PointClaim, type ReviewClaim } from "../shared/point-claims";
import { requireRole, type AccountContext } from "./accounts/account-routes";
import { readJson } from "./http";

const claims = new Hono<AccountContext>();
const member = requireRole("member");
const shop = requireRole("admin", "staff");
const admin = requireRole("admin");
const reviewerSession = `SELECT 1 FROM users u JOIN session s ON s.userId = u.id
  WHERE u.id = ? AND s.id = ? AND u.active = 1 AND julianday(s.expiresAt) > julianday('now')
    AND (u.role = 'admin' OR (u.role = 'staff' AND u.can_earn_points = 1))`;
const memberSession = `SELECT 1 FROM users u JOIN session s ON s.userId = u.id
  WHERE u.id = ? AND s.id = ? AND u.role = 'member' AND u.active = 1 AND julianday(s.expiresAt) > julianday('now')`;
const adminSession = `SELECT 1 FROM users u JOIN session s ON s.userId = u.id
  WHERE u.id = ? AND s.id = ? AND u.role = 'admin' AND u.active = 1 AND julianday(s.expiresAt) > julianday('now')`;
const claimColumns = `pc.id, pc.machine_number AS number, pc.service, pc.used_at AS usedAt,
  pc.status, pc.created_at AS createdAt, pc.review_note AS reviewNote`;
const reviewColumns = `${claimColumns}, pc.payment_ref AS paymentRef, pc.reviewed_at AS reviewedAt, m.member_code AS memberCode`;
const offsetSchema = z.coerce.number().int().nonnegative().max(100000);
const claimId = z.uuid();
const pageSize = 25;

const reviewer = createMiddleware<AccountContext>(async (c, next) => {
  if (!await c.env.DB.prepare(reviewerSession).bind(c.var.userId, c.var.sessionId).first()) return c.json({ error: "forbidden" }, 403);
  await next();
});
claims.use("/shop/point-claims", shop, reviewer);
claims.use("/shop/point-claims/*", shop, reviewer);

claims.get("/member/claim-machines", member, async (c) => {
  const { results } = await c.env.DB.prepare("SELECT number, service FROM laundry_machines WHERE active = 1 ORDER BY number, service").all();
  return c.json({ items: results });
});

claims.get("/admin/claim-machines", admin, async (c) => {
  const { results } = await c.env.DB.prepare("SELECT number, service, active FROM laundry_machines ORDER BY number, service")
    .all<{ number: string; service: string; active: number }>();
  return c.json({ items: results.map((machine) => ({ ...machine, active: machine.active === 1 })) });
});

claims.post("/admin/claim-machines", admin, async (c) => {
  const input = machineFields.extend({ active: z.boolean() }).safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_machine" }, 400);
  const { number, service, active } = input.data;
  const updated = await c.env.DB.prepare(`INSERT INTO laundry_machines (number, service, active)
    SELECT ?, ?, ? WHERE EXISTS (${adminSession})
    ON CONFLICT(number, service) DO UPDATE SET active = excluded.active RETURNING number`)
    .bind(number, service, Number(active), c.var.userId, c.var.sessionId).first();
  return updated ? c.json({ number, service, active }) : c.json({ error: "forbidden" }, 403);
});

claims.get("/member/point-claims", member, async (c) => {
  const offset = offsetSchema.safeParse(c.req.query("offset") ?? 0);
  if (!offset.success) return c.json({ error: "invalid_offset" }, 400);
  const { results } = await c.env.DB.prepare(`SELECT ${claimColumns} FROM point_claims pc WHERE member_id = ?
    ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).bind(c.var.userId, pageSize + 1, offset.data).all<PointClaim>();
  return c.json({ items: results.slice(0, pageSize), nextOffset: results.length > pageSize ? offset.data + pageSize : null });
});

function imageType(bytes: Uint8Array) {
  const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
}

claims.post("/member/point-claims", member, async (c) => {
  const storage = c.env.POINT_SLIPS;
  const { userId, sessionId } = c.var;
  const { success } = await c.env.AUTH_RATE_LIMIT.limit({ key: "point-claim:" + userId });
  if (!success) return c.json({ error: "try_again_later" }, 429);
  if (!c.req.header("Content-Type")?.toLowerCase().startsWith("multipart/form-data;")) return c.json({ error: "invalid_claim" }, 400);
  const form = await c.req.raw.formData().catch(() => null);
  if (!form) return c.json({ error: "invalid_claim" }, 400);
  const input = claimSubmission.safeParse({ id: form.get("id"), number: form.get("number"), service: form.get("service"), usedAt: form.get("usedAt") });
  if (!input.success || Date.parse(input.data.usedAt) > Date.now() + 5 * 60_000) return c.json({ error: "invalid_claim" }, 400);
  const { id, number, service, usedAt } = input.data;
  const existing = await c.env.DB.prepare("SELECT 1 FROM point_claims WHERE id = ? AND member_id = ?").bind(id, userId).first();
  if (existing) return c.json({ id });
  const slip = form.get("slip");
  if (!(slip instanceof File) || !slip.size || slip.size > slipMaxBytes) return c.json({ error: "invalid_slip" }, 400);
  const bytes = new Uint8Array(await slip.arrayBuffer());
  const contentType = imageType(bytes);
  if (!contentType || slip.type !== contentType) return c.json({ error: "invalid_slip" }, 400);
  const machine = await c.env.DB.prepare("SELECT 1 FROM laundry_machines WHERE number = ? AND service = ? AND active = 1").bind(number, service).first();
  if (!machine) return c.json({ error: "machine_unavailable" }, 409);

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const key = `claims/${id}/${crypto.randomUUID()}`;
  try {
    await storage.prepare("INSERT INTO point_slips (storage_key, content_type, image, created_at) VALUES (?, ?, ?, ?)")
      .bind(key, contentType, bytes.buffer, Date.now()).run();
  } catch (error) {
    if (error instanceof Error && error.message.includes("slip_storage_full")) return c.json({ error: "slip_storage_full" }, 507);
    throw error;
  }
  try {
    const saved = await c.env.DB.prepare(`INSERT INTO point_claims (id, member_id, machine_number, service, used_at, slip_key, slip_digest, created_at)
      SELECT ?, ?, lm.number, lm.service, ?, ?, ?, ? FROM laundry_machines lm
      WHERE lm.number = ? AND lm.service = ? AND lm.active = 1 AND EXISTS (${memberSession})
      ON CONFLICT DO NOTHING RETURNING id`).bind(id, userId, new Date(usedAt).toISOString(), key, hash, new Date().toISOString(),
      number, service, userId, sessionId).first();
    if (saved) {
      c.executionCtx.waitUntil(storage.prepare("UPDATE point_slips SET attached = 1 WHERE storage_key = ?").bind(key).run());
      return c.json({ id }, 201);
    }
  } catch (error) {
    // If the database response was lost, retain evidence that a committed request references.
    const linked = await c.env.DB.prepare("SELECT 1 FROM point_claims WHERE slip_key = ?").bind(key).first().catch(() => undefined);
    if (linked === null) await storage.prepare("DELETE FROM point_slips WHERE storage_key = ?").bind(key).run().catch(() => {});
    throw error;
  }
  await storage.prepare("DELETE FROM point_slips WHERE storage_key = ?").bind(key).run().catch(() => {});
  const retried = await c.env.DB.prepare("SELECT 1 FROM point_claims WHERE id = ? AND member_id = ?").bind(id, userId).first();
  return retried ? c.json({ id }) : c.json({ error: "claim_not_submitted" }, 409);
});

claims.get("/shop/point-claims", async (c) => {
  const offset = offsetSchema.safeParse(c.req.query("offset") ?? 0);
  const status = z.enum(Object.keys(claimStatusLabels)).safeParse(c.req.query("status") ?? "pending");
  if (!offset.success || !status.success) return c.json({ error: "invalid_filter" }, 400);
  const { results } = await c.env.DB.prepare(`SELECT ${reviewColumns} FROM point_claims pc JOIN members m ON m.user_id = pc.member_id
    WHERE pc.status = ? ORDER BY pc.created_at ${status.data === "pending" ? "ASC" : "DESC"}, pc.id LIMIT ? OFFSET ?`)
    .bind(status.data, pageSize + 1, offset.data).all<ReviewClaim>();
  return c.json({ items: results.slice(0, pageSize), nextOffset: results.length > pageSize ? offset.data + pageSize : null });
});

claims.get("/shop/point-claims/:id/slip", async (c) => {
  const id = claimId.safeParse(c.req.param("id"));
  if (!id.success) return c.json({ error: "not_found" }, 404);
  const claim = await c.env.DB.prepare("SELECT slip_key AS key, reviewed_at AS reviewedAt FROM point_claims WHERE id = ?")
    .bind(id.data).first<{ key: string; reviewedAt: string | null }>();
  if (!claim || (claim.reviewedAt && Date.parse(claim.reviewedAt) + slipRetentionMs <= Date.now())) return c.json({ error: "not_found" }, 404);
  const slip = await c.env.POINT_SLIPS.prepare("SELECT image, content_type AS type FROM point_slips WHERE storage_key = ?")
    .bind(claim.key).first<{ image: number[]; type: string }>();
  if (!slip) return c.json({ error: "not_found" }, 404);
  return c.body(Uint8Array.from(slip.image), 200, { "Content-Type": slip.type, "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin", "Content-Disposition": "inline" });
});

claims.patch("/shop/point-claims/:id", async (c) => {
  const id = claimId.safeParse(c.req.param("id"));
  const input = claimReview.safeParse(await readJson(c.req.raw));
  if (!id.success || !input.success) return c.json({ error: "invalid_review" }, 400);
  const approved = input.data.decision === "approve";
  const reference = input.data.decision === "approve" ? input.data.reference : null;
  const note = input.data.decision === "needs_info" ? input.data.note : null;
  if (approved) {
    const item = await c.env.DB.prepare("SELECT slip_key AS key FROM point_claims WHERE id = ? AND status = 'pending'").bind(id.data).first<{ key: string }>();
    if (!item) return c.json({ error: "claim_not_pending" }, 409);
    if (!await c.env.POINT_SLIPS.prepare("SELECT 1 FROM point_slips WHERE storage_key = ?").bind(item.key).first()) {
      return c.json({ error: "slip_unavailable" }, 409);
    }
  }
  try {
    const saved = await c.env.DB.prepare(`UPDATE point_claims SET status = ?, payment_ref = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ? AND status = 'pending' AND EXISTS (${reviewerSession})
      AND (? IS NULL OR (NOT EXISTS (SELECT 1 FROM point_transactions WHERE service_ref = ?)
        AND NOT EXISTS (SELECT 1 FROM point_claims WHERE payment_ref = ?)
        AND EXISTS (SELECT 1 FROM members m JOIN users u ON u.id = m.user_id
          WHERE m.user_id = point_claims.member_id AND m.points < 9007199254740991 AND u.active = 1)))
      RETURNING status`).bind(approved ? "approved" : "needs_info", reference, note, c.var.userId, new Date().toISOString(), id.data,
      c.var.userId, c.var.sessionId, reference, reference, reference).first<{ status: PointClaim["status"] }>();
    return saved ? c.json(saved) : c.json({ error: "review_unavailable" }, 409);
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: (point_claims\.payment_ref|point_transactions\.service_ref)/.test(error.message)) {
      return c.json({ error: "review_unavailable" }, 409);
    }
    throw error;
  }
});

export default claims;
