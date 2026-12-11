import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, LogOut, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { accountArea, type AuthArea } from "../shared/account";
import { accountPath, type Session } from "./account/account-form";
import { InstallApp } from "./account/install-app";
import { ApiError, json, request } from "./api";
import { BackOffice } from "./loyalty/back-office";
import { MemberArea, useMember } from "./loyalty/member";
import { FirstLaunchPush, PushSettings } from "./loyalty/push-settings";
import { dashboardPages, dashboardSettings, memberPages, memberSettings, notificationsRoute, shopLoginPath, type PortalRoute } from "./portal-routes";

export function Portal({ route }: { route: PortalRoute }) {
  const memberArea = route.area === "member";
  const area: AuthArea = memberArea ? "customer" : "shop";
  const loginPath = memberArea ? "/customer" : shopLoginPath();
  const [session, setSession] = useState<Session>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const { member, failed: memberFailed } = useMember(session?.user.role === "member");

  useEffect(() => {
    const controller = new AbortController();
    const loginRequired = loginPath + "?signin=required";
    void request<Session>("/api/auth/session?area=" + area, { signal: controller.signal }).then((data) => {
      if (accountArea(data.user.role) !== area) location.replace(loginRequired);
      else setSession(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) location.replace(loginRequired);
      else setLoadFailed(true);
    });
    return () => controller.abort();
  }, [area, loginPath]);

  async function logout() {
    setLogoutFailed(false);
    setSigningOut(true);
    try {
      await request("/api/auth/logout?area=" + area, json("POST", {}));
      location.replace(loginPath);
    } catch {
      setLogoutFailed(true);
      setSigningOut(false);
    }
  }

  if (!session) {
    return (
      <main className="portal-content">
        {loadFailed ? <LoadError /> : <p role="status">กำลังตรวจสอบบัญชี…</p>}
      </main>
    );
  }

  const brand = <a className="app-brand" href={accountPath(session.user.role)}>
    <span className="app-brand-mark"><img src={memberArea ? "/rabbit-wash.png" : "/icons/rabbit-shop-192.png"} alt="" width="48" height="48" /></span>
    <span><strong>{memberArea ? "Rabbit Wash Member" : "Rabbit Wash Shop"}</strong><small>{memberArea ? "สมาชิก" : "ระบบจัดการร้าน"}</small></span>
  </a>;
  const signOut = <button type="button" className="settings-option settings-signout" onClick={() => void logout()} disabled={signingOut}>
    <LogOut size={19} aria-hidden="true" /><span>{signingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</span>
  </button>;
  const logoutNotice = logoutFailed && <p role="alert" className="notice error">ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง</p>;
  const settingsPath = memberArea ? "/member/settings" : "/dashboard/settings";
  const settingsDetail = route.path.startsWith(settingsPath + "/");
  const settingsBack = settingsDetail && <a href={settingsPath} className="settings-back">
    <ArrowLeft size={17} aria-hidden="true" />กลับไปตั้งค่า
  </a>;
  const skipNavigation = <a className="skip-navigation" href="#portal-main">ข้ามไปเนื้อหา</a>;
  const navigation = <nav className="portal-navigation" aria-label={memberArea ? "เมนูสมาชิก" : "เมนูร้านค้า"}>
    {(memberArea ? memberPages.filter((item) => item.page !== "account") : dashboardPages).map(({ path, label, icon: Icon }) =>
      <a key={path} href={path} aria-current={path === route.path || (settingsDetail && path === settingsPath) ||
        (route.page === "manage-rewards" && path === "/dashboard/rewards") ? "page" : undefined}>
        <Icon size={19} aria-hidden="true" /><span>{label}</span>
      </a>)}
  </nav>;

  if (route.area === "member") return <div className="app-shell member-shell">
    {skipNavigation}
    <header className="member-topbar"><div>{brand}{navigation}
      <div className="member-header-actions">
        <a className="button secondary account-icon" href={notificationsRoute.path} aria-label={notificationsRoute.title}
          aria-current={route.page === "notifications" ? "page" : undefined}>
          <notificationsRoute.icon size={21} aria-hidden="true" />
        </a>
        <a className="button secondary account-icon" href="/member/account" aria-label="ข้อมูลบัญชี"
          aria-current={route.page === "account" ? "page" : undefined}>
          <UserRound size={21} aria-hidden="true" />
        </a>
      </div>
    </div></header>
    <main className="member-content" id="portal-main" tabIndex={-1}>
      {logoutNotice}
      <div className="member-title">
        <h1 id="member-page-title">{route.title}</h1>
      </div>
      {settingsBack}
      {route.page !== "settings" && <FirstLaunchPush key={session.user.id} userId={session.user.id} />}
      {route.page === "settings" ? <><SettingsMenu signOut={signOut} /><InstallApp /><PushSettings /></> :
        <MemberArea page={route.page} member={member} failed={memberFailed} />}
    </main>
  </div>;

  const admin = session.user.role === "admin";
  return <div className="app-shell staff-shell">
    {skipNavigation}
    <aside className="staff-sidebar">
      {brand}
      {navigation}
      <p className="staff-role"><ShieldCheck size={15} aria-hidden="true" />{admin ? "ผู้ดูแลระบบ" : "พนักงาน"}</p>
    </aside>
    <main className="staff-content" id="portal-main" tabIndex={-1}>
      <header className="staff-title">
        <h1>{route.title}</h1>
      </header>
      {logoutNotice}
      {settingsBack}
      {route.page === "settings" ? <><SettingsMenu shop signOut={signOut} /><InstallApp /></> :
        <BackOffice admin={admin} area={route.page} accounts={<AdminAccounts />} />}
    </main>
  </div>;
}

function SettingsMenu({ shop = false, signOut }: { shop?: boolean; signOut: ReactNode }) {
  const options = shop ? dashboardSettings : memberSettings;
  return <ul className="card portal-form-page settings-menu" role="list">
    {options.map((item) => <li key={item.path}><SettingsOption item={item} /></li>)}
    <li>{signOut}</li>
  </ul>;
}

function SettingsOption({ item: { path, title, icon: Icon } }: { item: { path: string; title: string; icon: LucideIcon } }) {
  return <a href={path} className="settings-option">
    <Icon size={19} aria-hidden="true" />{title}<ChevronRight className="settings-chevron" size={18} aria-hidden="true" />
  </a>;
}

function LoadError() {
  return (
    <div>
      <p role="alert" className="notice error">โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง</p>
      <button type="button" className="button secondary" onClick={() => location.reload()}>ลองอีกครั้ง</button>
    </div>
  );
}

function handleReadError(error: unknown, onError: () => void) {
  if (error instanceof ApiError && error.status === 401) location.replace(shopLoginPath());
  else onError();
}

type ManagedAccount = { id: string; email: string; role: "member" | "staff"; active: boolean };
type AccountPage = { items: ManagedAccount[]; nextCursor: string | null };

function AdminAccounts() {
  const [page, setPage] = useState<AccountPage>();
  const [failure, setFailure] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request<AccountPage>("/api/admin/accounts", { signal: controller.signal }).then(setPage)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) handleReadError(error, () => setFailure(true));
      });
    return () => controller.abort();
  }, []);

  async function more(cursor: string) {
    setMessage("");
    setPending(true);
    try {
      const next = await request<AccountPage>("/api/admin/accounts?cursor=" + encodeURIComponent(cursor));
      setPage((current) => ({ ...next, items: [...(current?.items ?? []), ...next.items] }));
    } catch (error) {
      handleReadError(error, () => {
        setIsError(true);
        setMessage("โหลดบัญชีเพิ่มเติมไม่สำเร็จ กรุณาลองอีกครั้ง");
      });
    } finally {
      setPending(false);
    }
  }

  async function change(account: ManagedAccount) {
    if (pending) return;
    const action = account.active ? "ปิดบัญชีและให้ออกจากระบบทุกอุปกรณ์" : "เปิดบัญชีให้เข้าสู่ระบบได้อีกครั้ง";
    if (!window.confirm(`${action}\n${account.email}`)) return;

    setMessage("");
    setPending(true);
    try {
      const next = await request<{ active: boolean }>(
        `/api/admin/accounts/${account.id}/status`,
        json("PATCH", { active: !account.active }),
      );
      setPage((current) => current && ({
        ...current, items: current.items.map((item) => item.id === account.id ? { ...item, active: next.active } : item),
      }));
      setIsError(false);
      setMessage(next.active ? "เปิดบัญชีแล้ว" : "ปิดบัญชีและยุติ session ทั้งหมดแล้ว");
    } catch (error) {
      handleReadError(error, () => {
        setIsError(true);
        setMessage("เปลี่ยนสถานะไม่สำเร็จ กรุณาโหลดหน้าใหม่เพื่อตรวจสถานะล่าสุด");
      });
    } finally {
      setPending(false);
    }
  }

  if (!page) return failure ? <LoadError /> : <p role="status">กำลังโหลดบัญชี…</p>;

  return (
    <div className="admin-stack">
      <section className="card" aria-busy={pending}>
        <h2>บัญชีสมาชิกและพนักงาน</h2>
        {page.items.length === 0 && <p className="empty-state">ยังไม่มีบัญชีสมาชิกหรือพนักงาน</p>}
        {message && <p role={isError ? "alert" : "status"} className={isError ? "notice error" : "notice success"}>{message}</p>}
        {page.items.length > 0 && (
          <div className="table-scroll" role="region" tabIndex={0} aria-label="ตารางบัญชีสมาชิกและพนักงาน">
            <table className="data-table">
              <thead><tr><th scope="col">อีเมลและบทบาท</th><th scope="col">สถานะ</th><th scope="col">จัดการ</th></tr></thead>
              <tbody>{page.items.map((account) => (
                <tr key={account.id}>
                  <th scope="row"><strong>{account.email}</strong><small>{account.role === "staff" ? "พนักงาน" : "สมาชิก"}</small></th>
                  <td><span className={account.active ? "status-pill active" : "status-pill"}>{account.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</span></td>
                  <td><button type="button" className="button secondary" disabled={pending} onClick={() => void change(account)}
                    aria-label={`${account.active ? "ปิดบัญชี" : "เปิดบัญชี"} ${account.email}`}>
                    {account.active ? "ปิดบัญชี" : "เปิดบัญชี"}
                  </button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {page.nextCursor && (
          <button type="button" className="button secondary" disabled={pending}
            onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>
            แสดงบัญชีเพิ่มเติม
          </button>
        )}
      </section>
    </div>
  );
}
