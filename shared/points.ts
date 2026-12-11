import { z } from "zod";

export const defaultRewardId = "free-wash-13kg";
const rewardId = z.string().regex(/^[a-z0-9-]{1,64}$/);
export const rewardFields = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(240),
  cost: z.int().min(1).max(1000000),
  service: z.enum(["wash", "dry"]).nullable(),
  active: z.boolean(),
});
export const rewardUpdate = rewardFields.extend({ version: z.int().positive() });
export const rewardCreate = rewardFields.extend({ id: z.uuid() });
export type Reward = Omit<z.infer<typeof rewardFields>, "active"> & { id: string; version: number };
export type ManagedReward = Reward & { active: number };
export const pointKinds = ["earn", "redeem", "adjust", "reverse"] as const;
export const memberCodeSchema = z.string().trim().toUpperCase().regex(/^(?:RWM[0-9]{4}(?!0000)[0-9]{4}|RW-[0-9A-F]{12})$/);
const key = z.uuid();
const serviceRef = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9./_-]{0,59}$/).optional();
const reason = z.string().trim().min(1).max(200);
export const pointRequest = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("earn"), key, wash: z.boolean(), dry: z.boolean(), serviceRef })
    .refine(({ wash, dry }) => wash || dry),
  z.strictObject({
    kind: z.literal("redeem"), key, expectedBalance: z.int().nonnegative(), serviceRef,
    rewardId: rewardId.optional(),
    expectedRewardCost: z.int().positive().optional(),
    expectedRewardVersion: z.int().positive().optional(),
  }).refine(({ rewardId, expectedBalance }) => rewardId !== undefined || expectedBalance >= 10),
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

export type PointNotification = Pick<PointEntry, "id" | "kind" | "delta" | "rewardName" | "createdAt">;
export type MemberNotifications = {
  items: PointNotification[];
  availableReward: Pick<Reward, "name" | "cost"> | null;
};
