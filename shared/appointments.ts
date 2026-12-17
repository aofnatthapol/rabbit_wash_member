import { z } from "zod";
import { phoneSchema } from "./account";
import { memberCodeSchema } from "./points";

export const appointmentStatuses = ["scheduled", "received", "ready", "completed", "cancelled"] as const;
export type AppointmentStatus = typeof appointmentStatuses[number];
export const nextAppointmentStatus = { scheduled: "received", received: "ready", ready: "completed" } as const;
export const appointmentLabels: Record<AppointmentStatus, string> = {
  scheduled: "รอรับผ้า", received: "รับผ้าแล้ว", ready: "พร้อมส่งคืน", completed: "ส่งคืนแล้ว", cancelled: "ยกเลิก",
};
export const appointmentDetails = z.strictObject({
  customerName: z.string().trim().min(1).max(100), phone: phoneSchema,
  memberCode: memberCodeSchema.nullable(), service: z.string().trim().min(1).max(120),
  handoff: z.enum(["pickup", "shop"]), location: z.string().trim().max(300),
  pickupAt: z.iso.datetime(), returnAt: z.iso.datetime().nullable(), assigneeId: z.uuid().nullable(),
}).refine((value) => value.handoff === "shop" || value.location.length > 0, { path: ["location"] })
  .refine((value) => !value.returnAt || Date.parse(value.returnAt) >= Date.parse(value.pickupAt), { path: ["returnAt"] });

export type AppointmentDetails = z.infer<typeof appointmentDetails>;
export type Appointment = AppointmentDetails & {
  id: string; jobNumber: number; status: AppointmentStatus; version: number; assigneeName: string | null;
};
export const jobNumberSearch = z.string().trim().toUpperCase().regex(/^(?:RWJ-)?\d{1,15}$/)
  .transform((value) => Number(value.replace(/^RWJ-/, ""))).pipe(z.int().positive());
export const formatJobNumber = (number: number) => `RWJ-${String(number).padStart(6, "0")}`;
export type AppointmentEvent = Pick<Appointment, "version" | "status" | "pickupAt" | "returnAt" | "assigneeName"> & {
  actorName: string; recordedAt: string;
};
export const queueViews = ["active", "today", "overdue", "unassigned", "archived"] as const;
export type QueueView = typeof queueViews[number];
export type ShopOverview = {
  asOf: string;
  today: number;
  overdue: number;
  unassigned: number | null;
  pendingClaims: number | null;
  activeMembers: number | null;
  members: number | null;
};
