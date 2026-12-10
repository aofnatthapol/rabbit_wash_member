import { hashPassword } from "better-auth/crypto";
import { Hono } from "hono";
import { accountEmailRequestSchema, emailVerificationSchema, passwordResetSchema } from "../../shared/account";
import { readJson } from "../http";
import { sendAccountEmail } from "./resend";

type Purpose = "verify" | "reset";
const emailRoutes = new Hono<{ Bindings: Env }>();
const minute = 60_000;
const hour = 60 * minute;
const messages = {
  verify: { path: "/verify-email", subject: "ยืนยันอีเมล Rabbit Wash", lifetime: 24 * hour },
  reset: { path: "/reset-password", subject: "ตั้งรหัสผ่านใหม่ Rabbit Wash", lifetime: 30 * minute },
} as const;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function digest(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
}

export async function deliverAccountEmail(env: Env, email: string, purpose: Purpose) {
  const sender = accountEmailSender(env);
  if (!sender) return;
  try {
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = await digest(token);
    const message = messages[purpose];
    const now = Date.now();
    // Atomically reserve the next send, even when requests reach different Workers.
    const eligible = await env.DB.prepare(`
      INSERT INTO account_email_challenges
        (user_id, purpose, email, token_hash, credential_updated_at, expires_at, next_send_at,
          send_window_started_at, send_count)
      SELECT u.id, ?, u.email, ?, CASE WHEN ? = 'reset' THEN a.updatedAt END, ?, ?, ?, 1
      FROM users u JOIN account a ON a.userId = u.id AND a.providerId = 'credential'
      WHERE u.email = ? AND u.role = 'member' AND u.active = 1 AND a.password IS NOT NULL
        AND u.emailVerified = ?
      ON CONFLICT(user_id, purpose) DO UPDATE SET
        email = excluded.email, token_hash = excluded.token_hash,
        credential_updated_at = excluded.credential_updated_at, expires_at = excluded.expires_at,
        next_send_at = excluded.next_send_at, consumed_by = NULL,
        send_window_started_at = CASE WHEN account_email_challenges.send_window_started_at <= ?
          THEN excluded.send_window_started_at ELSE account_email_challenges.send_window_started_at END,
        send_count = CASE WHEN account_email_challenges.send_window_started_at <= ?
          THEN 1 ELSE account_email_challenges.send_count + 1 END
      WHERE account_email_challenges.next_send_at <= ? AND
        (account_email_challenges.send_window_started_at <= ? OR account_email_challenges.send_count < 5)
      RETURNING email
    `).bind(purpose, tokenHash, purpose, now + message.lifetime, now + minute, now,
      email, Number(purpose === "reset"), now - hour, now - hour, now, now - hour).first<{ email: string }>();
    if (!eligible) return;

    const url = new URL(message.path, env.APP_ORIGIN);
    // The fragment stays in the browser until the user submits the form.
    url.hash = "token=" + token;
    const sent = await sendAccountEmail(sender.apiKey, sender.address, eligible.email, message.subject,
      `${message.subject}\n\n${url}\n\nหากคุณไม่ได้ขอรายการนี้ คุณสามารถละเว้นอีเมลนี้ได้`, crypto.randomUUID());
    if (!sent) console.warn({ event: "account_email_delivery_failed", purpose });
  } catch {
    console.error({ event: "account_email_request_failed", purpose });
  }
}

function accountEmailSender(env: Env) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const address = env.RESEND_FROM_EMAIL?.trim();
  return apiKey && address ? { apiKey, address } : null;
}

export function accountEmailEnabled(env: Env) {
  return accountEmailSender(env) !== null;
}

emailRoutes.get("/auth/email-status", (c) => c.json({ enabled: accountEmailEnabled(c.env) }));

for (const [path, purpose] of [["/auth/email-verification/request", "verify"], ["/auth/password-reset/request", "reset"]] as const) {
  emailRoutes.post(path, async (c) => {
    if (!accountEmailEnabled(c.env)) return c.json({ error: "account_email_unavailable" }, 503);
    const { success } = await c.env.AUTH_RATE_LIMIT.limit({
      key: `account-email:${purpose}:${c.req.header("CF-Connecting-IP") ?? "local"}`,
    });
    if (!success) return c.json({ error: "try_again_later" }, 429);
    const input = accountEmailRequestSchema.safeParse(await readJson(c.req.raw));
    if (!input.success) return c.json({ error: "invalid_email" }, 400);
    c.executionCtx.waitUntil(deliverAccountEmail(c.env, input.data.email, purpose));
    return c.json({ accepted: true }, 202);
  });
}

