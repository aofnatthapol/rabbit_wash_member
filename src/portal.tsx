import { useEffect, useState } from "react";
import { Clock3, LayoutGrid, LogOut, Settings2, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { accountPath, type Session } from "./account/account-form";
import { ApiError, json, request } from "./api";
import { BackOffice } from "./loyalty/back-office";
import { MemberAccount, PasswordChange } from "./loyalty/member";

export function Portal({ memberArea }: { memberArea: boolean }) {
  const loginPath = memberArea ? "/customer" : "/login";
  const [session, setSession] = useState<Session>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [area, setArea] = useState<"members" | "settings" | "account">("members");

  useEffect(() => {
    const controller = new AbortController();
    void request<Session>("/api/auth/session", { signal: controller.signal }).then((data) => {
      const target = accountPath(data.user.role);
      if (target !== (memberArea ? "/member" : "/back-office")) location.replace(target);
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

  if (memberArea) return <div className="app-shell member-shell">
    <header className="member-topbar"><div>{brand}{signOut}</div></header>
    <main className="member-content">
      {logoutNotice}
      <div className="member-title">
        <h1>บัญชีสมาชิก</h1>
        <nav className="member-navigation" aria-label="เมนูสมาชิก">
          <a href="#member-rewards"><LayoutGrid size={16} aria-hidden="true" />แต้มและรางวัล</a>
          <a href="#member-history"><Clock3 size={16} aria-hidden="true" />ประวัติ</a>
          <a href="#member-profile"><UserRound size={16} aria-hidden="true" />บัญชี</a>
        </nav>
      </div>
      <MemberAccount />
    </main>
  </div>;

  const admin = session.user.role === "admin";
  return <div className="app-shell staff-shell">
    <aside className="staff-sidebar">
      {brand}
      <nav aria-label="เมนูหลังบ้าน">
        <button type="button" aria-pressed={area === "members"} onClick={() => setArea("members")}>
          <UsersRound size={19} aria-hidden="true" />สมาชิกและแต้ม
        </button>
        {admin && <button type="button" aria-pressed={area === "settings"} onClick={() => setArea("settings")}>
          <Settings2 size={19} aria-hidden="true" />ตั้งค่าร้าน
        </button>}
        <button type="button" aria-pressed={area === "account"} onClick={() => setArea("account")}>
          <UserRound size={19} aria-hidden="true" />บัญชีของฉัน
        </button>
      </nav>
    </aside>
    <main className="staff-content">
      <header className="staff-title">
        <div>
          <p className="staff-role"><ShieldCheck size={15} aria-hidden="true" />{admin ? "ผู้ดูแลระบบ" : "พนักงาน"}</p>
          <h1>{area === "members" ? "สมาชิกและแต้ม" : area === "settings" ? "ตั้งค่าร้าน" : "บัญชีของฉัน"}</h1>
        </div>
        {signOut}
      </header>
      {logoutNotice}
      <div hidden={area === "account"}>
        <BackOffice admin={admin} area={area === "settings" ? "settings" : "members"} accounts={<AdminAccounts />} />
      </div>
      {area === "account" && <div className="staff-account"><PasswordChange shop /></div>}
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
