import { hashPassword } from "better-auth/crypto";

export async function bootstrapAdmin(db: D1Database, input: { email: string; password: string; phone?: string }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const hash = await hashPassword(input.password);
  const [created] = await db.batch([
    db.prepare(`
      INSERT INTO users (id, name, email, phone, role, createdAt, updatedAt)
      SELECT ?, 'เจ้าของร้าน Rabbit Wash', ?, ?, 'admin', ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')
        AND NOT EXISTS (SELECT 1 FROM audit_log WHERE action = 'admin_bootstrapped')
    `).bind(id, input.email, input.phone ?? null, now, now),
    db.prepare(`
      INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
      SELECT ?, id, 'credential', id, ?, ?, ? FROM users WHERE id = ?
    `).bind(crypto.randomUUID(), hash, now, now, id),
    db.prepare(`
      INSERT INTO audit_log (id, actor_id, target_id, action, created_at)
      SELECT ?, id, id, 'admin_bootstrapped', ? FROM users WHERE id = ?
    `).bind(crypto.randomUUID(), now, id),
  ]);
  return created.meta.changes === 1;
}
