import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { passwordChangeSchema } from "../shared/account";
import { REWARD_COST, REWARD_NAME, type PointEntry } from "../shared/points";
import { ApiError, json, request } from "./api";

type Member = { email: string; phone: string; emailVerified: boolean; memberCode: string; points: number };
type Entry = Pick<PointEntry, "id" | "kind" | "service" | "rewardName" | "delta" | "balanceAfter" | "createdAt">;
type Page = { items: Entry[]; nextCursor: number | null };
const labels = { earn: "รับแต้ม", redeem: "แลกรางวัล", adjust: "ปรับแต้ม", reverse: "กลับรายการ" };
const date = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

function loadError(error: unknown, show: () => void) {
  if (error instanceof ApiError && error.status === 401) location.replace("/login");
  else show();
}

export function MemberAccount() {
  const [member, setMember] = useState<Member>();
  const [contact, setContact] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<Member>("/api/member/me", { signal: controller.signal }).then(setMember)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) loadError(error, () => setFailed(true));
      });
    void request<{ contact: string }>("/api/shop", { signal: controller.signal })
      .then((shop) => setContact(shop.contact)).catch(() => {});
    return () => controller.abort();
  }, []);

  if (!member) {
    return failed ? <div>
      <p role="alert" className="notice error">โหลดบัญชีไม่สำเร็จ</p>
      <button className="button secondary" type="button" onClick={() => location.reload()}>ลองอีกครั้ง</button>
    </div> : <p role="status">กำลังโหลดบัญชีสมาชิก…</p>;
  }

  const redeemable = Math.floor(member.points / REWARD_COST);
  const progress = member.points % REWARD_COST;
  return <div className="admin-stack">
    <div className="portal-grid">
      <section className="card member-card">
        <h2>แต้มสะสม</h2>
        <p className="reward-total"><strong>{member.points.toLocaleString("th-TH")}</strong> แต้ม</p>
        <p>แลกได้ <strong>{redeemable.toLocaleString("th-TH")} ครั้ง</strong>{redeemable > 0 && <> · เหลือ {progress} แต้มหลังแลกครบ</>}</p>
        <label htmlFor="reward-progress">ความคืบหน้าสู่รางวัลถัดไป {progress}/{REWARD_COST} แต้ม</label>
        <progress id="reward-progress" max={REWARD_COST} value={progress}>{progress}/{REWARD_COST}</progress>
        <p>สะสมอีก {REWARD_COST - progress} แต้มเพื่อรับสิทธิ์เพิ่มอีกหนึ่งครั้ง</p>
      </section>
      <section className="card">
        <h2>{REWARD_NAME}</h2>
        <p>ใช้ {REWARD_COST} แต้มต่อครั้งและใช้บริการทันทีที่ร้าน ซักหรืออบที่ชำระเงินได้ครั้งละ 1 แต้ม การซักฟรีจากรางวัลไม่ได้แต้มเพิ่ม</p>
        <p className="notice">แต้มไม่มีวันหมดอายุและโอนให้บัญชีอื่นไม่ได้</p>
        <h3>รหัสสมาชิก</h3>
        <strong className="member-code">{member.memberCode}</strong>
        <p>แจ้งรหัสนี้กับพนักงานเมื่อต้องการสะสมหรือแลกแต้ม</p>
      </section>
    </div>
    <MemberHistory />
    <div className="portal-grid">
      <section className="card">
        <h2>ข้อมูลบัญชี</h2>
        <dl>
          <dt>อีเมล</dt><dd>{member.email}</dd>
          <dt>สถานะอีเมล</dt><dd>{member.emailVerified ? "ยืนยันแล้ว" : "ยังไม่ได้ยืนยัน"}</dd>
          <dt>เบอร์โทร</dt><dd>{member.phone}</dd>
          <dt>ติดต่อร้าน</dt><dd className="shop-contact">{contact || "ติดต่อพนักงานที่ร้าน Rabbit Wash"}</dd>
        </dl>
      </section>
      <PasswordChange />
    </div>
  </div>;
}

