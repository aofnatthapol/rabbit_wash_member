import { applyD1Migrations, createExecutionContext, waitOnExecutionContext, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import app from "../worker/api";
import { bootstrapAdmin } from "../worker/bootstrap";
import { sendAccountEmail } from "../worker/resend";

const origin = "http://127.0.0.1:5173";
const sender = "Rabbit Wash <test-sender@example.test>";
const fixturePassword = "initial test password only";
const replacementPassword = "replacement test password only";
const mailEnv = Object.assign({}, env, { RESEND_FROM_EMAIL: sender });
const mockResend = vi.fn<typeof fetch>();

beforeAll(async () => {
  const bindings = env as typeof env & { TEST_MIGRATIONS: D1Migration[] };
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
});

beforeEach(() => {
  mockResend.mockReset().mockImplementation(async () => new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", mockResend);
});

afterEach(() => vi.unstubAllGlobals());

function request(path: string, body?: object, cookie = "", requestOrigin = origin, ip = "192.0.2.80") {
  const context = createExecutionContext();
  const response = app.fetch(new Request(origin + "/api/auth/" + path, {
    method: body ? "POST" : "GET",
    headers: { Origin: requestOrigin, "Content-Type": "application/json", Cookie: cookie, "CF-Connecting-IP": ip },
    body: body && JSON.stringify(body),
  }), mailEnv, context);
  return { response, complete: () => waitOnExecutionContext(context) };
}

async function post(path: string, body: object, cookie = "") {
  const action = request(path, body, cookie);
  const response = await action.response;
  await action.complete();
  return response;
}

async function register(number: number) {
  const email = `email-workflow-${number}@example.test`;
  const result = await post("register", {
    email, phone: `08000009${number.toString().padStart(2, "0")}`,
    password: fixturePassword, confirmPassword: fixturePassword, acceptTerms: true,
  });
  expect(result.status).toBe(201);
  return email;
}

function sentLink(email: string, path: string, index = -1) {
  const matches = mockResend.mock.calls.flatMap(([input, init]) => {
    expect(input).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(init?.body)) as { from: string; to: string[]; text: string };
    expect(body.from).toBe(sender);
    const url = body.text.split("\n").find((line) => line.startsWith(origin));
    if (!url || body.to[0] !== email) return [];
    const link = new URL(url);
    return link.pathname === path ? [link] : [];
  });
  const link = matches.at(index);
  expect(link).toBeDefined();
  return new URLSearchParams(link!.hash.slice(1)).get("token")!;
}

async function cookieFor(email: string, password = fixturePassword) {
  const response = await post("login", { email, password });
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("better-auth.session_token="));
  expect(cookie).toBeTruthy();
  return cookie!.split(";")[0];
}

async function allowResend(email: string, purpose: "verify" | "reset") {
  await env.DB.prepare("UPDATE account_email_challenges SET next_send_at = 0 WHERE email = ? AND purpose = ?")
    .bind(email, purpose).run();
}

it("sends verification after signup and confirms it once even with simultaneous submissions", async () => {
  const email = await register(1);
  const token = sentLink(email, "/verify-email");
  const stored = await env.DB.prepare("SELECT token_hash, expires_at FROM account_email_challenges WHERE email = ?")
    .bind(email).first<{ token_hash: string; expires_at: number }>();
  expect(stored?.token_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(stored?.token_hash).not.toBe(token);
  expect(stored?.expires_at).toBeGreaterThan(Date.now());

  const cookie = await cookieFor(email);
  const session = () => request("session", undefined, cookie).response;
  expect(await (await session()).json()).toMatchObject({ user: { emailVerified: false } });
  expect((await request("email-verification/confirm", { token }, "", "https://other.example.test").response).status).toBe(403);
  expect((await post("password-reset/confirm", { token, newPassword: replacementPassword, confirmPassword: replacementPassword })).status).toBe(400);
  const confirmations = await Promise.all([
    post("email-verification/confirm", { token }), post("email-verification/confirm", { token }),
  ]);
  expect(confirmations.map(({ status }) => status).sort()).toEqual([200, 400]);
  expect(await (await session()).json()).toMatchObject({ user: { emailVerified: true } });
  expect((await post("email-verification/confirm", { token })).status).toBe(400);
});

it("keeps a successful signup when delivery fails, throttles resends and rejects expired links", async () => {
  mockResend.mockResolvedValueOnce(new Response(null, { status: 403 }));
  const email = await register(2);
  const first = sentLink(email, "/verify-email");
  expect((await post("email-verification/request", { email })).status).toBe(202);
  expect(mockResend).toHaveBeenCalledTimes(1);
  await allowResend(email, "verify");
  const responses = await Promise.all([post("email-verification/request", { email }), post("email-verification/request", { email })]);
  expect(responses.map(({ status }) => status)).toEqual([202, 202]);
  expect(mockResend).toHaveBeenCalledTimes(2);
  const latest = sentLink(email, "/verify-email");
  expect(latest).not.toBe(first);
  expect((await post("email-verification/confirm", { token: first })).status).toBe(400);
  await env.DB.prepare("UPDATE account_email_challenges SET expires_at = 0 WHERE email = ?").bind(email).run();
  expect((await post("email-verification/confirm", { token: latest })).status).toBe(400);
});

it("returns the same reset response for unknown, unverified, and Admin accounts without sending them mail", async () => {
  const email = await register(3);
  const adminEmail = "email-workflow-admin@example.test";
  expect(await bootstrapAdmin(env.DB, { email: adminEmail, password: fixturePassword })).toBe(true);
  await env.DB.prepare("UPDATE users SET emailVerified = 1 WHERE email = ?").bind(adminEmail).run();
  for (const address of [email, "missing@example.test", adminEmail]) {
    const response = await post("password-reset/request", { email: address });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: true });
  }
  expect(mockResend).toHaveBeenCalledTimes(1);
});

