import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { accountArea, isAuthArea, loginSchema, registrationSchema } from "../shared/account";
import accountEmail, { accountEmailEnabled, deliverAccountEmail } from "./accounts/account-email";
import accounts from "./accounts/account-routes";
import appointments from "./appointments";
import { createAuth, readAuthSession, readSessionCookie, registerMember } from "./accounts/auth";
import { readJson } from "./http";
import points from "./point-routes";
import pointClaims from "./point-claims";
import { slipMaxBytes } from "../shared/point-claims";
import passwords, { credentialForEmail } from "./accounts/password";
import push from "./push/routes";
const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});

app.get("/api/health", async (c) => {
  await Promise.all([c.env.DB.prepare("SELECT 1").first(), c.env.POINT_SLIPS.prepare("SELECT bytes FROM slip_usage WHERE id = 1").first()]);
  return c.json({ status: "ok" });
});

app.on(["POST", "PUT", "PATCH", "DELETE"], "/api/*", async (c, next) => {
  if (c.req.header("Origin") !== c.env.APP_ORIGIN) {
    return c.json({ error: "origin_not_allowed" }, 403);
  }
  await next();
});

const onLargeBody = bodyLimit({ maxSize: slipMaxBytes + 8192, onError: (c) => c.json({ error: "request_too_large" }, 413) });
const onNormalBody = bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: "request_too_large" }, 413) });
app.use("/api/*", (c, next) => (c.req.method === "POST" && c.req.path === "/api/member/point-claims"
  ? onLargeBody : onNormalBody)(c, next));

app.post("/api/auth/register", async (c) => {
  const { success } = await c.env.AUTH_RATE_LIMIT.limit({
    key: "register:" + (c.req.header("CF-Connecting-IP") ?? "local"),
  });
  if (!success) return c.json({ error: "try_again_later" }, 429);

  const input = registrationSchema.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_registration" }, 400);

  try {
    await registerMember(c.env, input.data);
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: users\.(email|phone)\b/.test(error.message)) {
      return c.json({ error: "registration_unavailable" }, 409);
    }
    if (error instanceof Error && /NOT NULL constraint failed: members\.member_code\b/.test(error.message)) {
      return c.json({ error: "member_code_capacity_reached" }, 409);
    }
    throw error;
  }
  if (accountEmailEnabled(c.env)) {
    c.executionCtx.waitUntil(deliverAccountEmail(c.env, input.data.email, "verify"));
  }
  return c.json({ registered: true }, 201);
});

app.post("/api/auth/login", async (c) => {
  const { success } = await c.env.AUTH_RATE_LIMIT.limit({
    key: "login:" + (c.req.header("CF-Connecting-IP") ?? "local"),
  });
  if (!success) return c.json({ error: "try_again_later" }, 429);

  const input = loginSchema.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_credentials" }, 401);
  const area = c.req.query("area");
  if (area !== undefined && !isAuthArea(area)) {
    return c.json({ error: "invalid_login_area" }, 400);
  }
  const emailKey = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.data.email));
  const accountLimit = await c.env.AUTH_RATE_LIMIT.limit({
    key: "login-account:" + Array.from(new Uint8Array(emailKey), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  });
  if (!accountLimit.success) return c.json({ error: "try_again_later" }, 429);
  const credential = await credentialForEmail(c.env.DB, input.data.email);
  const auth = createAuth(c.env, area);
  const response = await auth.api.signInEmail({
    body: input.data,
    headers: c.req.raw.headers,
    asResponse: true,
  });
  if (!response.ok) {
    if (response.status >= 500) throw new Error("Sign-in failed");
    return c.json({ error: "invalid_credentials" }, 401);
  }
  const result = await response.json<{ token?: string; user?: { role?: unknown } }>();
  const role = result.user?.role;
  const allowed = area === undefined || (area === "customer"
    ? role === "member" : role === "staff" || role === "admin");
  // Discard sessions from the wrong entrance or from credentials changed during verification.
  if (!allowed || !credential || credential !== await credentialForEmail(c.env.DB, input.data.email)) {
    if (result.token) await c.env.DB.prepare("DELETE FROM session WHERE token = ?").bind(result.token).run();
    return c.json({ error: "invalid_credentials" }, 401);
  }
  for (const cookie of response.headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  return c.json({ authenticated: true });
});

app.get("/api/auth/session", async (c) => {
  const area = c.req.query("area");
  if (area !== undefined && !isAuthArea(area)) return c.json({ error: "invalid_login_area" }, 400);
  const active = await readAuthSession(c.env, c.req.raw.headers, area);
  if (!active) return c.json({ error: "sign_in_required" }, 401);
  const { session, headers } = active;
  for (const cookie of headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  const staff = session.user.role === "staff" ? await c.env.DB.prepare(`
    SELECT can_earn_points AS earnPoints, can_redeem_rewards AS redeemRewards
    FROM users WHERE id = ? AND role = 'staff' AND active = 1
  `).bind(session.user.id).first<{ earnPoints: number; redeemRewards: number }>() : null;
  const admin = session.user.role === "admin";
  return c.json({
    user: {
      id: session.user.id, name: session.user.name, role: session.user.role, emailVerified: session.user.emailVerified,
      permissions: { earnPoints: admin || staff?.earnPoints === 1, redeemRewards: admin || staff?.redeemRewards === 1 },
    },
  });
});

app.post("/api/auth/logout", async (c) => {
  const area = c.req.query("area");
  if (area !== undefined && !isAuthArea(area)) return c.json({ error: "invalid_login_area" }, 400);
  const headers = c.req.raw.headers;
  const active = await readAuthSession(c.env, headers, area);
  const auth = active?.auth ?? createAuth(c.env, area);
  const response = await auth.api.signOut({ headers, asResponse: true });
  if (!response.ok) throw new Error("Sign-out failed");
  for (const cookie of response.headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  // Clear a legacy session for this area so the browser cannot fall back to it after sign-out.
  if (active?.area) {
    const legacy = await readSessionCookie(c.env, headers);
    const role = legacy?.session.user.role;
    if (legacy && role && accountArea(role) === active.area) {
      const cleared = await legacy.auth.api.signOut({ headers, asResponse: true });
      if (!cleared.ok) throw new Error("Legacy sign-out failed");
      for (const cookie of cleared.headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
    }
  }
  return c.json({ authenticated: false });
});

app.route("/api", accounts);
app.route("/api", appointments);
app.route("/api", points);
app.route("/api", pointClaims);
app.route("/api", passwords);
app.route("/api", accountEmail);
app.route("/api", push);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((_error, c) => {
  console.error({ event: "request_failed", method: c.req.method });
  return c.json({ error: "service_unavailable" }, 500, { "Cache-Control": "no-store" });
});

export default app;
