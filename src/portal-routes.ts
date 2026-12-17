import { BadgePlus, Bell, CalendarDays, Clock3, Gift, IdCard, LayoutGrid, LockKeyhole, PackagePlus, Settings2, Store, UserRound, UsersRound } from "lucide-react";

export const shopAppLogin = "/dashboard/login";
export const rewardSettingsPath = "/dashboard/settings/rewards";
export const shopAccountPath = "/dashboard/settings/account";
export const staffManagementPath = "/dashboard/settings/staff";
export const claimFormPath = "/member/claim";
export const claimHistoryPath = "/member/history?view=claims";
export const claimReviewPath = "/dashboard/point-claims";
export const shopAwardPath = "/dashboard/members";
export const shopAwardManualPath = shopAwardPath + "?method=manual";

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function shopLoginPath() {
  return isStandalone() ? shopAppLogin : "/login";
}

export const memberPages = [
  { page: "card", path: "/member", label: "หน้าหลัก", title: "สมาชิกของฉัน", icon: LayoutGrid },
  { page: "history", path: "/member/history", label: "ประวัติ", title: "ประวัติการใช้บริการและแต้ม", icon: Clock3 },
  { page: "rewards", path: "/member/rewards", label: "รางวัล", title: "รางวัลของฉัน", icon: Gift },
  { page: "account", path: "/member/account", label: "บัญชี", title: "ข้อมูลบัญชี", icon: UserRound },
  { page: "settings", path: "/member/settings", label: "ตั้งค่า", title: "ตั้งค่า", icon: Settings2 },
  { page: "claim", path: claimFormPath, label: "ขอแต้ม", title: "ขอแต้ม", icon: BadgePlus },
] as const;

export const dashboardPages = [
  { page: "overview", path: "/dashboard", label: "ภาพรวม", title: "ภาพรวมร้าน", icon: LayoutGrid },
  { page: "jobs", path: "/dashboard/jobs", label: "งาน", title: "คิวนัดหมาย", icon: CalendarDays },
  { page: "directory", path: "/dashboard/directory", label: "สมาชิก", title: "สมาชิก", icon: UsersRound },
  { page: "history", path: "/dashboard/history", label: "ประวัติ", title: "ประวัติรายการแต้ม", icon: Clock3 },
  { page: "members", path: shopAwardPath, label: "ให้แต้ม", title: "ให้แต้มสมาชิก", icon: BadgePlus },
  { page: "rewards", path: "/dashboard/rewards", label: "แลกรางวัล", title: "แลกรางวัล", icon: Gift },
  { page: "settings", path: "/dashboard/settings", label: "ตั้งค่า", title: "ตั้งค่าร้าน", icon: Settings2 },
  { page: "point-claims", path: claimReviewPath, label: "ตรวจคำขอแต้ม", title: "ตรวจคำขอแต้ม", icon: BadgePlus },
] as const;

export const memberSettings = [
  { page: "password", path: "/member/settings/password", title: "เปลี่ยนรหัสผ่าน", icon: LockKeyhole },
] as const;

export const dashboardSettings = [
  { page: "account", path: shopAccountPath, title: "บัญชี", icon: UserRound },
  { page: "staff-management", path: staffManagementPath, title: "พนักงานและสิทธิ์", icon: UsersRound, adminOnly: true },
  { page: "password", path: "/dashboard/settings/password", title: "เปลี่ยนรหัสผ่าน", icon: LockKeyhole },
  { page: "shop-contact", path: "/dashboard/settings/shop", title: "ช่องทางติดต่อร้าน", icon: Store },
  { page: "notifications", path: "/dashboard/settings/notifications", title: "การแจ้งเตือน", icon: Bell, adminOnly: true },
  { page: "share", path: "/dashboard/settings/share", title: "ลิงก์และ QR สำหรับลูกค้า", icon: IdCard },
  { page: "manage-rewards", path: rewardSettingsPath, title: "จัดการรางวัล", icon: PackagePlus, adminOnly: true },
  { page: "claim-machines", path: "/dashboard/settings/machines", title: "เครื่องสำหรับขอแต้ม", icon: Store, adminOnly: true },
] as const;

export const memberNav = [
  memberPages[0], memberPages[2], { page: "action", label: "ทำรายการ", icon: BadgePlus }, memberPages[1], memberPages[3],
] as const;

export const shopNav = [
  { ...dashboardPages[0], label: "หน้าหลัก" }, dashboardPages[1], { page: "action", label: "ทำรายการ", icon: BadgePlus },
  dashboardPages[2], dashboardPages[3],
] as const;

type MemberRoute = (typeof memberPages)[number] | (typeof memberSettings)[number];
type DashboardRoute = (typeof dashboardPages)[number] | (typeof dashboardSettings)[number];
export type PortalRoute = ({ area: "member" } & MemberRoute) | ({ area: "dashboard" } & DashboardRoute);
export type DashboardPage = DashboardRoute["page"];
export type MemberPage = MemberRoute["page"];

export function findPortalRoute(path: string): PortalRoute | undefined {
  const member = [...memberPages, ...memberSettings].find((route) => route.path === path);
  if (member) return { area: "member", ...member };
  const dashboard = [...dashboardPages, ...dashboardSettings].find((route) => route.path === path);
  if (dashboard) return { area: "dashboard", ...dashboard };
}
