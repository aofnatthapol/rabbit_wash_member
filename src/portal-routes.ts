import { Bell, Clock3, Gift, IdCard, LayoutGrid, LockKeyhole, Settings2, Store, UserRound, UsersRound } from "lucide-react";

export const shopAppLogin = "/dashboard/login";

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
  { page: "members", path: "/dashboard/members", label: "ให้แต้ม", title: "ให้แต้มสมาชิก", icon: UsersRound },
  { page: "history", path: "/dashboard/history", label: "ประวัติ", title: "ประวัติรายการแต้ม", icon: Clock3 },
  { page: "rewards", path: "/dashboard/rewards", label: "รางวัล", title: "แลกรางวัล", icon: Gift },
  { page: "account", path: "/dashboard/account", label: "บัญชี", title: "บัญชีหลังร้าน", icon: UserRound },
  { page: "settings", path: "/dashboard/settings", label: "ตั้งค่า", title: "ตั้งค่าร้าน", icon: Settings2 },
] as const;

export const memberSettings = [
  { page: "password", path: "/member/settings/password", title: "เปลี่ยนรหัสผ่าน", icon: LockKeyhole },
] as const;

export const dashboardSettings = [
  { page: "password", path: "/dashboard/settings/password", title: "เปลี่ยนรหัสผ่าน", icon: LockKeyhole },
  { page: "shop-contact", path: "/dashboard/settings/shop", title: "ช่องทางติดต่อร้าน", icon: Store },
] as const;

export const notificationsRoute = { page: "notifications", path: "/member/notifications", title: "การแจ้งเตือน", icon: Bell } as const;
type MemberRoute = (typeof memberPages)[number] | (typeof memberSettings)[number] | typeof notificationsRoute;
const manageRewards = { page: "manage-rewards", path: "/dashboard/rewards/manage", title: "จัดการรางวัล" } as const;
type DashboardRoute = (typeof dashboardPages)[number] | (typeof dashboardSettings)[number] | typeof manageRewards;
export type PortalRoute = ({ area: "member" } & MemberRoute) | ({ area: "dashboard" } & DashboardRoute);
export type DashboardPage = DashboardRoute["page"];
export type MemberPage = MemberRoute["page"];

export function findPortalRoute(path: string): PortalRoute | undefined {
  const member = [...memberPages, ...memberSettings, notificationsRoute].find((route) => route.path === path);
  if (member) return { area: "member", ...member };
  const dashboard = [...dashboardPages, ...dashboardSettings, manageRewards].find((route) => route.path === path);
  if (dashboard) return { area: "dashboard", ...dashboard };
}
