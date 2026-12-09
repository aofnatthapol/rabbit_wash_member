import { hashPassword } from "better-auth/crypto";
import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { bootstrapAdmin } from "../worker/bootstrap";

const origin = "http://127.0.0.1:5173";
const password = "test fixture for account access";
const firstEmail = "member-a@example.test";
const secondEmail = "member-b@example.test";
const staffEmail = "laundry-staff@example.test";
const adminEmails = ["owner-a@example.test", "owner-b@example.test"];
let adminEmail: string;
let firstId: string;
let secondId: string;
let firstCode: string;
let secondCode: string;

function call(path: string, cookie = "", options?: { method: "POST" | "PATCH"; data: object; origin?: string }) {
  const headers = new Headers({ Cookie: cookie, "CF-Connecting-IP": "192.0.2.31" });
  if (options) {
    headers.set("Content-Type", "application/json");
    headers.set("Origin", options.origin ?? origin);
  }
  return exports.default.fetch(origin + "/api" + path, {
    method: options?.method ?? "GET",
    headers,
    body: options && JSON.stringify(options.data),
  });
}

const login = (email: string) => call("/auth/login", "", { method: "POST", data: { email, password } });

async function loginCookie(email: string) {
  const response = await login(email);
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("better-auth.session_token="));
  expect(cookie).toBeTruthy();
  return cookie!.split(";")[0];
}

