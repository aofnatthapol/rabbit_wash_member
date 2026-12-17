import { Hono } from "hono";
import { z } from "zod";
import { emailSchema, passwordSchema, phoneSchema, staffPermissionColumns } from "../shared/account";
import { defaultRewardId, memberCodeSchema, pointKinds, pointRequest, rewardCreate, rewardUpdate, type ManagedReward, type MemberNotifications, type PointEntry, type PointNotification, type PointRequest, type Reward } from "../shared/points";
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
const rewardColumns = "id, name, description, cost, service, version";
const rewardOrder = "ORDER BY id = 'free-wash-13kg' DESC, name, id";

router.get("/rewards", requireRole("member", "staff", "admin"), async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${rewardColumns} FROM rewards WHERE active = 1 ${rewardOrder}`).all<Reward>();
  return c.json({ items: results });
});

router.get("/admin/rewards", admin, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${rewardColumns}, active FROM rewards ${rewardOrder}`).all<ManagedReward>();
  return c.json({ items: results });
});

router.post("/admin/rewards", admin, async (c) => {
  const input = rewardCreate.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_reward" }, 400);
  const { id, name, description, cost, service, active } = input.data;
  const session = [c.var.userId, c.var.sessionId, new Date().toISOString(), 1] as const;
  const created = await c.env.DB.prepare(`
    INSERT INTO rewards (id, name, description, cost, service, active)
    SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (${liveSession})
    ON CONFLICT(id) DO NOTHING
    RETURNING ${rewardColumns}, active`
  ).bind(id, name, description, cost, service, Number(active), ...session).first<ManagedReward>();
  if (created) return c.json(created, 201);
  const previous = await c.env.DB.prepare(`
    SELECT ${rewardColumns}, active FROM rewards
    WHERE id = ? AND name = ? AND description = ? AND cost = ? AND service IS ? AND active = ?
      AND EXISTS (${liveSession})`
  ).bind(id, name, description, cost, service, Number(active), ...session).first<ManagedReward>();
  return previous ? c.json(previous) : c.json({ error: "reward_changed" }, 409);
});

router.patch("/admin/rewards/:id", admin, async (c) => {
  const input = rewardUpdate.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_reward" }, 400);
  const { name, description, cost, service, active, version } = input.data;
  const updated = await c.env.DB.prepare(`
    UPDATE rewards SET name = ?, description = ?, cost = ?, service = ?, active = ?, version = version + 1
    WHERE id = ? AND version = ? AND EXISTS (${liveSession})
    RETURNING ${rewardColumns}, active`
  ).bind(name, description, cost, service, Number(active), c.req.param("id"), version,
    c.var.userId, c.var.sessionId, new Date().toISOString(), 1).first<ManagedReward>();
  return updated ? c.json(updated) : c.json({ error: "reward_changed" }, 409);
});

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

