import { Hono } from "hono";
import { z } from "zod";
import { appointmentDetails, appointmentStatuses, jobNumberSearch, queueViews, type Appointment, type AppointmentDetails, type AppointmentEvent, type ShopOverview } from "../shared/appointments";
import { requireRole, type AccountContext } from "./accounts/account-routes";
import { readJson } from "./http";

const appointments = new Hono<AccountContext>();
const shop = requireRole("admin", "staff");
const admin = requireRole("admin");
const visible = `(a.assignee_id = ? OR EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'admin' AND active = 1))`;
const manager = `EXISTS (SELECT 1 FROM users u JOIN session s ON s.userId = u.id
  WHERE u.id = ? AND s.id = ? AND u.role = 'admin' AND u.active = 1 AND julianday(s.expiresAt) > julianday('now'))`;
const selectable = `(? IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = ? AND active = 1 AND role IN ('staff','admin')))
  AND (? IS NULL OR EXISTS (SELECT 1 FROM members WHERE member_code = ?))`;
const select = `SELECT a.id, n.number AS jobNumber, a.customer_name AS customerName, a.phone, a.member_code AS memberCode, a.service,
  a.handoff, a.location, a.pickup_at AS pickupAt, a.return_at AS returnAt, a.assignee_id AS assigneeId,
  u.name AS assigneeName, a.status, a.version FROM shop_appointments a
  JOIN shop_appointment_numbers n ON n.appointment_id = a.id LEFT JOIN users u ON u.id = a.assignee_id`;
const openJobs = "a.status IN ('scheduled','received','ready')";
const dueSlots = `SELECT a.id, a.pickup_at AS due FROM open_jobs a WHERE a.status = 'scheduled'
  UNION ALL SELECT a.id, a.return_at FROM open_jobs a WHERE a.return_at IS NOT NULL`;

function bangkokDayEnd(now: number) {
  const hour = 3_600_000;
  return new Date((Math.floor((now + 7 * hour) / (24 * hour)) + 1) * 24 * hour - 7 * hour).toISOString();
}

appointments.get("/shop/overview", shop, async (c) => {
  const now = Date.now();
  const asOf = new Date(now).toISOString();
  const summary = await c.env.DB.prepare(`
    WITH actor AS (SELECT id, role, can_earn_points FROM users WHERE id = ? AND active = 1),
    open_jobs AS (SELECT a.* FROM shop_appointments a JOIN actor u ON (u.role = 'admin' OR a.assignee_id = u.id) WHERE ${openJobs}),
    slots AS (${dueSlots})
    SELECT (SELECT count(*) FROM slots WHERE due >= ? AND due < ?) AS today,
      (SELECT count(*) FROM slots WHERE due < ?) AS overdue,
      CASE WHEN role = 'admin' THEN (SELECT count(*) FROM open_jobs WHERE assignee_id IS NULL) END AS unassigned,
      CASE WHEN role = 'admin' OR can_earn_points = 1 THEN (SELECT count(*) FROM point_claims WHERE status = 'pending') END AS pendingClaims,
      CASE WHEN role = 'admin' THEN (SELECT count(*) FROM members m JOIN users u ON u.id = m.user_id WHERE u.active = 1) END AS activeMembers,
      CASE WHEN role = 'admin' THEN (SELECT count(*) FROM members) END AS members
    FROM actor`).bind(c.var.userId, asOf, bangkokDayEnd(now), asOf).first<Omit<ShopOverview, "asOf">>();
  if (!summary) return c.json({ error: "forbidden" }, 403);
  return c.json({ asOf, ...summary });
});

appointments.get("/shop/appointments", shop, async (c) => {
  const view = z.enum(queueViews).safeParse(c.req.query("view") ?? "active");
  const offset = z.coerce.number().int().nonnegative().max(100000).safeParse(c.req.query("offset") ?? 0);
  if (!view.success || !offset.success) return c.json({ error: "invalid_filter" }, 400);
  const now = Date.now();
  const asOf = new Date(now).toISOString();
  const { userId } = c.var;
  const timed = view.data === "today" || view.data === "overdue";
  const archived = view.data === "archived";
  const db = c.env.DB;
  const searched = c.req.query("number");
  if (searched !== undefined) {
    const number = jobNumberSearch.safeParse(searched);
    if (!number.success) return c.json({ error: "invalid_job_number" }, 400);
    const appointment = await db.prepare(`${select} WHERE n.number = ? AND ${visible}`)
      .bind(number.data, userId, userId).first<Appointment>();
    return c.json({ asOf, items: appointment ? [appointment] : [], nextOffset: null });
  }
  const query = timed ? db.prepare(`WITH open_jobs AS (SELECT a.* FROM shop_appointments a WHERE ${visible} AND ${openJobs}),
    slots AS (${dueSlots}), matched AS (SELECT id, min(due) AS first_due FROM slots WHERE ${view.data === "today" ? "due >= ? AND due < ?" : "due < ?"} GROUP BY id)
    ${select} JOIN matched ON matched.id = a.id ORDER BY matched.first_due, a.id LIMIT 51 OFFSET ?`)
    .bind(userId, userId, asOf, ...(view.data === "today" ? [bangkokDayEnd(now)] : []), offset.data)
    : db.prepare(`${select} WHERE ${visible} AND ${archived ? "a.status IN ('completed','cancelled')" : openJobs}
      ${view.data === "unassigned" ? "AND a.assignee_id IS NULL" : ""}
      ORDER BY ${archived ? "a.updated_at DESC" : "a.pickup_at"}, a.id LIMIT 51 OFFSET ?`).bind(userId, userId, offset.data);
  const { results } = await query.all<Appointment>();
  return c.json({ asOf, items: results.slice(0, 50), nextOffset: results.length > 50 ? offset.data + 50 : null });
});

