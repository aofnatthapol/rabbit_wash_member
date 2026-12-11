import { z } from "zod";

const vapidSchema = z.strictObject({
  subject: z.string().regex(/^(?:mailto:|https:\/\/)[^\s]+$/),
  publicKey: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
  privateKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export function pushKeys(env: Env & { WEB_PUSH_VAPID?: string }) {
  try {
    const keys = vapidSchema.safeParse(JSON.parse(env.WEB_PUSH_VAPID ?? "null"));
    return keys.success ? keys.data : null;
  } catch {
    return null;
  }
}

export function supportedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname;
    return url.href === value && url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
      url.pathname !== "/" && (
        host === "fcm.googleapis.com" || host === "updates.push.services.mozilla.com" || host.endsWith(".push.apple.com")
      );
  } catch {
    return false;
  }
}
