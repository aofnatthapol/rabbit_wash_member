import { z } from "zod";

export const slipMaxBytes = 350_000;
export const slipSourceMaxBytes = 10 * 1024 * 1024;
export const slipRetentionMs = 30 * 86_400_000;
export const slipMimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const claimServices = ["wash", "dry"] as const;
export const claimServiceLabels = { wash: "ซัก", dry: "อบ" } as const;
export const claimStatusLabels = { pending: "รอตรวจสอบ", approved: "ได้รับแต้ม", needs_info: "ต้องส่งข้อมูลเพิ่ม" } as const;
export const machineNumberPattern = "[0-9]{1,20}";
export const machineFields = z.strictObject({
  number: z.string().trim().regex(new RegExp(`^${machineNumberPattern}$`)),
  service: z.enum(claimServices),
});
export const claimSubmission = machineFields.extend({ id: z.uuid(), usedAt: z.iso.datetime() });
export const claimReview = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve"), reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9./_-]{0,59}$/) }),
  z.strictObject({ decision: z.literal("needs_info"), note: z.string().trim().min(1).max(200) }),
]);

export type Machine = z.infer<typeof machineFields> & { active: boolean };
export type PointClaim = {
  id: string; number: string; service: keyof typeof claimServiceLabels; usedAt: string;
  status: keyof typeof claimStatusLabels; createdAt: string; reviewNote: string | null;
};
export type ReviewClaim = PointClaim & { memberCode: string; paymentRef: string | null; reviewedAt: string | null };
