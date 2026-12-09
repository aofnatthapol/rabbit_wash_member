import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { TERMS_VERSION } from "../shared/account";

const origin = "http://127.0.0.1:5173";
const password = "test-only laundry fixture ☀️";
const member = {
  email: "  Member@Example.test ",
  phone: "080 000 0101",
  password,
  confirmPassword: password,
  acceptTerms: true,
};

function post(action: string, input: object, cookie = "", requestOrigin = origin) {
  return exports.default.fetch(origin + "/api/auth/" + action, {
    method: "POST",
    headers: { Origin: requestOrigin, "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(input),
  });
}

function readSession(cookie: string) {
  return exports.default.fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } });
}

beforeAll(async () => {
  const bindings = env as typeof env & { TEST_MIGRATIONS: D1Migration[] };
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

it("serves Hono API routes on the same origin as the web app", async () => {
  const response = await exports.default.fetch(origin + "/api/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  expect((await exports.default.fetch(origin + "/api/missing")).status).toBe(404);
});

it("registers, signs in, reads a cookie session and revokes it on logout", async () => {
  const registration = await post("register", member);
  expect(registration.status).toBe(201);
  expect(await registration.json()).toEqual({ registered: true });

  const user = await env.DB.prepare(`
    SELECT users.id, phone, points, password, terms_version, terms_accepted_at
    FROM users JOIN members ON members.user_id = users.id
    JOIN account ON account.userId = users.id WHERE email = ?
  `).bind("member@example.test").first<{ id: string; phone: string; points: number; password: string; terms_version: string; terms_accepted_at: string }>();
  expect(user).toMatchObject({ phone: "+66800000101", points: 0, terms_version: TERMS_VERSION });
  expect(user?.terms_accepted_at).toBeTruthy();
  expect(user?.password).toBeTruthy();
  expect(user?.password).not.toContain(password);

  const login = await post("login", { email: member.email, password });
  expect(login.status).toBe(200);
  expect(await login.json()).toEqual({ authenticated: true });
  const cookie = login.headers.getSetCookie().find((value) => value.startsWith("better-auth.session_token="));
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
  const sessionCookie = cookie!.split(";")[0];
  const session = await readSession(sessionCookie);
  expect(await session.json()).toEqual({ user: { id: user?.id, role: "member", emailVerified: false } });
  expect(session.headers.get("Cache-Control")).toBe("no-store");

  const logout = await post("logout", {}, sessionCookie);
  expect(logout.status).toBe(200);
  expect((await readSession(sessionCookie)).status).toBe(401);
});

it("rejects a role in signup, mismatched passwords and cross-origin writes", async () => {
  expect((await post("register", { ...member, role: "admin" })).status).toBe(400);
  expect((await post("register", { ...member, confirmPassword: "another fixture password" })).status).toBe(400);
  expect((await post("register", member, "", "https://elsewhere.example")).status).toBe(403);
  expect((await post("sign-up/email", member)).status).toBe(404);
  expect((await post("register", { ...member, acceptTerms: false })).status).toBe(400);
});

it("gives the same credential error for absent accounts and incorrect passwords", async () => {
  const account = { ...member, email: "credentials@example.test", phone: "0800000106" };
  expect((await post("register", account)).status).toBe(201);
  const absent = await post("login", { email: "missing@example.test", password });
  const wrong = await post("login", { email: account.email, password: "wrong password fixture" });
  expect(absent.status).toBe(401);
  expect(wrong.status).toBe(401);
  expect(await absent.json()).toEqual(await wrong.json());
});

it("creates one account and profile across concurrent signups with equivalent phone numbers", async () => {
  const responses = await Promise.all([
    post("register", { ...member, email: "first@example.test", phone: "0800000102" }),
    post("register", { ...member, email: "second@example.test", phone: "+66 80 000 0102" }),
  ]);
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  const phoneMatch = await env.DB.prepare(`
    SELECT count(*) AS total FROM users
    JOIN members ON members.user_id = users.id WHERE users.phone = ?
  `).bind("+66800000102").first("total");
  expect(phoneMatch).toBe(1);
});

it("creates one account across concurrent signups with equivalent emails", async () => {
  const responses = await Promise.all([
    post("register", { ...member, email: " duplicated@Example.test ", phone: "0800000103" }),
    post("register", { ...member, email: "DUPLICATED@example.test", phone: "0800000104" }),
  ]);
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(await responses.find(({ status }) => status === 409)?.json())
    .toEqual({ error: "registration_unavailable" });
});

it("rolls back the user and credential when D1 rejects creation of the profile", async () => {
  await env.DB.prepare(`
    CREATE TRIGGER test_reject_member BEFORE INSERT ON members BEGIN
      SELECT RAISE(ABORT, 'test fixture forces a failed member insert');
    END
  `).run();
  try {
    const before = await env.DB.prepare("SELECT count(*) FROM account").first("count(*)");
    const response = await post("register", { ...member, email: "rollback@example.test", phone: "0800000105" });
    expect(response.status).toBe(500);
    expect(await env.DB.prepare("SELECT id FROM users WHERE email = ?")
      .bind("rollback@example.test").first()).toBeNull();
    expect(await env.DB.prepare("SELECT count(*) FROM account").first("count(*)")).toBe(before);
  } finally {
    await env.DB.prepare("DROP TRIGGER test_reject_member").run();
  }
});
