import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { bootstrapAdmin } from "../worker/bootstrap";
import type { PointEntry } from "../shared/points";

const origin = "http://127.0.0.1:5173";
const password = "point test fixture credentials";
let admin: string;
let staff: string;
let otherStaff: string;

function call(path: string, cookie = "", body?: object, method = "POST") {
  return exports.default.fetch(origin + "/api" + path, {
    method: body ? method : "GET",
    headers: {
      Origin: origin, Cookie: cookie, "Content-Type": "application/json",
      "CF-Connecting-IP": cookie && cookie === otherStaff ? "192.0.2.66" : "192.0.2.65",
    },
    body: body && JSON.stringify(body),
  });
}

async function login(email: string) {
  const response = await call("/auth/login", "", { email, password });
  expect(response.status).toBe(200);
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith("better-auth.session_token="))!.split(";")[0];
}

async function member(number: number) {
  const email = `loyalty-${number}@example.test`;
  expect((await call("/auth/register", "", {
    email, phone: `08000007${String(number).padStart(2, "0")}`, password, confirmPassword: password, acceptTerms: true,
  })).status).toBe(201);
  const code = await env.DB.prepare("SELECT member_code FROM members JOIN users ON users.id = members.user_id WHERE email = ?")
    .bind(email).first<string>("member_code");
  expect(code).toBeTruthy();
  return { email, path: "/staff/loyalty/" + code };
}

function change(path: string, cookie: string, body: object, key = crypto.randomUUID()) {
  return call(path + "/transactions", cookie, { ...body, key });
}

async function balance(path: string) {
  const response = await call(path, staff);
  return (await response.json<{ points: number }>()).points;
}

beforeAll(async () => {
  const bindings = env as typeof env & { TEST_MIGRATIONS: D1Migration[] };
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  await bootstrapAdmin(env.DB, { email: "loyalty-admin@example.test", password });
  admin = await login("loyalty-admin@example.test");
  for (const email of ["first-staff@example.test", "second-staff@example.test"]) {
    expect((await call("/admin/staff", admin, { email, password, name: "Fixture Staff" })).status).toBe(201);
  }
  staff = await login("first-staff@example.test");
  otherStaff = await login("second-staff@example.test");
});

it("credits wash and dry separately, deduplicates retries and rolls back both lines on a service reference conflict", async () => {
  const { path } = await member(1);
  const key = crypto.randomUUID();
  const both = { kind: "earn", wash: true, dry: true, serviceRef: "sale-01" };
  const responses = await Promise.all([change(path, staff, both, key), change(path, staff, both, key)]);
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 201]);
  expect(await balance(path)).toBe(2);
  expect((await change(path, staff, { ...both, dry: false }, key)).status).toBe(409);
  expect((await change(path, staff, { kind: "earn", wash: false, dry: true, serviceRef: "sale-02" })).status).toBe(201);
  expect((await change(path, staff, { ...both, serviceRef: "SALE-02" })).status).toBe(409);
  expect(await balance(path)).toBe(3);
  const history = await (await call(path + "/history?kind=earn", staff)).json<{ items: PointEntry[] }>();
  expect(history.items.map((row) => row.service)).toEqual(["dry", "dry", "wash"]);
  expect(history.items.map((row) => row.balanceAfter)).toEqual([3, 2, 1]);
});

it("rejects a redemption with nine points and lets only one of two staff redeem at ten", async () => {
  const { path } = await member(2);
  expect((await change(path, admin, { kind: "adjust", delta: 9, reason: "Fixture balance" })).status).toBe(201);
  expect((await change(path, staff, { kind: "redeem", expectedBalance: 10 })).status).toBe(409);
  expect(await balance(path)).toBe(9);
  expect((await change(path, staff, { kind: "earn", wash: false, dry: true })).status).toBe(201);
  const responses = await Promise.all([
    change(path, staff, { kind: "redeem", expectedBalance: 10, serviceRef: "reward-01" }),
    change(path, otherStaff, { kind: "redeem", expectedBalance: 10, serviceRef: "reward-02" }),
  ]);
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(await balance(path)).toBe(0);
  const reference = responses[0].status === 201 ? "reward-01" : "reward-02";
  expect((await change(path, staff, { kind: "earn", wash: true, dry: true, serviceRef: reference })).status).toBe(409);
  expect((await change(path, staff, { kind: "earn", wash: false, dry: true, serviceRef: reference })).status).toBe(201);
  const history = await (await call(path + "/history?kind=redeem", staff)).json<{ items: PointEntry[] }>();
  expect(history.items).toHaveLength(1);
  expect(history.items[0]).toMatchObject({ delta: -10, rewardCost: 10, rewardName: "ซักฟรีเครื่อง 13 KG", balanceAfter: 0 });
});

