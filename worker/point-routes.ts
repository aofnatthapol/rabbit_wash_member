import { Hono } from "hono";
import { z } from "zod";
import { emailSchema, passwordSchema, phoneSchema } from "../shared/account";
import { memberCodeSchema, pointKinds, pointRequest, REWARD_COST, REWARD_NAME, type PointEntry, type PointRequest } from "../shared/points";
import { requireRole, type AccountContext } from "./accounts/account-routes";
import { createStaff } from "./accounts/staff";
import { readJson } from "./http";

const router = new Hono<AccountContext>();
const staff = requireRole("staff", "admin");
const admin = requireRole("admin");
const STEP = 25;
const liveSession = `SELECT 1 FROM users u JOIN session s ON s.userId = u.id
  WHERE u.id = ? AND s.id = ? AND u.active = 1 AND julianday(s.expiresAt) > julianday(?)
    AND (u.role = 'admin' OR (? = 0 AND u.role = 'staff'))`;

const entryColumns = `t.id, t.kind, t.service, t.service_ref AS serviceRef,
  t.reward_name AS rewardName, t.reward_cost AS rewardCost, t.delta, t.balance_after AS balanceAfter,
  t.reason, t.reverses_id AS reversesId, t.created_at AS createdAt, u.email AS actor,
  EXISTS (SELECT 1 FROM point_transactions r WHERE r.reverses_id = t.id) AS reversed`;

router.get("/member/history", requireRole("member"), async (c) => {
  const cursor = z.coerce.number().int().positive().safeParse(c.req.query("cursor") ?? Number.MAX_SAFE_INTEGER);
  if (!cursor.success) return c.json({ error: "invalid_cursor" }, 400);
  const { results } = await c.env.DB.prepare(`
    SELECT id, kind, service, reward_name AS rewardName, delta, balance_after AS balanceAfter, created_at AS createdAt
    FROM point_transactions WHERE member_id = ? AND id < ? ORDER BY id DESC LIMIT ?
  `).bind(c.var.userId, cursor.data, STEP + 1).all();
  const items = results.slice(0, STEP);
  return c.json({ items, nextCursor: results.length > STEP ? items.at(-1)?.id ?? null : null });
});

router.get("/staff/dashboard", staff, async (c) => {
  const summary = await c.env.DB.prepare(`
    SELECT (SELECT count(*) FROM members) AS members,
      (SELECT count(*) FROM members m JOIN users u ON u.id = m.user_id WHERE u.active = 1) AS activeMembers,
      contact FROM settings WHERE id = 1
  `).first<{ members: number; activeMembers: number; contact: string }>();
  return c.json(summary);
});

router.get("/staff/directory", staff, async (c) => {
  const q = c.req.query("q")?.trim() ?? "";
  const cursor = c.req.query("cursor") ?? "";
  if (cursor && !z.uuid().safeParse(cursor).success) return c.json({ error: "invalid_cursor" }, 400);
  const code = memberCodeSchema.safeParse(q);
  const email = emailSchema.safeParse(q);
  const phone = phoneSchema.safeParse(q);
  const select = `SELECT m.user_id AS id, m.member_code AS memberCode, m.points, u.active
    FROM members m JOIN users u ON u.id = m.user_id`;
  const query = q
    ? c.env.DB.prepare(select + " WHERE m.member_code = ? OR u.email = ? OR u.phone = ?")
      .bind(code.data ?? null, email.data ?? null, phone.data ?? null)
    : c.env.DB.prepare(select + " WHERE m.user_id > ? ORDER BY m.user_id LIMIT ?").bind(cursor, STEP + 1);
  const { results } = await query.all<{ id: string; memberCode: string; points: number; active: number }>();
  const items = results.slice(0, STEP);
  return c.json({ items, nextCursor: results.length > STEP ? items.at(-1)?.id : null });
});

