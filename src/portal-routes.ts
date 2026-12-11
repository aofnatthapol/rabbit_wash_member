import { BadgePlus, Bell, Clock3, Gift, IdCard, LayoutGrid, LockKeyhole, PackagePlus, Settings2, Store, UserRound } from "lucide-react";

export const shopAppLogin = "/dashboard/login";
export const rewardSettingsPath = "/dashboard/settings/rewards";
export const shopAccountPath = "/dashboard/settings/account";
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
  { page: "card", path: "/member", label: "บัตรสมาชิก", title: "บัตรสมาชิก", icon: IdCard },
  { page: "history", path: "/member/history", label: "ประวัติ", title: "ประวัติการใช้บริการและแต้ม", icon: Clock3 },
  { page: "rewards", path: "/member/rewards", label: "รางวัล", title: "รางวัลของฉัน", icon: Gift },
  { page: "account", path: "/member/account", label: "บัญชี", title: "ข้อมูลบัญชี", icon: UserRound },
  { page: "settings", path: "/member/settings", label: "ตั้งค่า", title: "ตั้งค่า", icon: Settings2 },
] as const;

export const dashboardPages = [
  { page: "overview", path: "/dashboard", label: "ภาพรวม", title: "ภาพรวมร้าน", icon: LayoutGrid },
  { page: "history", path: "/dashboard/history", label: "ประวัติ", title: "ประวัติรายการแต้ม", icon: Clock3 },
  { page: "members", path: shopAwardPath, label: "ให้แต้ม", title: "ให้แต้มสมาชิก", icon: BadgePlus },
  { page: "rewards", path: "/dashboard/rewards", label: "แลกรางวัล", title: "แลกรางวัล", icon: Gift },
  { page: "settings", path: "/dashboard/settings", label: "ตั้งค่า", title: "ตั้งค่าร้าน", icon: Settings2 },
] as const;

export const memberSettings = [
  { page: "password", path: "/member/settings/password", title: "เปลี่ยนรหัสผ่าน", icon: LockKeyhole },
] as const;

export const dashboardSettings = [
  { page: "account", path: shopAccountPath, title: "บัญชี", icon: UserRound },
  { page: "password", path: "/dashboard/settings/password", title: "เปลี่ยนรหัสผ่าน", icon: LockKeyhole },
  { page: "shop-contact", path: "/dashboard/settings/shop", title: "ช่องทางติดต่อร้าน", icon: Store },
  { page: "notifications", path: "/dashboard/settings/notifications", title: "การแจ้งเตือน", icon: Bell, adminOnly: true },
  { page: "manage-rewards", path: rewardSettingsPath, title: "จัดการรางวัล", icon: PackagePlus, adminOnly: true },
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