it("requires Admin for corrections and prevents negative and repeated reversals", async () => {
  const { email, path } = await member(3);
  const memberCookie = await login(email);
  const earn = { kind: "earn", wash: true, dry: false };
  expect((await change(path, memberCookie, earn)).status).toBe(403);
  expect((await change(path, memberCookie, { kind: "redeem", expectedBalance: 10 })).status).toBe(403);
  const adjust = { kind: "adjust", delta: -1, reason: "Fixture correction" };
  expect((await change(path, staff, adjust)).status).toBe(403);
  expect((await change(path, admin, adjust)).status).toBe(409);
  const record = await change(path, staff, earn);
  expect(record.status).toBe(201);
  const { ids } = await record.json<{ ids: number[] }>();
  const reverse = { kind: "reverse", transactionId: ids[0], reason: "Incorrect service" };
  expect((await change(path, staff, reverse)).status).toBe(403);
  expect((await change(path, admin, adjust)).status).toBe(201);
  expect((await change(path, admin, reverse)).status).toBe(409);
  expect((await change(path, staff, earn)).status).toBe(201);
  expect((await change(path, admin, reverse)).status).toBe(201);
  expect((await change(path, admin, reverse)).status).toBe(409);
  expect(await balance(path)).toBe(0);
  await expect(env.DB.prepare("DELETE FROM point_transactions WHERE id = ?").bind(ids[0]).run()).rejects.toThrow(/immutable/);
});

it("supports staff directory lookup and protects staff creation and settings", async () => {
  const { email } = await member(4);
  const matched = await call("/staff/directory?q=" + encodeURIComponent(email.toUpperCase()), staff);
  expect((await matched.json<{ items: unknown[] }>()).items).toHaveLength(1);
  expect((await call("/admin/staff", staff, { email: "blocked@example.test", password, name: "Blocked" })).status).toBe(403);
  expect((await call("/admin/shop", staff, { contact: "Blocked" }, "PATCH")).status).toBe(403);
  expect((await call("/admin/shop", admin, { contact: "ติดต่อที่ร้าน" }, "PATCH")).status).toBe(200);
  expect(await (await call("/shop")).json()).toEqual({ contact: "ติดต่อที่ร้าน" });
});

it("paginates filtered history without repeating entries", async () => {
  const { path, email } = await member(5);
  const earn = { kind: "earn", wash: true, dry: true };
  for (let count = 0; count < 13; count++) expect((await change(path, staff, earn)).status).toBe(201);
  const page = await (await call(path + "/history?kind=earn", staff)).json<{ items: PointEntry[]; nextCursor: number }>();
  const tail = await (await call(path + "/history?kind=earn&cursor=" + page.nextCursor, staff))
    .json<{ items: PointEntry[]; nextCursor: null }>();
  expect(page.items).toHaveLength(25);
  expect(tail.items).toHaveLength(1);
  expect(new Set([...page.items, ...tail.items].map((entry) => entry.id)).size).toBe(26);
  expect(await balance(path)).toBe(26);
  const customer = await login(email);
  const history = await (await call("/member/history", customer)).json<{ items: PointEntry[]; nextCursor: number }>();
  const next = await (await call("/member/history?cursor=" + history.nextCursor, customer)).json<{ items: PointEntry[] }>();
  expect(history.items).toHaveLength(25);
  expect(next.items).toHaveLength(1);
  expect(next.items[0]).not.toHaveProperty("actor");
});

it("keeps both earn lines atomic at the safe integer limit", async () => {
  const { email, path } = await member(6);
  await env.DB.prepare("UPDATE members SET points = ? WHERE user_id = (SELECT id FROM users WHERE email = ?)")
    .bind(Number.MAX_SAFE_INTEGER - 1, email).run();
  expect((await change(path, staff, { kind: "earn", wash: true, dry: true })).status).toBe(409);
  expect(await balance(path)).toBe(Number.MAX_SAFE_INTEGER - 1);
});

it("keeps the member balance and history private and does not automatically redeem 23 points", async () => {
  const owner = await member(7);
  const stranger = await member(8);
  const signedIn = await login(owner.email);
  expect((await change(owner.path, admin, { kind: "adjust", delta: 23, reason: "Fixture only" })).status).toBe(201);
  expect((await change(stranger.path, admin, { kind: "adjust", delta: 9, reason: "Other fixture" })).status).toBe(201);
  expect(await (await call("/member/me", signedIn)).json()).toMatchObject({ points: 23 });
  const history = await (await call("/member/history?member_id=" + stranger.path.split("/").at(-1), signedIn))
    .json<{ items: PointEntry[] }>();
  expect(history.items).toHaveLength(1);
  expect(history.items[0]).toMatchObject({ balanceAfter: 23, delta: 23 });
  expect(history.items[0]).not.toHaveProperty("reason");
  expect(await balance(owner.path)).toBe(23);
  expect((await call("/member/history", staff)).status).toBe(403);
  expect((await call("/member/history")).status).toBe(401);
});
