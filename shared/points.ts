import { z } from "zod";

export const REWARD_COST = 10;
export const REWARD_NAME = "ซักฟรีเครื่อง 13 KG";
export const pointKinds = ["earn", "redeem", "adjust", "reverse"] as const;
export const memberCodeSchema = z.string().trim().toUpperCase().regex(/^(?:RWM[0-9]{4}(?!0000)[0-9]{4}|RW-[0-9A-F]{12})$/);
const key = z.uuid();
const serviceRef = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9./_-]{0,59}$/).optional();
const reason = z.string().trim().min(1).max(200);
export const pointRequest = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("earn"), key, wash: z.boolean(), dry: z.boolean(), serviceRef })
    .refine(({ wash, dry }) => wash || dry),
  z.strictObject({ kind: z.literal("redeem"), key, expectedBalance: z.int().min(REWARD_COST), serviceRef }),
  z.strictObject({ kind: z.literal("adjust"), key, delta: z.int().min(-10000).max(10000).refine((n) => n !== 0), reason }),
  z.strictObject({ kind: z.literal("reverse"), key, transactionId: z.int().positive(), reason }),
]);

export type PointRequest = z.infer<typeof pointRequest>;
export type PointEntry = {
  id: number;
  kind: typeof pointKinds[number];
  service: "wash" | "dry" | null;
  serviceRef: string | null;
  rewardName: string | null;
  rewardCost: number | null;
  delta: number;
  balanceAfter: number;
  reason: string | null;
  reversesId: number | null;
  reversed: number;
  actor: string;
  createdAt: string;
};
