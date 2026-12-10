import { hashPassword, verifyPassword } from "better-auth/crypto";
import { Hono } from "hono";
import { passwordChangeSchema } from "../../shared/account";
import { requireRole, type AccountContext } from "./account-routes";
import { createAuth } from "./auth";
import { readJson } from "../http";

const passwords = new Hono<AccountContext>();

export function credentialForEmail(db: D1Database, email: string) {
  return db.prepare(`SELECT a.password FROM users u JOIN account a ON a.userId = u.id AND a.providerId = 'credential'
    WHERE u.email = ?`).bind(email).first<string>("password");
}

passwords.post("/auth/password", requireRole("member", "staff", "admin"), async (c) => {
  const limit = await c.env.AUTH_RATE_LIMIT.limit({ key: "password-change:" + c.var.userId });
  if (!limit.success) return c.json({ error: "try_again_later" }, 429);
  const input = passwordChangeSchema.safeParse(await readJson(c.req.raw));
  if (!input.success) return c.json({ error: "invalid_password_change" }, 400);
  const credential = await c.env.DB.prepare("SELECT id, password FROM account WHERE userId = ? AND providerId = 'credential'")
    .bind(c.var.userId).first<{ id: string; password: string | null }>();
  if (!credential?.password || !await verifyPassword({ hash: credential.password, password: input.data.currentPassword })) {
    return c.json({ error: "invalid_current_password" }, 400);
  }
  const nextHash = await hashPassword(input.data.newPassword);
  const now = new Date().toISOString();
  const [changed] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE account SET password = ?, updatedAt = ? WHERE id = ? AND password = ?
      AND EXISTS (SELECT 1 FROM users u JOIN session s ON s.userId = u.id
        WHERE u.id = ? AND u.active = 1 AND s.id = ? AND julianday(s.expiresAt) > julianday(?))
      RETURNING id`).bind(nextHash, now, credential.id, credential.password, c.var.userId, c.var.sessionId, now),
    c.env.DB.prepare(`DELETE FROM session WHERE userId = ? AND EXISTS (SELECT 1 FROM account WHERE id = ? AND password = ?)`)
      .bind(c.var.userId, credential.id, nextHash),
  ]);
  if (changed.results.length !== 1) return c.json({ error: "password_change_conflict" }, 409);
  // A revoked token cannot authenticate. Invalidate the browser cookie as well.
  const logout = await createAuth(c.env, c.var.sessionArea).api.signOut({ headers: c.req.raw.headers, asResponse: true });
  for (const cookie of logout.headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  return c.json({ changed: true });
});

export default passwords;
