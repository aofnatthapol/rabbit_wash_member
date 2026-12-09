import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { bootstrapAdmin } from "../worker/bootstrap";

const origin = "http://127.0.0.1:5173";
const email = "password-member@example.test";
const password = "initial password fixture only";
const nextPassword = "updated password fixture only";

function call(path: string, cookie = "", body?: object, requestOrigin = origin) {
  return exports.default.fetch(origin + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: { Origin: requestOrigin, Cookie: cookie, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.70" },
    body: body && JSON.stringify(body),
  });
}
async function login(pass = password, accountEmail = email) {
  return call("/auth/login", "", { email: accountEmail, password: pass });
}
async function session(pass = password, accountEmail = email) {
  const response = await login(pass, accountEmail);
  expect(response.status).toBe(200);
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith("better-auth.session_token="))!.split(";")[0];
}
beforeAll(async () => {
  const bindings = env as typeof env & { TEST_MIGRATIONS: D1Migration[] };
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  expect((await call("/auth/register", "", {
    email, phone: "0800000812", password, confirmPassword: password, acceptTerms: true,
  })).status).toBe(201);
});

it("requires the current password and same origin, revokes every session and accepts the replacement", async () => {
  const first = await session();
  const second = await session();
  const body = { currentPassword: password, newPassword: nextPassword, confirmPassword: nextPassword };
  expect((await call("/auth/password", "", body)).status).toBe(401);
  expect((await call("/auth/password", first, body, "https://other.example.test")).status).toBe(403);
  expect((await call("/auth/password", first, { ...body, confirmPassword: "mismatch password fixture" })).status).toBe(400);
  const wrong = await call("/auth/password", first, { ...body, currentPassword: "wrong password fixture" });
  expect(await wrong.json()).toEqual({ error: "invalid_current_password" });
  expect((await call("/auth/session", second)).status).toBe(200);
  const responses = await Promise.all([call("/auth/password", first, body), call("/auth/password", second, body)]);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  expect((await call("/auth/session", first)).status).toBe(401);
  expect((await call("/auth/session", second)).status).toBe(401);
  expect((await login()).status).toBe(401);
  expect((await login(nextPassword)).status).toBe(200);
});

it("revokes both Admin cookies on the Admin API and grants access with the new password", async () => {
  const adminEmail = "password-admin@example.test";
  const initialPassword = crypto.randomUUID();
  const replacementPassword = crypto.randomUUID();
  expect(await bootstrapAdmin(env.DB, { email: adminEmail, password: initialPassword })).toBe(true);

  const first = await session(initialPassword, adminEmail);
  const second = await session(initialPassword, adminEmail);
  expect(first).not.toBe(second);
  expect((await call("/admin/accounts", first)).status).toBe(200);
  expect((await call("/admin/accounts", second)).status).toBe(200);

  const changed = await call("/auth/password", first, {
    currentPassword: initialPassword,
    newPassword: replacementPassword,
    confirmPassword: replacementPassword,
  });
  expect(changed.status).toBe(200);
  expect((await call("/admin/accounts", first)).status).toBe(401);
  expect((await call("/admin/accounts", second)).status).toBe(401);

  const rejected = await login(initialPassword, adminEmail);
  expect(rejected.status).toBe(401);
  expect(await rejected.json()).toEqual({ error: "invalid_credentials" });
  const fresh = await session(replacementPassword, adminEmail);
  expect((await call("/admin/accounts", fresh)).status).toBe(200);
});
