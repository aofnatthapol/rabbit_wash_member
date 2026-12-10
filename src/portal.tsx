import { useEffect, useState } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { accountPath, type Session } from "./account/account-form";
import { ApiError, json, request } from "./api";
import { BackOffice } from "./loyalty/back-office";
import { MemberArea } from "./loyalty/member";
import { dashboardPages, memberPages, type PortalRoute } from "./portal-routes";

export function Portal({ route }: { route: PortalRoute }) {
  const memberArea = route.area === "member";
  const loginPath = memberArea ? "/customer" : "/login";
  const [session, setSession] = useState<Session>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request<Session>("/api/auth/session", { signal: controller.signal }).then((data) => {
      const target = accountPath(data.user.role);
      if (target !== (memberArea ? "/member" : "/dashboard")) location.replace(target);
      else setSession(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) location.replace(loginPath);
      else setLoadFailed(true);
    });
    return () => controller.abort();
  }, [loginPath, memberArea]);

  async function logout() {
    setLogoutFailed(false);
    setSigningOut(true);
    try {
      await request("/api/auth/logout", json("POST", {}));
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
    <span className="app-brand-mark"><img src="/rabbit-wash.png" alt="" width="48" height="48" /></span>
    <span><strong>Rabbit Wash Member</strong><small>{memberArea ? "สมาชิก" : "ระบบจัดการร้าน"}</small></span>
  </a>;
  const signOut = <button type="button" className="button secondary app-signout" onClick={() => void logout()} disabled={signingOut}>
    <LogOut size={17} aria-hidden="true" /><span>{signingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</span>
  </button>;
  const logoutNotice = logoutFailed && <p role="alert" className="notice error">ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง</p>;
  const navigation = <nav className="portal-navigation" aria-label={memberArea ? "เมนูสมาชิก" : "เมนูร้านค้า"}>
    {(memberArea ? memberPages : dashboardPages).map(({ path, label, icon: Icon }) =>
      <a key={path} href={path} aria-current={path === route.path ? "page" : undefined}>
        <Icon size={19} aria-hidden="true" /><span>{label}</span>
      </a>)}
  </nav>;

  if (route.area === "member") return <div className="app-shell member-shell">
    <header className="member-topbar"><div>{brand}{signOut}</div></header>
    <main className="member-content">
      {logoutNotice}
      <div className="member-title">
        <h1>{route.title}</h1>
        {navigation}
      </div>
      <MemberArea page={route.page} />
    </main>
  </div>;

  const admin = session.user.role === "admin";
  return <div className="app-shell staff-shell">
    <aside className="staff-sidebar">
      {brand}
      {navigation}
    </aside>
    <main className="staff-content">
      <header className="staff-title">
        <div>
          <p className="staff-role"><ShieldCheck size={15} aria-hidden="true" />{admin ? "ผู้ดูแลระบบ" : "พนักงาน"}</p>
          <h1>{route.title}</h1>
        </div>
        {signOut}
      </header>
      {logoutNotice}
      <BackOffice admin={admin} area={route.page} accounts={<AdminAccounts />} />
    </main>
  </div>;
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
  if (error instanceof ApiError && error.status === 401) location.replace("/login");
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
