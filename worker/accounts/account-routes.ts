import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { isAuthArea, staffPermissionColumns, type AccountRole, type AuthArea, type StaffPermission } from "../../shared/account";
import { memberCodeSchema } from "../../shared/points";
import { readAuthSession } from "./auth";
import { readJson } from "../http";

export type AccountContext = {
  Bindings: Env;
  Variables: { userId: string; sessionId: string; sessionArea?: AuthArea };
};

const accounts = new Hono<AccountContext>();

export const requireRole = (...roles: AccountRole[]) => createMiddleware<AccountContext>(async (c, next) => {
  const requested = c.req.query("area");
  const fixedArea = roles.includes("member") ? (roles.length === 1 ? "customer" : undefined) : "shop";
  if (!fixedArea && requested !== undefined && !isAuthArea(requested)) return c.json({ error: "invalid_login_area" }, 400);
  const area = fixedArea ?? (isAuthArea(requested) ? requested : undefined);
  const active = await readAuthSession(c.env, c.req.raw.headers, area);
  if (!active) {
    if (fixedArea && await readAuthSession(c.env, c.req.raw.headers)) return c.json({ error: "forbidden" }, 403);
    return c.json({ error: "sign_in_required" }, 401);
  }
  const { session, headers } = active;
  if (!session.user.role || !roles.includes(session.user.role)) {
    return c.json({ error: "forbidden" }, 403);
  }
  for (const cookie of headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  c.set("userId", session.user.id);
  c.set("sessionId", session.session.id);
  c.set("sessionArea", active.area);
  await next();
});

accounts.get("/member/me", requireRole("member"), async (c) => {
  const member = await c.env.DB.prepare(`
    SELECT u.email, u.phone, u.emailVerified, m.member_code AS memberCode, m.points
    FROM users u JOIN members m ON m.user_id = u.id
    WHERE u.id = ? AND u.active = 1 AND u.role = 'member'
  `).bind(c.var.userId).first<{ email: string; phone: string; emailVerified: number; memberCode: string; points: number }>();
  if (!member) return c.json({ error: "not_found" }, 404);
  return c.json({ ...member, emailVerified: member.emailVerified === 1 });
});

accounts.get("/staff/members/:code", requireRole("staff", "admin"), async (c) => {
  const code = memberCodeSchema.safeParse(c.req.param("code"));
  if (!code.success) return c.json({ error: "not_found" }, 404);
  const member = await c.env.DB.prepare(`
    SELECT m.member_code AS memberCode, u.active
    FROM members m JOIN users u ON u.id = m.user_id WHERE m.member_code = ?
  `).bind(code.data).first<{ memberCode: string; active: number }>();
  if (!member) return c.json({ error: "not_found" }, 404);
  return c.json({ ...member, active: member.active === 1 });
});

type ManagedAccount = { id: string; name: string; email: string; role: "member" | "staff"; active: number } & Record<StaffPermission, number>;
const pageSize = 25;
const accountId = z.uuid();

accounts.get("/admin/accounts", requireRole("admin"), async (c) => {
  const cursor = c.req.query("cursor") ?? "";
  if (cursor && !accountId.safeParse(cursor).success) return c.json({ error: "invalid_cursor" }, 400);
  const role = z.enum(["member", "staff"]).optional().safeParse(c.req.query("role"));
  if (!role.success) return c.json({ error: "invalid_filter" }, 400);
  const filter = role.data ?? null;
  const { results } = await c.env.DB.prepare(`
    SELECT id, name, email, role, active, can_earn_points AS earnPoints, can_redeem_rewards AS redeemRewards FROM users
    WHERE id > ? AND role IN ('member', 'staff') AND (? IS NULL OR role = ?) ORDER BY id LIMIT ?
  `).bind(cursor, filter, filter, pageSize + 1).all<ManagedAccount>();
  const items = results.slice(0, pageSize).map(({ earnPoints, redeemRewards, ...row }) => ({
    ...row, active: row.active === 1,
    permissions: { earnPoints: earnPoints === 1, redeemRewards: redeemRewards === 1 },
  }));
  return c.json({ items, nextCursor: results.length > pageSize ? items.at(-1)?.id ?? null : null });
});

const statusSchema = z.object({ active: z.boolean() }).strict();

accounts.patch("/admin/accounts/:id/status", requireRole("admin"), async (c) => {
  const target = accountId.safeParse(c.req.param("id"));
  const request = statusSchema.safeParse(await readJson(c.req.raw));
  if (!target.success || !request.success) return c.json({ error: "invalid_status_request" }, 400);

  const { userId, sessionId } = c.var;
  const active = Number(request.data.active);
  const action = active ? "account_enabled" : "account_disabled";
  const eventId = crypto.randomUUID();
  const now = new Date().toISOString();
  // Check the actor and their session inside the same batch as the status update.
  // The database trigger revokes all target sessions as part of the update.
  const [, changed] = await c.env.DB.batch([
    c.env.DB.prepare(`
      INSERT INTO audit_log (id, actor_id, target_id, action, created_at)
      SELECT ?, actor.id, target.id, ?, ?
      FROM users actor JOIN session s ON s.userId = actor.id
      JOIN users target ON target.id = ?
      WHERE actor.id = ? AND actor.active = 1 AND actor.role = 'admin'
        AND s.id = ? AND julianday(s.expiresAt) > julianday(?)
        AND target.role IN ('member', 'staff') AND target.active <> ?
    `).bind(eventId, action, now, target.data, userId, sessionId, now, active),
    c.env.DB.prepare(`
      UPDATE users SET active = ?, updatedAt = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM audit_log WHERE id = ?)
      RETURNING id
    `).bind(active, now, target.data, eventId),
  ]);
  if (changed.results.length !== 1) return c.json({ error: "account_not_changed" }, 409);
  return c.json({ active: request.data.active });
});

const permissionSchema = z.strictObject({ permission: z.enum(["earnPoints", "redeemRewards"]), enabled: z.boolean() });

accounts.patch("/admin/staff/:id/permissions", requireRole("admin"), async (c) => {
  const target = accountId.safeParse(c.req.param("id"));
  const input = permissionSchema.safeParse(await readJson(c.req.raw));
  if (!target.success || !input.success) return c.json({ error: "invalid_permission_request" }, 400);

  const { permission, enabled } = input.data;
  const column = staffPermissionColumns[permission];
  const eventId = crypto.randomUUID();
  const now = new Date().toISOString();
  const [, saved] = await c.env.DB.batch([
    c.env.DB.prepare(`
      INSERT INTO staff_permission_audit (id, actor_id, staff_id, permission, enabled, created_at)
      SELECT ?, actor.id, target.id, ?, ?, ?
      FROM users actor JOIN session s ON s.userId = actor.id
      JOIN users target ON target.id = ? AND target.role = 'staff'
      WHERE actor.id = ? AND actor.active = 1 AND actor.role = 'admin'
        AND s.id = ? AND julianday(s.expiresAt) > julianday(?) AND target.${column} <> ?
    `).bind(eventId, permission, Number(enabled), now, target.data, c.var.userId, c.var.sessionId, now, Number(enabled)),
    c.env.DB.prepare(`
      UPDATE users SET ${column} = ?, updatedAt = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM staff_permission_audit WHERE id = ?)
      RETURNING id
    `).bind(Number(enabled), now, target.data, eventId),
  ]);
  if (saved.results.length !== 1) return c.json({ error: "permission_not_changed" }, 409);
  return c.json({ permission, enabled });
});

export default accounts;
