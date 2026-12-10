import { betterAuth } from "better-auth";
import { hashPassword } from "better-auth/crypto";
import { accountRoles, TERMS_VERSION } from "../../shared/account";

const membershipYear = new Intl.DateTimeFormat("en-GB", {
  calendar: "gregory",
  timeZone: "Asia/Bangkok",
  year: "numeric",
});

export function createAuth(env: Env) {
  return betterAuth({
    baseURL: env.APP_ORIGIN,
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    user: {
      modelName: "users",
      additionalFields: {
        role: { type: [...accountRoles], input: false },
        active: { type: "boolean", input: false },
      },
    },
    advanced: {
      useSecureCookies: new URL(env.APP_ORIGIN).protocol === "https:",
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await env.DB.prepare("SELECT active FROM users WHERE id = ?")
              .bind(session.userId)
              .first<{ active: number }>();
            if (user?.active !== 1) return false;
          },
        },
      },
    },
    // Hono applies the configured Workers rate-limit binding before calling auth.
    rateLimit: { enabled: false },
    logger: { disabled: true },
  });
}

export async function registerMember(
  env: Env,
  input: { email: string; phone: string; password: string },
) {
  const userId = crypto.randomUUID();
  const hash = await hashPassword(input.password);
  const registeredAt = new Date();
  const now = registeredAt.toISOString();
  const prefix = "RWM" + membershipYear.format(registeredAt);
  const db = env.DB;
  // Better Auth's credential account uses the user ID as its account ID.
  // D1 must commit the user, credential, and member together.
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, name, email, phone, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(userId, "สมาชิก Rabbit Wash", input.email, input.phone, now, now),
    db.prepare(`
      INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
      VALUES (?, ?, 'credential', ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), userId, userId, hash, now, now),
    // Allocate inside the write transaction. Disabled members remain in the indexed range.
    // An exhausted year yields NULL so the existing NOT NULL constraint rolls back the batch.
    db.prepare(`
      INSERT INTO members (user_id, member_code, terms_version, terms_accepted_at)
      SELECT ?, CASE WHEN last_number < 9999 THEN ? || printf('%04d', last_number + 1) END, ?, ?
      FROM (
        SELECT COALESCE((
          SELECT CAST(substr(member_code, -4) AS INTEGER)
          FROM members
          WHERE member_code BETWEEN ? AND ?
          ORDER BY member_code DESC LIMIT 1
        ), 0) AS last_number
      )
    `).bind(userId, prefix, TERMS_VERSION, now, prefix + "0001", prefix + "9999"),
  ]);
}