appointments.get("/shop/appointment-team", admin, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id, name FROM users WHERE active = 1 AND role IN ('admin','staff') ORDER BY name, id`).all();
  return c.json({ items: results });
});

appointments.get("/shop/appointments/:id", shop, async (c) => {
  const { userId } = c.var;
  const id = c.req.param("id");
  const appointment = await c.env.DB.prepare(`${select} WHERE a.id = ? AND ${visible}`).bind(id, userId, userId).first<Appointment>();
  if (!appointment) return c.json({ error: "not_found" }, 404);
  const { results } = await c.env.DB.prepare(`SELECT e.version, e.status, e.pickup_at AS pickupAt, e.return_at AS returnAt,
    e.recorded_at AS recordedAt, actor.name AS actorName, assignee.name AS assigneeName
    FROM shop_appointment_events e JOIN shop_appointments a ON a.id = e.appointment_id
    JOIN users actor ON actor.id = e.actor_id LEFT JOIN users assignee ON assignee.id = e.assignee_id
    WHERE a.id = ? AND ${visible} ORDER BY e.version DESC LIMIT 20`).bind(id, userId, userId).all<AppointmentEvent>();
  return c.json({ appointment, events: results });
});

function detailValues(input: AppointmentDetails) {
  return [input.customerName, input.phone, input.memberCode, input.service, input.handoff, input.location,
    new Date(input.pickupAt).toISOString(), input.returnAt ? new Date(input.returnAt).toISOString() : null, input.assigneeId] as const;
}

appointments.post("/shop/appointments", admin, async (c) => {
  const input = z.strictObject({ id: z.uuid(), details: appointmentDetails }).safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_appointment" }, 400);
  const { id, details } = input.data;
  const { userId, sessionId } = c.var;
  const now = new Date().toISOString();
  const saved = await c.env.DB.prepare(`INSERT INTO shop_appointments (id, customer_name, phone, member_code, service,
    handoff, location, pickup_at, return_at, assignee_id, created_at, updated_at, updated_by)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${manager} AND ${selectable}
    ON CONFLICT(id) DO NOTHING RETURNING id`).bind(id, ...detailValues(details), now, now, userId, userId, sessionId,
    details.assigneeId, details.assigneeId, details.memberCode, details.memberCode).first();
  if (saved) return c.json({ id }, 201);
  const existing = await c.env.DB.prepare(`SELECT id FROM shop_appointments WHERE id = ? AND ${manager}`).bind(id, userId, sessionId).first();
  return existing ? c.json({ id }) : c.json({ error: "appointment_unavailable" }, 409);
});

appointments.patch("/shop/appointments/:id", admin, async (c) => {
  const input = z.strictObject({ version: z.int().positive(), details: appointmentDetails }).safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_appointment" }, 400);
  const { details, version } = input.data;
  const { userId, sessionId } = c.var;
  const saved = await c.env.DB.prepare(`UPDATE shop_appointments SET customer_name = ?, phone = ?, member_code = ?, service = ?,
    handoff = ?, location = ?, pickup_at = ?, return_at = ?, assignee_id = ?, updated_at = ?, updated_by = ?, version = version + 1
    WHERE id = ? AND version = ? AND status NOT IN ('completed','cancelled') AND ${manager} AND ${selectable} RETURNING id`)
    .bind(...detailValues(details), new Date().toISOString(), userId, c.req.param("id"), version, userId, sessionId,
      details.assigneeId, details.assigneeId, details.memberCode, details.memberCode).first();
  return saved ? c.json(saved) : c.json({ error: "appointment_unavailable" }, 409);
});

appointments.patch("/shop/appointments/:id/status", shop, async (c) => {
  const input = z.strictObject({ version: z.int().positive(), status: z.enum(appointmentStatuses) }).safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_status" }, 400);
  const { version, status } = input.data;
  const { userId, sessionId } = c.var;
  const saved = await c.env.DB.prepare(`UPDATE shop_appointments SET status = ?, updated_at = ?, updated_by = ?, version = version + 1
    WHERE id = ? AND version = ? AND CASE ?
      WHEN 'received' THEN status = 'scheduled' WHEN 'ready' THEN status = 'received'
      WHEN 'completed' THEN status = 'ready' WHEN 'cancelled' THEN status IN ('scheduled','received','ready') ELSE 0 END
    AND EXISTS (SELECT 1 FROM users u JOIN session s ON s.userId = u.id WHERE u.id = ? AND s.id = ? AND u.active = 1
      AND julianday(s.expiresAt) > julianday('now') AND (u.role = 'admin' OR (u.role = 'staff' AND u.id = assignee_id AND ? <> 'cancelled')))
    RETURNING id`).bind(status, new Date().toISOString(), userId, c.req.param("id"), version, status, userId, sessionId, status).first();
  return saved ? c.json(saved) : c.json({ error: "appointment_unavailable" }, 409);
});

export default appointments;
