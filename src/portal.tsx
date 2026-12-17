import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BadgePlus, CalendarDays, ChevronRight, Gift, LogOut, Menu, Settings2, ShieldCheck, Store, type LucideIcon } from "lucide-react";
import { accountArea, type AuthArea, type StaffPermission, type StaffPermissions } from "../shared/account";
import { accountPath, type Session } from "./account/account-form";
import { InstallApp } from "./account/install-app";
import { ApiError, json, request } from "./api";
import { BackOffice } from "./loyalty/back-office";
import { AwardMethodDialog } from "./loyalty/award-method-dialog";
import { MemberArea, MemberCardDialog, useMember, useMemberQr } from "./loyalty/member";
import { claimFormPath, claimReviewPath, dashboardSettings, memberNav, memberSettings, shopLoginPath, shopNav, type PortalRoute } from "./portal-routes";
import { PageHeader } from "./ui/page-header";
import { jobsPath } from "./appointments";
import { ClaimMachines, ReviewClaims } from "./point-claims";

export function Portal({ route }: { route: PortalRoute }) {
  const memberArea = route.area === "member";
  const area: AuthArea = memberArea ? "customer" : "shop";
  const loginPath = memberArea ? "/customer" : shopLoginPath();
  const [session, setSession] = useState<Session>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const awardMethods = useRef<HTMLDialogElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const shopActions = useRef<HTMLDialogElement>(null);
  const memberCard = useRef<HTMLDialogElement>(null);
  const memberActions = useRef<HTMLDialogElement>(null);
  const openCard = () => memberCard.current?.showModal();
  const openAwardMethods = useCallback(() => {
    if (awardMethods.current && !awardMethods.current.open) awardMethods.current.showModal();
  }, []);
  const { member, failed: memberFailed } = useMember(session?.user.role === "member");
  const memberQr = useMemberQr(member?.memberCode);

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

  const { name, role, permissions } = session.user;
  const admin = role === "admin";
  const canOpen = (page: string) => {
    if (page === "members" || page === "point-claims") return permissions.earnPoints;
    if (page === "rewards") return permissions.redeemRewards;
    return true;
  };
  const brand = <a className="app-brand" href={accountPath(role)}>
    <span className="app-brand-mark"><img src="/rabbit-wash.png" alt="" width="48" height="48" /></span>
    <span><strong>{memberArea ? "Rabbit Wash Member" : "Rabbit Wash Shop"}</strong><small>{memberArea ? "สมาชิก" : "ระบบจัดการร้าน"}</small></span>
  </a>;
  const signOut = <button type="button" className="settings-option settings-signout" onClick={() => void logout()} disabled={signingOut}>
    <LogOut size={19} aria-hidden="true" /><span>{signingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</span>
  </button>;
  const logoutNotice = logoutFailed && <p role="alert" className="notice error">ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง</p>;
  const settingsPath = memberArea ? "/member/settings" : "/dashboard/settings";
  const settingsDetail = route.path.startsWith(settingsPath + "/");
  const settingsBack = settingsDetail ? { href: settingsPath, label: "กลับไปตั้งค่า" } : undefined;
  const skipNavigation = <a className="skip-navigation" href="#portal-main">ข้ามไปเนื้อหา</a>;
  const menuButton = <button className="app-menu-toggle" type="button" onClick={() => drawer.current?.showModal()}
    aria-label="เปิดเมนู" aria-haspopup="dialog" aria-controls="app-drawer"><Menu size={22} aria-hidden="true" /></button>;
  const drawerPanel = <dialog id="app-drawer" ref={drawer} className="app-dialog app-drawer" aria-labelledby="app-drawer-title">
    <div className="app-dialog-header"><div><h2 id="app-drawer-title">เมนู</h2><p>{name}</p></div>
      <form method="dialog"><button className="button secondary" type="submit">ปิด</button></form>
    </div>
    <nav aria-label="เมนูเพิ่มเติม">
      <ul className="settings-menu">
        {memberArea ? <>
          <li><SettingsOption item={{ path: "/member/account#shop-contact", title: "ติดต่อร้าน", icon: Store }} /></li>
          {memberSettings.map((item) => <li key={item.path}><SettingsOption item={item} /></li>)}
        </> : <>
          <li><SettingsOption item={{ path: settingsPath, title: "ตั้งค่าร้าน", icon: Settings2 }} /></li>
          {permissions.earnPoints && <li><SettingsOption item={{ path: claimReviewPath, title: "ตรวจคำขอแต้ม", icon: BadgePlus }} /></li>}
          {dashboardSettings.filter((item) => admin || !("adminOnly" in item))
            .map((item) => <li key={item.path}><SettingsOption item={item} /></li>)}
        </>}
        <li>{signOut}</li>
      </ul>
      {logoutNotice}
    </nav>
  </dialog>;
  const navigation = <nav className="portal-navigation" aria-label={memberArea ? "เมนูสมาชิก" : "เมนูร้านค้า"}>
    {(memberArea ? memberNav : shopNav).map(({ page, label, icon: Icon, ...item }) =>
      !("path" in item) ? <button key={page} type="button" className="app-center-action" aria-haspopup="dialog"
        onClick={() => (memberArea ? memberActions : shopActions).current?.showModal()}>
        <Icon size={22} aria-hidden="true" /><span>{label}</span>
      </button> : <a key={page} href={item.path} aria-current={item.path === route.path ? "page" : undefined}>
        <Icon size={19} aria-hidden="true" /><span>{label}</span>
      </a>)}
  </nav>;

  if (route.area === "member") return <div className="app-shell member-shell">
    {skipNavigation}
    <header className="member-topbar"><div>{brand}{navigation}{menuButton}</div></header>
    <main className="member-content" id="portal-main" tabIndex={-1}>
      {logoutNotice}
      <PageHeader id="member-page-title" title={route.title} back={settingsBack} />
      {route.page === "settings" ? <SettingsMenu signOut={signOut} /> :
        <MemberArea page={route.page} member={member} failed={memberFailed} openCard={openCard} qr={memberQr} />}
    </main>
    {drawerPanel}
    <dialog ref={memberActions} className="app-dialog" aria-labelledby="member-actions-title">
      <div className="app-dialog-header"><h2 id="member-actions-title">ทำรายการ</h2>
        <form method="dialog"><button className="button secondary" type="submit">ปิด</button></form></div>
      <div className="app-dialog-body admin-stack">
        <a className="app-action-card" href={claimFormPath}><BadgePlus size={21} aria-hidden="true" /><strong>ขอแต้ม</strong><ChevronRight size={18} aria-hidden="true" /></a>
        <button className="app-action-card app-action-unavailable" type="button" disabled>
          <CalendarDays size={21} aria-hidden="true" /><span><strong>นัดหมาย</strong><small>เร็ว ๆ นี้</small></span>
        </button>
      </div>
    </dialog>
    <MemberCardDialog dialog={memberCard} member={member} failed={memberFailed} qr={memberQr} />
  </div>;

  const forbidden = (!admin && "adminOnly" in route) || !canOpen(route.page);
  const customHeading = !forbidden && (route.page === "staff-management" || (route.page === "overview" && !admin));
  const creatingJob = route.page === "jobs" && admin && new URLSearchParams(location.search).has("new");
  return <div className="app-shell staff-shell">
    {skipNavigation}
    <header className="staff-topbar">
      {brand}
      <p className="staff-role"><ShieldCheck size={15} aria-hidden="true" />{admin ? "เจ้าของร้าน" : "พนักงาน"}</p>
      {menuButton}
    </header>
    <aside className="staff-sidebar">{navigation}</aside>
    <main className="staff-content" id="portal-main" tabIndex={-1}>
      {!customHeading && <PageHeader title={creatingJob ? "สร้างนัดหมาย" : route.title}
        back={creatingJob ? { href: jobsPath, label: "กลับไปคิวงาน" } : settingsBack} />}
      {logoutNotice}
      {forbidden ? <section className="card">
        <p role="alert">บัญชีนี้ไม่มีสิทธิ์เข้าหน้านี้</p><a href="/dashboard">กลับหน้าหลัก</a>
      </section> : route.page === "settings" ? <><SettingsMenu shop admin={admin} signOut={signOut} /><InstallApp /></> :
        route.page === "point-claims" ? <ReviewClaims /> : route.page === "claim-machines" ? <ClaimMachines /> :
        <BackOffice admin={admin} name={name} permissions={permissions} area={route.page}
          accounts={<AdminAccounts staffOnly={route.page === "staff-management"} />} openAwardMethods={openAwardMethods} />}
    </main>
    {drawerPanel}
    <dialog ref={shopActions} className="app-dialog" aria-labelledby="shop-actions-title">
      <div className="app-dialog-header"><h2 id="shop-actions-title">ทำรายการ</h2>
        <form method="dialog"><button className="button secondary" type="submit">ปิด</button></form></div>
      <div className="app-dialog-body admin-stack">
        {permissions.earnPoints && <button type="button" className="app-action-card" onClick={() => {
          shopActions.current?.close();
          openAwardMethods();
        }}><BadgePlus size={21} aria-hidden="true" /><strong>ให้แต้ม</strong><ChevronRight size={18} aria-hidden="true" /></button>}
        {permissions.earnPoints && <a className="app-action-card" href={claimReviewPath}>
          <BadgePlus size={21} aria-hidden="true" /><strong>ตรวจคำขอแต้ม</strong><ChevronRight size={18} aria-hidden="true" /></a>}
        {permissions.redeemRewards && <a href="/dashboard/rewards" className="app-action-card"><Gift size={21} aria-hidden="true" />
          <strong>แลกรางวัล</strong><ChevronRight size={18} aria-hidden="true" /></a>}
        {admin ? <a href={jobsPath + "?new=1"} className="app-action-card"><CalendarDays size={21} aria-hidden="true" />
          <strong>สร้างนัดหมาย</strong><ChevronRight size={18} aria-hidden="true" /></a> : <>
          {!permissions.earnPoints && !permissions.redeemRewards && <p>บัญชีนี้ยังไม่ได้รับสิทธิ์ให้แต้มและแลกรางวัล</p>}
          <a href={jobsPath} className="app-action-card"><CalendarDays size={21} aria-hidden="true" />
            <strong>เปิดงานของฉัน</strong><ChevronRight size={18} aria-hidden="true" /></a>
        </>}
      </div>
    </dialog>
    {permissions.earnPoints && <AwardMethodDialog dialog={awardMethods} />}
  </div>;
}

function SettingsMenu({ shop = false, admin = false, signOut }: { shop?: boolean; admin?: boolean; signOut: ReactNode }) {
  const options = shop ? dashboardSettings.filter((item) => admin || !("adminOnly" in item)) : memberSettings;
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

type ManagedAccount = { id: string; name: string; email: string; role: "member" | "staff"; active: boolean; permissions: StaffPermissions };
type AccountPage = { items: ManagedAccount[]; nextCursor: string | null };
const roleFilters = { all: "ทั้งหมด", member: "สมาชิก", staff: "พนักงาน" } as const;
const permissionOptions = [
  { key: "earnPoints", label: "ให้แต้ม" },
  { key: "redeemRewards", label: "แลกรางวัล" },
] as const;

function AdminAccounts({ staffOnly }: { staffOnly: boolean }) {
  const [page, setPage] = useState<AccountPage>();
  const [failure, setFailure] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [permissionNote, setPermissionNote] = useState<{ id: string; text: string; error?: boolean }>();
  const [filter, setRole] = useState<keyof typeof roleFilters>("all");
  const role = staffOnly ? "staff" : filter;

  useEffect(() => {
    const controller = new AbortController();
    const query = role === "all" ? "" : "?role=" + role;
    void request<AccountPage>("/api/admin/accounts" + query, { signal: controller.signal }).then((value) => {
      if (!controller.signal.aborted) setPage(value);
    })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) handleReadError(error, () => setFailure(true));
      });
    return () => controller.abort();
  }, [role]);

  async function more(cursor: string) {
    setMessage("");
    setPending(true);
    try {
      const query = new URLSearchParams({ cursor });
      if (role !== "all") query.set("role", role);
      const next = await request<AccountPage>("/api/admin/accounts?" + query);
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

  async function changePermission(account: ManagedAccount, permission: StaffPermission, enabled: boolean) {
    if (pending) return;
    setMessage("");
    setPermissionNote({ id: account.id, text: "กำลังบันทึก…" });
    setPending(true);
    try {
      const saved = await request<{ permission: StaffPermission; enabled: boolean }>(
        `/api/admin/staff/${account.id}/permissions`, json("PATCH", { permission, enabled }),
      );
      setPage((current) => current && ({ ...current, items: current.items.map((item) => item.id === account.id
        ? { ...item, permissions: { ...item.permissions, [saved.permission]: saved.enabled } } : item) }));
      const label = permissionOptions.find((option) => option.key === permission)?.label;
      setPermissionNote({ id: account.id, text: `${saved.enabled ? "เปิดสิทธิ์" : "ปิดสิทธิ์"}${label}แล้ว` });
    } catch (error) {
      handleReadError(error, () => {
        setPermissionNote({ id: account.id, text: "บันทึกไม่สำเร็จ กรุณาโหลดหน้าใหม่เพื่อตรวจสิทธิ์ล่าสุด", error: true });
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="admin-stack">
      <section className={staffOnly ? "staff-roster" : "card"}>
        <h2>{staffOnly ? "รายชื่อพนักงาน" : "บัญชีสมาชิกและพนักงาน"}</h2>
        {!staffOnly && <div className="actions shop-account-filters" role="group" aria-label="ประเภทบัญชี">
          {(Object.keys(roleFilters) as (keyof typeof roleFilters)[]).map((option) =>
            <button key={option} className="button secondary" type="button" aria-pressed={role === option} disabled={pending}
              onClick={() => {
                if (option === role) return;
                setRole(option);
                setPage(undefined);
                setFailure(false);
                setMessage("");
              }}>{roleFilters[option]}</button>)}
        </div>}
        {!page && (failure ? <LoadError /> : <p role="status">กำลังโหลดบัญชี…</p>)}
        {page?.items.length === 0 && (staffOnly ? <div className="staff-roster-empty">
          <p><strong>ยังไม่มีพนักงาน</strong><br />กดเพิ่มพนักงานเพื่อสร้างบัญชีแรก</p>
        </div> : <p className="empty-state">ยังไม่มีบัญชีในมุมมองนี้</p>)}
        {message && <p role={isError ? "alert" : "status"} className={isError ? "notice error" : "notice success"}>{message}</p>}
        {staffOnly && !!page?.items.length && <ul className="staff-permission-list">
          {page.items.map((account) => <li key={account.id}>
            <div className="staff-permission-account">
              <span className="staff-avatar" aria-hidden="true">{Array.from(account.name.trim())[0]?.toLocaleUpperCase()}</span>
              <div className="staff-permission-identity"><h3>{account.name}</h3><p>{account.email}</p>
                <span className={account.active ? "staff-account-status is-active" : "staff-account-status"}>{account.active ? "ใช้งานอยู่" : "ปิดบัญชีแล้ว"}</span>
              </div>
            </div>
            <fieldset disabled={pending} className="staff-permission-controls">
              <legend className="sr-only">สิทธิ์ของ {account.name}</legend>
              {permissionOptions.map(({ key: permission, label }) => <label className="staff-permission-control" key={permission}>
                <span className="staff-permission-caption">{label}</span>
                <input type="checkbox" role="switch" checked={account.permissions[permission]}
                  onChange={(event) => void changePermission(account, permission, event.currentTarget.checked)} />
                <span className="staff-switch-track" aria-hidden="true" />
              </label>)}
            </fieldset>
            <div className="staff-permission-footer">
              <p className={permissionNote?.id === account.id && permissionNote.error ? "has-error" : undefined} aria-live="polite">
                {permissionNote?.id === account.id && permissionNote.text}
              </p>
              <button type="button" className="staff-account-action" disabled={pending} onClick={() => void change(account)}
                aria-label={`${account.active ? "ปิดบัญชี" : "เปิดบัญชี"} ${account.email}`}>
                {account.active ? "ปิดบัญชี" : "เปิดบัญชี"}
              </button>
            </div>
          </li>)}
        </ul>}
        {!staffOnly && !!page?.items.length && (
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
        {page?.nextCursor && (
          <button type="button" className="button secondary" disabled={pending}
            onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>
            แสดงบัญชีเพิ่มเติม
          </button>
        )}
      </section>
    </div>
  );
}