emailRoutes.post("/auth/email-verification/confirm", async (c) => {
  const { success } = await c.env.AUTH_RATE_LIMIT.limit({
    key: "confirm-email:" + (c.req.header("CF-Connecting-IP") ?? "local"),
  });
  if (!success) return c.json({ error: "try_again_later" }, 429);
  const input = emailVerificationSchema.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_token" }, 400);

  const tokenHash = await digest(input.data.token);
  const claim = crypto.randomUUID();
  const now = Date.now();
  const [consumed] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE account_email_challenges AS challenge SET consumed_by = ?
      WHERE token_hash = ? AND purpose = 'verify' AND consumed_by IS NULL AND expires_at > ?
        AND EXISTS (SELECT 1 FROM users WHERE id = challenge.user_id AND email = challenge.email
          AND role = 'member' AND active = 1 AND emailVerified = 0)
      RETURNING user_id`).bind(claim, tokenHash, now),
    c.env.DB.prepare(`UPDATE users SET emailVerified = 1, updatedAt = ?
      WHERE id = (SELECT user_id FROM account_email_challenges WHERE token_hash = ? AND consumed_by = ?)`)
      .bind(new Date(now).toISOString(), tokenHash, claim),
  ]);
  if (consumed.results.length !== 1) return c.json({ error: "invalid_token" }, 400);
  return c.json({ verified: true });
});

emailRoutes.post("/auth/password-reset/confirm", async (c) => {
  const { success } = await c.env.AUTH_RATE_LIMIT.limit({
    key: "confirm-reset:" + (c.req.header("CF-Connecting-IP") ?? "local"),
  });
  if (!success) return c.json({ error: "try_again_later" }, 429);
  const input = passwordResetSchema.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_password_reset" }, 400);

  const tokenHash = await digest(input.data.token);
  // Check eligibility before doing expensive password hashing, and check it again when claiming the token.
  const eligibleCredential = `SELECT u.id AS user_id, a.id AS account_id
    FROM account_email_challenges challenge JOIN users u ON u.id = challenge.user_id AND u.email = challenge.email
    JOIN account a ON a.userId = u.id AND a.providerId = 'credential'
    WHERE challenge.token_hash = ? AND challenge.purpose = 'reset' AND challenge.consumed_by IS NULL
      AND challenge.expires_at > ? AND a.updatedAt = challenge.credential_updated_at AND a.password IS NOT NULL
      AND u.role = 'member' AND u.active = 1 AND u.emailVerified = 1`;
  const credential = await c.env.DB.prepare(eligibleCredential).bind(tokenHash, Date.now())
    .first<{ user_id: string; account_id: string }>();
  if (!credential) return c.json({ error: "invalid_token" }, 400);

  const password = await hashPassword(input.data.newPassword);
  const claim = crypto.randomUUID();
  const now = Date.now();
  // Only statements that see this request's claim may change credentials or delete sessions.
  const claimed = "EXISTS (SELECT 1 FROM account_email_challenges WHERE token_hash = ? AND consumed_by = ?)";
  const [consumed] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE account_email_challenges SET consumed_by = ? WHERE token_hash = ?
      AND EXISTS (SELECT 1 FROM (${eligibleCredential}) WHERE account_id = ?) RETURNING user_id`)
      .bind(claim, tokenHash, tokenHash, now, credential.account_id),
    c.env.DB.prepare(`UPDATE account SET password = ?, updatedAt = ? WHERE id = ? AND ${claimed}`)
      .bind(password, new Date(now).toISOString(), credential.account_id, tokenHash, claim),
    c.env.DB.prepare(`DELETE FROM session WHERE userId = ? AND ${claimed}`)
      .bind(credential.user_id, tokenHash, claim),
  ]);
  if (consumed.results.length !== 1) return c.json({ error: "invalid_token" }, 400);
  return c.json({ changed: true });
});

export default emailRoutes;