beforeAll(async () => {
  const bindings = env as typeof env & { TEST_MIGRATIONS: D1Migration[] };
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  const outcomes = await Promise.all(adminEmails.map((email) => bootstrapAdmin(env.DB, { email, password })));
  expect(outcomes.filter(Boolean)).toHaveLength(1);
  adminEmail = adminEmails[outcomes.indexOf(true)];

  for (const [email, phone] of [[firstEmail, "0800000211"], [secondEmail, "0800000212"]]) {
    const created = await call("/auth/register", "", {
      method: "POST", data: { email, phone, password, confirmPassword: password, acceptTerms: true },
    });
    expect(created.status).toBe(201);
  }
  const getMember = async (email: string) => (await env.DB.prepare(`
    SELECT u.id, m.member_code AS code FROM users u JOIN members m ON m.user_id = u.id WHERE u.email = ?
  `).bind(email).first<{ id: string; code: string }>())!;
  ({ id: firstId, code: firstCode } = await getMember(firstEmail));
  ({ id: secondId, code: secondCode } = await getMember(secondEmail));

  const staffId = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, name, email, role, createdAt, updatedAt) VALUES (?, ?, ?, 'staff', ?, ?)")
      .bind(staffId, "Test Staff", staffEmail, now, now),
    env.DB.prepare(`INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
      VALUES (?, ?, 'credential', ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), staffId, staffId, await hashPassword(password), now, now),
  ]);
});

it("bootstraps exactly one Admin account, credential and audit event with concurrent callers", async () => {
  const rows = await env.DB.prepare(`
    SELECT email, action, a.password FROM users u JOIN account a ON a.userId = u.id
    JOIN audit_log log ON log.target_id = u.id AND log.actor_id = u.id WHERE role = 'admin'
  `).all<{ email: string; action: string; password: string }>();
  expect(rows.results).toHaveLength(1);
  expect(rows.results[0]).toMatchObject({ email: adminEmail, action: "admin_bootstrapped" });
  expect(rows.results[0].password).not.toContain(password);
  expect(await env.DB.prepare("SELECT COUNT(*) FROM users WHERE role = 'admin'").first("COUNT(*)")).toBe(1);
  expect(await bootstrapAdmin(env.DB, { email: "owner-c@example.test", password })).toBe(false);
});

it("uses the member in session even when a different member ID is supplied", async () => {
  expect((await call("/member/me")).status).toBe(401);
  const cookie = await loginCookie(firstEmail);
  const response = await call("/member/me?member_id=" + secondId, cookie);
  expect(await response.json()).toMatchObject({ email: firstEmail, memberCode: firstCode, emailVerified: false });
  expect((await call("/member/" + secondId, cookie)).status).toBe(404);
  expect((await call("/staff/members/" + secondCode, cookie)).status).toBe(403);
  expect((await call("/admin/accounts", cookie)).status).toBe(403);
  expect((await call("/admin/accounts/" + secondId + "/status", cookie, {
    method: "PATCH", data: { active: false },
  })).status).toBe(403);
});

it("allows Staff member lookup without granting Admin or Member routes", async () => {
  const cookie = await loginCookie(staffEmail);
  expect(await (await call("/staff/members/" + firstCode, cookie)).json())
    .toEqual({ memberCode: firstCode, active: true });
  expect((await call("/admin/accounts", cookie)).status).toBe(403);
  expect((await call("/member/me", cookie)).status).toBe(403);
  expect((await call("/admin/accounts/" + firstId + "/status", cookie, {
    method: "PATCH", data: { active: false },
  })).status).toBe(403);
});

it("lets Admin disable and re-enable accounts while revoking every old session and retaining an audit trail", async () => {
  const adminCookie = await loginCookie(adminEmail);
  const memberCookies = [await loginCookie(secondEmail), await loginCookie(secondEmail)];
  const adminUser = await (await call("/auth/session", adminCookie)).json<{ user: { id: string } }>();
  const list = await call("/admin/accounts", adminCookie);
  expect(list.status).toBe(200);
  const page = await list.json<{ items: { id: string }[]; nextCursor: string | null }>();
  expect(page.items.map((item) => item.id)).toContain(secondId);
  expect(page.items.map((item) => item.id)).not.toContain(adminUser.user.id);
  expect(memberCookies[0]).not.toBe(memberCookies[1]);

  const path = "/admin/accounts/" + secondId + "/status";
  expect((await call(path, adminCookie, { method: "PATCH", data: { active: false }, origin: "https://example.test" })).status).toBe(403);
  expect((await call("/admin/accounts/" + adminUser.user.id + "/status", adminCookie, {
    method: "PATCH", data: { active: false },
  })).status).toBe(409);

  const disable = await call(path, adminCookie, { method: "PATCH", data: { active: false } });
  expect(disable.status).toBe(200);
  expect((await call(path, adminCookie, { method: "PATCH", data: { active: false } })).status).toBe(409);
  expect(await env.DB.prepare("SELECT COUNT(*) FROM session WHERE userId = ?").bind(secondId).first("COUNT(*)")).toBe(0);
  const inactive = await login(secondEmail);
  expect(inactive.status).toBe(401);
  expect(await inactive.json()).toEqual({ error: "invalid_credentials" });

  expect((await call(path, adminCookie, { method: "PATCH", data: { active: true } })).status).toBe(200);
  for (const cookie of memberCookies) expect((await call("/member/me", cookie)).status).toBe(401);
  expect((await call("/member/me", await loginCookie(secondEmail))).status).toBe(200);
  const audit = await env.DB.prepare("SELECT action FROM audit_log WHERE target_id = ? ORDER BY rowid")
    .bind(secondId).all<{ action: string }>();
  expect(audit.results.map(({ action }) => action)).toEqual(["account_disabled", "account_enabled"]);
});

it("rejects another session write once the account is disabled", async () => {
  const staff = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(staffEmail).first<{ id: string }>();
  const adminCookie = await loginCookie(adminEmail);
  const disabled = await call("/admin/accounts/" + staff?.id + "/status", adminCookie, {
    method: "PATCH", data: { active: false },
  });
  expect(disabled.status).toBe(200);
  const now = new Date().toISOString();
  const insert = env.DB.prepare(`
    INSERT INTO session (id, token, userId, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)
  `).bind(crypto.randomUUID(), crypto.randomUUID(), staff?.id, now, now, now);
  await expect(insert.run()).rejects.toThrow(/inactive_session_user/);
});

it("rejects an expired session even when the browser still sends the cookie", async () => {
  const cookie = await loginCookie(firstEmail);
  expect((await call("/member/me", cookie)).status).toBe(200);
  await env.DB.prepare("UPDATE session SET expiresAt = ? WHERE userId = ?")
    .bind("2000-01-01T00:00:00.000Z", firstId).run();
  expect((await call("/member/me", cookie)).status).toBe(401);
});
