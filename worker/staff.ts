import { hashPassword } from "better-auth/crypto";

export async function createStaff(
  env: Env,
  actor: { userId: string; sessionId: string },
  input: { name: string; email: string; password: string },
) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const hash = await hashPassword(input.password);
  const db = env.DB;
  const [created] = await db.batch([
    db.prepare(`INSERT INTO users (id, name, email, role, createdAt, updatedAt)
      SELECT ?, ?, ?, 'staff', ?, ? FROM users u JOIN session s ON s.userId = u.id
      WHERE u.id = ? AND u.role = 'admin' AND u.active = 1 AND s.id = ?
        AND julianday(s.expiresAt) > julianday(?) RETURNING id`)
      .bind(id, input.name, input.email, now, now, actor.userId, actor.sessionId, now),
    db.prepare(`INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
      SELECT ?, id, 'credential', id, ?, ?, ? FROM users WHERE id = ?`)
      .bind(crypto.randomUUID(), hash, now, now, id),
    db.prepare(`INSERT INTO audit_log (id, actor_id, target_id, action, created_at)
      SELECT ?, ?, id, 'staff_created', ? FROM users WHERE id = ?`)
      .bind(crypto.randomUUID(), actor.userId, now, id),
  ]);
  return created.results.length === 1;
}