router.get("/staff/loyalty/:code", staff, async (c) => {
  const code = memberCodeSchema.safeParse(c.req.param("code"));
  if (!code.success) return c.json({ error: "not_found" }, 404);
  const member = await c.env.DB.prepare(`SELECT m.user_id AS id, m.member_code AS memberCode, m.points, u.active
    FROM members m JOIN users u ON u.id = m.user_id WHERE m.member_code = ?`).bind(code.data).first();
  if (!member) return c.json({ error: "not_found" }, 404);
  return c.json(member);
});

router.get("/staff/loyalty/:code/history", staff, async (c) => {
  const code = memberCodeSchema.safeParse(c.req.param("code"));
  const cursor = z.coerce.number().int().positive().safeParse(c.req.query("cursor") ?? Number.MAX_SAFE_INTEGER);
  const kind = z.enum(pointKinds).optional().safeParse(c.req.query("kind"));
  if (!code.success || !cursor.success || !kind.success) return c.json({ error: "invalid_filter" }, 400);
  const filter = kind.data ? " AND t.kind = ?" : "";
  const { results } = await c.env.DB.prepare(`
    SELECT ${entryColumns} FROM point_transactions t JOIN users u ON u.id = t.actor_id
    WHERE t.member_id = (SELECT user_id FROM members WHERE member_code = ?) AND t.id < ?${filter}
    ORDER BY t.id DESC LIMIT ?
  `).bind(code.data, cursor.data, ...(kind.data ? [kind.data] : []), STEP + 1).all<PointEntry>();
  const items = results.slice(0, STEP);
  return c.json({ items, nextCursor: results.length > STEP ? items.at(-1)?.id : null });
});

function operationLines(input: PointRequest) {
  if (input.kind === "earn") {
    const lines: { service: "wash" | "dry"; delta: number }[] = [];
    if (input.wash) lines.push({ service: "wash", delta: 1 });
    if (input.dry) lines.push({ service: "dry", delta: 1 });
    return lines;
  }
  return [{ service: input.kind === "redeem" ? "wash" : null,
    delta: input.kind === "redeem" ? -REWARD_COST : input.kind === "adjust" ? input.delta : 0 }];
}

