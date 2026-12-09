import { useEffect, useState } from "react";
import { accountPath, type Session } from "./account-form";
import { ApiError, json, request } from "./api";
import { BackOffice } from "./back-office";
import { MemberAccount, PasswordChange } from "./member";

export function Portal({ memberArea }: { memberArea: boolean }) {
  const [session, setSession] = useState<Session>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request<Session>("/api/auth/session", { signal: controller.signal }).then((data) => {
      const target = accountPath(data.user.role);
      if (target !== location.pathname) location.replace(target);
      else setSession(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) location.replace("/login");
      else setLoadFailed(true);
    });
    return () => controller.abort();
  }, []);

  async function logout() {
    setLogoutFailed(false);
    setSigningOut(true);
    try {
      await request("/api/auth/logout", json("POST", {}));
      location.replace("/login");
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

  return (
    <>
      <header className="portal-header">
        <a className="brand" href={accountPath(session.user.role)} aria-label="Rabbit Wash Member">
          <img src="/rabbit-wash.png" alt="" width="64" height="64" />
          <span>Rabbit Wash Member</span>
        </a>
        <button type="button" className="button secondary" onClick={() => void logout()} disabled={signingOut}>
          {signingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
        </button>
      </header>
      <main className="portal-content">
        {logoutFailed && <p role="alert" className="notice error">ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
        <h1>{memberArea ? "บัญชีสมาชิก" : "หลังบ้าน Rabbit Wash"}</h1>
        {memberArea ? <MemberAccount /> : <div className="admin-stack">
          <BackOffice admin={session.user.role === "admin"} accounts={<AdminAccounts />} />
          <details className="card"><summary>รหัสผ่านบัญชีของฉัน</summary><PasswordChange /></details>
        </div>}
      </main>
    </>
  );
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
        {page.items.length === 0 && <p>ยังไม่มีบัญชีสมาชิกหรือพนักงาน</p>}
        {message && <p role={isError ? "alert" : "status"} className={isError ? "notice error" : "notice"}>{message}</p>}
        {page.items.length > 0 && (
          <ul className="account-list">
            {page.items.map((account) => (
              <li key={account.id}>
                <span>
                  <strong>{account.email}</strong>
                  <small>{account.role === "staff" ? "พนักงาน" : "สมาชิก"} · {account.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</small>
                </span>
                <button type="button" className="button secondary" disabled={pending} onClick={() => void change(account)}
                  aria-label={`${account.active ? "ปิดบัญชี" : "เปิดบัญชี"} ${account.email}`}>
                  {account.active ? "ปิดบัญชี" : "เปิดบัญชี"}
                </button>
              </li>
            ))}
          </ul>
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
