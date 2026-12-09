import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";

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
async function login(pass = password) {
  return call("/auth/login", "", { email, password: pass });
}
async function session() {
  const response = await login();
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