it("caps email sends per account across IP addresses and permits sends in the next window", async () => {
  const email = await register(5);
  for (let index = 0; index < 6; index++) {
    await allowResend(email, "verify");
    const action = request("email-verification/request", { email }, "", origin, `192.0.2.${100 + index}`);
    expect((await action.response).status).toBe(202);
    await action.complete();
  }
  expect(mockResend).toHaveBeenCalledTimes(5);
  await env.DB.prepare("UPDATE account_email_challenges SET send_window_started_at = 0 WHERE email = ?").bind(email).run();
  expect((await post("email-verification/request", { email })).status).toBe(202);
  expect(mockResend).toHaveBeenCalledTimes(6);
});

it("rejects an expired reset, replaces the password once and revokes every old session", async () => {
  const email = await register(4);
  expect((await post("email-verification/confirm", { token: sentLink(email, "/verify-email") })).status).toBe(200);
  const cookies = [await cookieFor(email), await cookieFor(email)];
  const password = { newPassword: replacementPassword, confirmPassword: replacementPassword };

  expect((await post("password-reset/request", { email })).status).toBe(202);
  const expired = sentLink(email, "/reset-password");
  await env.DB.prepare("UPDATE account_email_challenges SET expires_at = 0 WHERE email = ? AND purpose = 'reset'").bind(email).run();
  expect((await post("password-reset/confirm", { ...password, token: expired })).status).toBe(400);
  await allowResend(email, "reset");
  expect((await post("password-reset/request", { email })).status).toBe(202);
  const token = sentLink(email, "/reset-password");
  expect((await post("password-reset/confirm", { ...password, token, confirmPassword: fixturePassword })).status).toBe(400);
  const responses = await Promise.all([
    post("password-reset/confirm", { ...password, token }), post("password-reset/confirm", { ...password, token }),
  ]);
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
  for (const cookie of cookies) expect((await request("session", undefined, cookie).response).status).toBe(401);
  expect((await post("login", { email, password: fixturePassword })).status).toBe(401);
  await cookieFor(email, replacementPassword);
});

it("limits mail requests by IP without contacting the provider", async () => {
  const statuses = [];
  for (let index = 0; index < 11; index++) {
    const action = request("email-verification/request", { email: "missing@example.test" }, "", origin, "192.0.2.89");
    statuses.push((await action.response).status);
    await action.complete();
  }
  expect(statuses).toContain(429);
  expect(mockResend).not.toHaveBeenCalled();
});

it("rejects a reset link issued before an authenticated password change", async () => {
  const email = await register(6);
  expect((await post("email-verification/confirm", { token: sentLink(email, "/verify-email") })).status).toBe(200);
  const cookie = await cookieFor(email);
  const password = { newPassword: replacementPassword, confirmPassword: replacementPassword };
  expect((await post("password-reset/request", { email })).status).toBe(202);
  const token = sentLink(email, "/reset-password");
  expect((await post("password", { ...password, currentPassword: fixturePassword }, cookie)).status).toBe(200);
  expect((await post("password-reset/confirm", { ...password, token })).status).toBe(400);
  await cookieFor(email, replacementPassword);
});

it("retries a transient Resend failure with the same payload and idempotency key", async () => {
  mockResend.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect(await sendAccountEmail("test-binding", sender, "member@example.test", "Fixture", "Fixture text", "attempt-1")).toBe(true);
  expect(mockResend).toHaveBeenCalledTimes(2);
  const [first, retry] = mockResend.mock.calls.map(([, init]) => init);
  expect(first?.body).toBe(retry?.body);
  expect(new Headers(first?.headers).get("Idempotency-Key")).toBe("attempt-1");
  expect(new Headers(retry?.headers).get("Idempotency-Key")).toBe("attempt-1");
});