function MemberHistory() {
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void request<Page>("/api/member/history", { signal: controller.signal }).then(setPage)
      .catch((reason: unknown) => { if (!controller.signal.aborted) loadError(reason, () => setError(true)); });
    return () => controller.abort();
  }, [attempt]);

  async function more(cursor: number) {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      const next = await request<Page>("/api/member/history?cursor=" + cursor);
      setPage((current) => ({ ...next, items: [...(current?.items ?? []), ...next.items] }));
    } catch (reason) { loadError(reason, () => setError(true)); }
    finally { setPending(false); }
  }
  return <section className="card" aria-busy={pending}>
    <h2>ประวัติแต้ม</h2>
    {error && <p className="notice error" role="alert">โหลดประวัติแต้มไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
    {!page && (error
      ? <button type="button" className="button secondary" onClick={() => { setError(false); setAttempt((value) => value + 1); }}>ลองอีกครั้ง</button>
      : <p role="status">กำลังโหลดประวัติแต้ม…</p>)}
    {page?.items.length === 0 && <p>ยังไม่มีรายการแต้ม</p>}
    {!!page?.items.length && <ul className="account-list point-history">{page.items.map((entry) => <li key={entry.id}>
      <div><strong>{labels[entry.kind]}{entry.rewardName ? " · " + entry.rewardName : entry.service ? " · " + (entry.service === "wash" ? "ซัก" : "อบ") : ""}</strong>
        <small>{date.format(new Date(entry.createdAt))} · ยอดหลังรายการ {entry.balanceAfter.toLocaleString("th-TH")} แต้ม</small></div>
      <strong>{entry.delta > 0 ? "+" : ""}{entry.delta.toLocaleString("th-TH")}</strong>
    </li>)}</ul>}
    {page?.nextCursor && <button type="button" className="button secondary" disabled={pending}
      onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>{pending ? "กำลังโหลด…" : "แสดงประวัติเพิ่มเติม"}</button>}
  </section>;
}

export function PasswordChange() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const form = event.currentTarget;
    const result = passwordChangeSchema.safeParse(Object.fromEntries(new FormData(form)));
    if (!result.success) {
      const issue = z.flattenError(result.error).fieldErrors;
      const invalid = Object.keys(issue)[0];
      const field = invalid && form.elements.namedItem(invalid);
      if (field instanceof HTMLElement) field.focus();
      setError(Object.values(issue).flat()[0] ?? "กรุณาตรวจรหัสผ่าน");
      return;
    }
    setPending(true);
    try {
      await request("/api/auth/password", json("POST", result.data));
      location.replace("/login?passwordChanged=1");
    } catch (reason) {
      loadError(reason, () => setError(reason instanceof ApiError && reason.code === "invalid_current_password"
        ? "รหัสผ่านปัจจุบันไม่ถูกต้อง"
        : reason instanceof ApiError && reason.status === 429 ? "กรุณารอสักครู่แล้วลองอีกครั้ง" : "เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองอีกครั้ง"));
    } finally { setPending(false); }
  }
  return <section className="card">
    <h2>เปลี่ยนรหัสผ่าน</h2>
    <p>หลังบันทึก ระบบจะให้ออกจากระบบทุกอุปกรณ์</p>
    {error && <p className="notice error" role="alert">{error}</p>}
    <form onSubmit={change} aria-busy={pending}><fieldset disabled={pending}>
      <div className="field"><label htmlFor="current-password">รหัสผ่านปัจจุบัน</label>
        <input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} /></div>
      <div className="field"><label htmlFor="new-password">รหัสผ่านใหม่</label>
        <input id="new-password" name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} aria-describedby="new-password-help" />
        <small id="new-password-help">อย่างน้อย 12 ตัวอักษร</small></div>
      <div className="field"><label htmlFor="confirm-new-password">ยืนยันรหัสผ่านใหม่</label>
        <input id="confirm-new-password" name="confirmPassword" type="password" autoComplete="new-password" required maxLength={128} /></div>
      <button className="button" type="submit">{pending ? "กำลังบันทึก…" : "บันทึกรหัสผ่านใหม่"}</button>
    </fieldset></form>
  </section>;
}