router.get("/member/notifications", requireRole("member"), async (c) => {
  const memberId = c.var.userId;
  const [entries, rewards] = await c.env.DB.batch([
    c.env.DB.prepare(`
      SELECT t.id, t.kind, t.delta + COALESCE(paired.delta, 0) AS delta,
        t.reward_name AS rewardName, t.created_at AS createdAt
      FROM point_transactions t
      LEFT JOIN point_transactions paired
        ON paired.request_key = t.request_key AND paired.line = 2 AND paired.member_id = t.member_id
      WHERE t.member_id = ? AND t.line = 1
      ORDER BY t.id DESC LIMIT 12
    `).bind(memberId),
    c.env.DB.prepare(`
      SELECT r.name, r.cost FROM rewards r JOIN members m ON m.user_id = ?
      WHERE r.active = 1 AND r.cost <= m.points ORDER BY r.cost, r.id LIMIT 1
    `).bind(memberId),
  ]);
  return c.json<MemberNotifications>({
    items: entries.results as PointNotification[],
    availableReward: (rewards.results[0] as MemberNotifications["availableReward"] | undefined) ?? null,
  });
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
  const active = c.req.query("view") === "active";
  const select = `SELECT m.user_id AS id, m.member_code AS memberCode, m.points, u.active
    FROM members m JOIN users u ON u.id = m.user_id`;
  const activeFilter = active ? " AND u.active = 1" : "";
  const query = q
    ? c.env.DB.prepare(select + " WHERE (m.member_code = ? OR u.email = ? OR u.phone = ?)" + activeFilter)
      .bind(code.data ?? null, email.data ?? null, phone.data ?? null)
    : c.env.DB.prepare(select + " WHERE m.user_id > ?" + activeFilter + " ORDER BY m.user_id LIMIT ?").bind(cursor, STEP + 1);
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
  return [{ service: null, delta: input.kind === "adjust" ? input.delta : 0 }];
}

router.post("/staff/loyalty/:code/transactions", staff, async (c) => {
  const code = memberCodeSchema.safeParse(c.req.param("code"));
  const parsed = pointRequest.safeParse(await readJson(c.req.raw));
  if (!code.success || !parsed.success) return c.json({ error: "invalid_transaction" }, 400);
  const input = parsed.data;
  const redeem = input.kind === "redeem" ? input : undefined;
  const restricted = input.kind === "adjust" || input.kind === "reverse";
  const pointSession = restricted ? liveSession : `${liveSession} AND (u.role = 'admin' OR u.${
    staffPermissionColumns[input.kind === "earn" ? "earnPoints" : "redeemRewards"]} = 1)`;
  const now = new Date().toISOString();
  const actorSession = [c.var.userId, c.var.sessionId, now, Number(restricted)] as const;
  if (!await c.env.DB.prepare(pointSession).bind(...actorSession).first()) return c.json({ error: "forbidden" }, 403);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([c.var.userId, code.data, input])));
  const hash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
  const lines = operationLines(input);
  let inserted = false;
  try {
    const results = await c.env.DB.batch(lines.map(({ service, delta }, index) => c.env.DB.prepare(`
      WITH candidate AS (
        SELECT m.user_id, m.points, coalesce(-old.delta, -reward.cost, ?) AS delta,
          coalesce(old.service, reward.service, ?) AS service, coalesce(old.reward_name, reward.name) AS reward_name,
          coalesce(old.reward_cost, reward.cost) AS reward_cost, old.id AS original
        FROM members m JOIN users target ON target.id = m.user_id
        LEFT JOIN point_transactions old ON old.id = ? AND old.member_id = m.user_id AND old.kind <> 'reverse'
        LEFT JOIN rewards reward ON reward.id = ? AND reward.active = 1
          AND reward.cost = coalesce(?, reward.cost) AND reward.version = coalesce(?, reward.version)
        WHERE m.member_code = ? AND (target.active = 1 OR ? = 1)
          AND (? = 0 OR reward.id IS NOT NULL)
      )
      INSERT INTO point_transactions (member_id, actor_id, request_key, request_hash, line, kind,
        service, service_ref, reward_name, reward_cost, reason, reverses_id, delta, balance_after, created_at)
      SELECT user_id, ?, ?, ?, ?, ?, service, ?, reward_name, reward_cost, ?, original,
        delta, points + delta, ?
      FROM candidate
      WHERE points + delta BETWEEN 0 AND ? AND delta <> 0
        AND (? IS NULL OR points = ?) AND (? = 0 OR original IS NOT NULL)
        AND EXISTS (${pointSession})
        AND NOT EXISTS (SELECT 1 FROM point_transactions WHERE request_key = ? AND (line = ? OR request_hash <> ?))
        AND (? = 1 OR EXISTS (SELECT 1 FROM point_transactions WHERE request_key = ? AND line = 1 AND request_hash = ?))
      RETURNING id
    `).bind(
      delta, service, input.kind === "reverse" ? input.transactionId : null,
      redeem ? redeem.rewardId ?? defaultRewardId : null,
      redeem?.expectedRewardCost ?? (redeem && !redeem.rewardId ? 10 : null), redeem?.expectedRewardVersion ?? null,
      code.data, Number(restricted), Number(!!redeem),
      c.var.userId, input.key, hash, index + 1, input.kind, "serviceRef" in input ? input.serviceRef ?? null : null,
      "reason" in input ? input.reason : null, now, Number.MAX_SAFE_INTEGER - (lines.length - index - 1),
      input.kind === "redeem" ? input.expectedBalance : null, input.kind === "redeem" ? input.expectedBalance : null,
      Number(input.kind === "reverse"), ...actorSession, input.key, index + 1, hash,
      index + 1, input.key, hash,
    )));
    inserted = results.some((result) => result.results.length > 0);
  } catch (error) {
    if (error instanceof Error && /claim_payment_already_awarded|UNIQUE constraint failed: point_transactions\.service_ref/.test(error.message)) {
      return c.json({ error: "duplicate_service" }, 409);
    }
    if (error instanceof Error && /UNIQUE constraint failed: point_transactions\.reverses_id/.test(error.message)) {
      return c.json({ error: "already_reversed" }, 409);
    }
    throw error;
  }
  if (!inserted && !await c.env.DB.prepare(pointSession).bind(...actorSession).first()) {
    return c.json({ error: "forbidden" }, 403);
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
