import { betterAuth } from "better-auth";
import { hashPassword } from "better-auth/crypto";
import { accountRoles, TERMS_VERSION } from "../shared/account";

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
  const now = new Date().toISOString();
  const hash = await hashPassword(input.password);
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
    db.prepare(`
      INSERT INTO members (user_id, member_code, terms_version, terms_accepted_at)
      VALUES (?, ?, ?, ?)
    `).bind(userId, "RW-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase(),
      TERMS_VERSION, now),
  ]);
}
