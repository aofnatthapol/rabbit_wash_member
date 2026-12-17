import { z } from "zod";

export const accountRoles = ["member", "staff", "admin"] as const;
export type AccountRole = typeof accountRoles[number];
export type AuthArea = "shop" | "customer";
export const staffPermissionColumns = {
  earnPoints: "can_earn_points",
  redeemRewards: "can_redeem_rewards",
} as const;
export type StaffPermission = keyof typeof staffPermissionColumns;
export type StaffPermissions = Record<StaffPermission, boolean>;
export const TERMS_VERSION = "2026-12-09";

export function isAuthArea(value: unknown): value is AuthArea {
  return value === "shop" || value === "customer";
}

export function accountArea(role: AccountRole): AuthArea {
  return role === "member" ? "customer" : "shop";
}

export const emailSchema = z.string().trim().toLowerCase().max(254, "อีเมลยาวเกินไป")
  .pipe(z.email("กรอกอีเมลให้ถูกต้อง"));
export const phoneSchema = z.string().trim().max(30, "เบอร์โทรยาวเกินไป")
  .transform((value) => value.replace(/[ ()-]/g, "").replace(/^0/, "+66"))
  .pipe(z.string().regex(/^\+66(?:[2-57]\d{7}|[689]\d{8})$/, "กรอกเบอร์โทรในประเทศไทยให้ถูกต้อง"));
export const passwordSchema = z.string().min(12, "รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร")
  .max(128, "รหัสผ่านต้องมีไม่เกิน 128 ตัวอักษร");

export const registrationSchema = z.object({
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  confirmPassword: z.string().max(128, "รหัสผ่านต้องมีไม่เกิน 128 ตัวอักษร"),
  acceptTerms: z.boolean().refine((accepted) => accepted, "โปรดยอมรับเงื่อนไขการใช้บริการ"),
}).strict().refine((input) => input.password === input.confirmPassword, {
  path: ["confirmPassword"],
  message: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "กรอกรหัสผ่าน").max(128, "รหัสผ่านยาวเกินไป"),
}).strict();

const accountEmailToken = z.string().regex(/^[0-9a-f]{64}$/);
export const accountEmailRequestSchema = z.strictObject({ email: emailSchema });
export const emailVerificationSchema = z.strictObject({ token: accountEmailToken });
export const passwordResetSchema = z.strictObject({
  token: accountEmailToken,
  newPassword: passwordSchema,
  confirmPassword: z.string().max(128),
}).refine((input) => input.newPassword === input.confirmPassword, {
  path: ["confirmPassword"], message: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน",
});

export const passwordChangeSchema = z.strictObject({
  currentPassword: z.string().min(1, "กรอกรหัสผ่านปัจจุบัน").max(128),
  newPassword: passwordSchema,
  confirmPassword: z.string().max(128),
}).refine((input) => input.newPassword === input.confirmPassword, {
  path: ["confirmPassword"], message: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน",
}).refine((input) => input.currentPassword !== input.newPassword, {
  path: ["newPassword"], message: "รหัสผ่านใหม่ต้องต่างจากรหัสผ่านปัจจุบัน",
});