router.post("/staff/loyalty/:code/transactions", staff, async (c) => {
  const code = memberCodeSchema.safeParse(c.req.param("code"));
  const parsed = pointRequest.safeParse(await readJson(c.req.raw));
  if (!code.success || !parsed.success) return c.json({ error: "invalid_transaction" }, 400);
  const input = parsed.data;
  const restricted = input.kind === "adjust" || input.kind === "reverse";
  if (restricted && !await c.env.DB.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'admin' AND active = 1")
    .bind(c.var.userId).first()) return c.json({ error: "forbidden" }, 403);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([c.var.userId, code.data, input])));
  const hash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
  const now = new Date().toISOString();
  const lines = operationLines(input);
  let inserted = false;
  try {
    const results = await c.env.DB.batch(lines.map(({ service, delta }, index) => c.env.DB.prepare(`
      WITH candidate AS (
        SELECT m.user_id, m.points, coalesce(-old.delta, ?) AS delta,
          coalesce(old.service, ?) AS service, coalesce(old.reward_name, ?) AS reward_name,
          coalesce(old.reward_cost, ?) AS reward_cost, old.id AS original
        FROM members m JOIN users target ON target.id = m.user_id
        LEFT JOIN point_transactions old ON old.id = ? AND old.member_id = m.user_id AND old.kind <> 'reverse'
        WHERE m.member_code = ? AND (target.active = 1 OR ? = 1)
      )
      INSERT INTO point_transactions (member_id, actor_id, request_key, request_hash, line, kind,
        service, service_ref, reward_name, reward_cost, reason, reverses_id, delta, balance_after, created_at)
      SELECT user_id, ?, ?, ?, ?, ?, service, ?, reward_name, reward_cost, ?, original,
        delta, points + delta, ?
      FROM candidate
      WHERE points + delta BETWEEN 0 AND ? AND delta <> 0
        AND (? IS NULL OR points = ?) AND (? = 0 OR original IS NOT NULL)
        AND EXISTS (${liveSession})
        AND NOT EXISTS (SELECT 1 FROM point_transactions WHERE request_key = ? AND (line = ? OR request_hash <> ?))
        AND (? = 1 OR EXISTS (SELECT 1 FROM point_transactions WHERE request_key = ? AND line = 1 AND request_hash = ?))
      RETURNING id
    `).bind(
      delta, service, input.kind === "redeem" ? REWARD_NAME : null, input.kind === "redeem" ? REWARD_COST : null,
      input.kind === "reverse" ? input.transactionId : null, code.data, Number(restricted),
      c.var.userId, input.key, hash, index + 1, input.kind, "serviceRef" in input ? input.serviceRef ?? null : null,
      "reason" in input ? input.reason : null, now, Number.MAX_SAFE_INTEGER - (lines.length - index - 1),
      input.kind === "redeem" ? input.expectedBalance : null, input.kind === "redeem" ? input.expectedBalance : null,
      Number(input.kind === "reverse"), c.var.userId, c.var.sessionId, now, Number(restricted), input.key, index + 1, hash,
      index + 1, input.key, hash,
    )));
    inserted = results.some((result) => result.results.length > 0);
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: point_transactions\.service_ref/.test(error.message)) {
      return c.json({ error: "duplicate_service" }, 409);
    }
    if (error instanceof Error && /UNIQUE constraint failed: point_transactions\.reverses_id/.test(error.message)) {
      return c.json({ error: "already_reversed" }, 409);
    }
    throw error;
  }
  const { results } = await c.env.DB.prepare(`
    SELECT id, request_hash AS hash, balance_after AS balanceAfter
    FROM point_transactions WHERE request_key = ? ORDER BY line
  `).bind(input.key).all<{ id: number; hash: string; balanceAfter: number }>();
  if (!results.length) return c.json({ error: "transaction_unavailable" }, 409);
  if (results.length !== lines.length || results.some((row) => row.hash !== hash)) {
    return c.json({ error: "idempotency_conflict" }, 409);
  }
  return c.json({ ids: results.map(({ id }) => id), balanceAfter: results.at(-1)?.balanceAfter }, inserted ? 201 : 200);
});

const staffSchema = z.strictObject({ email: emailSchema, password: passwordSchema, name: z.string().trim().min(1).max(80) });
router.post("/admin/staff", admin, async (c) => {
  const input = staffSchema.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_staff" }, 400);
  try {
    const created = await createStaff(c.env, c.var, input.data);
    return created ? c.json({ created: true }, 201) : c.json({ error: "forbidden" }, 403);
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: users\.email/.test(error.message)) {
      return c.json({ error: "staff_unavailable" }, 409);
    }
    throw error;
  }
});

router.get("/shop", async (c) => c.json(await c.env.DB.prepare("SELECT contact FROM settings WHERE id = 1").first()));
router.patch("/admin/shop", admin, async (c) => {
  const input = z.strictObject({ contact: z.string().trim().max(300) }).safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_settings" }, 400);
  const now = new Date().toISOString();
  const eventId = crypto.randomUUID();
  const [, changed] = await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO audit_log (id, actor_id, target_id, action, created_at)
      SELECT ?, ?, ?, 'shop_settings_changed', ? WHERE EXISTS (${liveSession})`)
      .bind(eventId, c.var.userId, c.var.userId, now, c.var.userId, c.var.sessionId, now, 1),
    c.env.DB.prepare("UPDATE settings SET contact = ? WHERE id = 1 AND EXISTS (SELECT 1 FROM audit_log WHERE id = ?) RETURNING id")
      .bind(input.data.contact, eventId),
  ]);
  if (changed.results.length !== 1) return c.json({ error: "forbidden" }, 403);
  return c.json(input.data);
});

export default router;
