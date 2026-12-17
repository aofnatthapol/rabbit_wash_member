import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { ArrowRight, ChevronDown, CircleHelp, Clock3, Gift, LockKeyhole, Plus, Store, UserRound } from "lucide-react";
import { z } from "zod";
import { passwordChangeSchema } from "../../shared/account";
import type { PointEntry, Reward } from "../../shared/points";
import { ApiError, json, request } from "../api";
import { useAccountEmailStatus } from "../account/account-email";
import { claimHistoryPath, shopLoginPath, type MemberPage } from "../portal-routes";
import { ClaimForm, ClaimHistory } from "../point-claims";

type Member = { email: string; phone: string; emailVerified: boolean; memberCode: string; points: number };
type MemberQr = { image: string; failed: boolean };
type Entry = Pick<PointEntry, "id" | "kind" | "service" | "rewardName" | "delta" | "balanceAfter" | "createdAt">;
type Page = { items: Entry[]; nextCursor: number | null };
const labels = { earn: "รับแต้ม", redeem: "แลกรางวัล", adjust: "ปรับแต้ม", reverse: "กลับรายการ" };
const date = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const number = new Intl.NumberFormat("th-TH");

function loadError(error: unknown, show: () => void, loginPath = "/customer") {
  if (error instanceof ApiError && error.status === 401) location.replace(loginPath);
  else show();
}

export function useMember(enabled: boolean) {
  const [member, setMember] = useState<Member>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void request<Member>("/api/member/me", { signal: controller.signal }).then(setMember)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) loadError(error, () => setFailed(true));
      });
    return () => controller.abort();
  }, [enabled]);
  return { member, failed };
}

export function MemberArea({ page, member, failed, openCard, qr }: {
  page: Exclude<MemberPage, "settings">; member?: Member; failed: boolean; openCard: () => void; qr: MemberQr;
}) {
  if (page === "history") {
    const query = new URLSearchParams(location.search);
    const claims = query.get("view") === "claims";
    return <div className="admin-stack">
      <nav className="actions" aria-label="ประเภทประวัติ">
        <a className="button secondary" aria-current={!claims ? "page" : undefined} href="/member/history">แต้มสะสม</a>
        <a className="button secondary" aria-current={claims ? "page" : undefined} href={claimHistoryPath}>คำขอแต้ม</a>
      </nav>
      {claims ? <>{query.has("sent") && <p className="notice success" role="status">ส่งคำขอแล้ว · รอตรวจสอบจากร้าน</p>}<ClaimHistory /></> : <MemberHistory />}
    </div>;
  }
  if (page === "claim") return <ClaimForm />;
  if (page === "password") return <div className="portal-form-page"><PasswordChange /></div>;
  if (!member) {
    return failed ? <div>
      <p role="alert" className="notice error">โหลดบัญชีไม่สำเร็จ</p>
      <button className="button secondary" type="button" onClick={() => location.reload()}>ลองอีกครั้ง</button>
    </div> : <p role="status">กำลังโหลดบัญชีสมาชิก…</p>;
  }
  if (page === "card") return <MembershipCard member={member} qr={qr} openCard={openCard} />;
  if (page === "rewards") return <MemberRewards member={member} />;
  return <MemberProfile member={member} />;
}

function MemberProfile({ member }: { member: Member }) {
  const [contact, setContact] = useState<string>();
  const emailEnabled = useAccountEmailStatus() === "enabled";
  useEffect(() => {
    const controller = new AbortController();
    void request<{ contact: string }>("/api/shop", { signal: controller.signal })
      .then((shop) => setContact(shop.contact)).catch(() => {});
    return () => controller.abort();
  }, []);

  return <div className="member-account-layout">
    <section className="card member-profile" aria-labelledby="member-profile-heading">
      <h2 className="app-section-title" id="member-profile-heading"><UserRound size={20} aria-hidden="true" />ข้อมูลติดต่อของฉัน</h2>
      <dl>
        <div className="member-email-status"><dt>อีเมล</dt><dd><span className="member-email-address">{member.email}</span>
          <span className={member.emailVerified ? "status-pill active" : "status-pill pending"}>{member.emailVerified ? "ยืนยันแล้ว" : "ยังไม่ได้ยืนยัน"}</span>
          {emailEnabled && !member.emailVerified && <a href="/verify-email">ขออีเมลยืนยัน</a>}</dd></div>
        <div><dt>เบอร์โทร</dt><dd>{member.phone}</dd></div>
      </dl>
    </section>
    <section className="card member-shop-contact" id="shop-contact" aria-labelledby="member-contact-heading">
      <h2 className="app-section-title" id="member-contact-heading"><Store size={20} aria-hidden="true" />ติดต่อร้าน</h2>
      <p className="shop-contact">{contact || "ติดต่อพนักงานที่ร้าน Rabbit Wash"}</p>
    </section>
  </div>;
}

export function useMemberQr(code?: string): MemberQr {
  const [result, setResult] = useState<(MemberQr & { code: string })>();
  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    void import("qrcode").then(({ toDataURL }) => toDataURL(code, { width: 336 }))
      .then((image) => { if (!cancelled) setResult({ code, image, failed: false }); })
      .catch(() => { if (!cancelled) setResult({ code, image: "", failed: true }); });
    return () => { cancelled = true; };
  }, [code]);
  return result && result.code === code ? result : { image: "", failed: false };
}

function MembershipCard({ member, qr, openCard }: { member: Member; qr: MemberQr; openCard: () => void }) {
  return <section className="membership-card-wrap" aria-label="บัตรสมาชิก Rabbit Wash Member">
    <div className="membership-card">
      <div className="membership-wordmark"><img src="/rabbit-wash.png" alt="" width="52" height="52" /><strong>Rabbit Wash Member</strong></div>
      {qr.image ? <button className="membership-qr" type="button" aria-haspopup="dialog" aria-label="ขยาย QR Code รหัสสมาชิก" onClick={openCard}>
        <img src={qr.image} width="144" height="144" alt="QR Code รหัสสมาชิก" />
      </button> : <p className="membership-qr-status" role={qr.failed ? "alert" : "status"}>
        {qr.failed ? "แสดง QR ไม่สำเร็จ ใช้รหัสสมาชิกได้" : "กำลังสร้าง QR Code…"}
      </p>}
      <dl className="membership-details">
        <div className="membership-code-panel"><dt>รหัสสมาชิก</dt><dd className="member-code">{member.memberCode}</dd></div>
        <div className="membership-balance"><dt>แต้มสะสม</dt><dd className="membership-points"><strong>{number.format(member.points)}</strong> <span>แต้ม</span></dd></div>
      </dl>
    </div>
    <p className="membership-instructions">แสดงบัตรนี้ให้พนักงานสแกนหรือใช้รหัสสมาชิก</p>
  </section>;
}

export function MemberCardDialog({ member, failed, dialog, qr }: {
  member?: Member; failed: boolean; dialog: RefObject<HTMLDialogElement | null>; qr: MemberQr;
}) {
  const code = member?.memberCode;
  return <dialog ref={dialog} className="app-dialog member-scan-dialog" aria-labelledby="member-scan-heading">
    <div className="app-dialog-header"><h2 id="member-scan-heading">บัตรสมาชิก</h2>
      <form method="dialog"><button className="button secondary" type="submit">ปิด</button></form>
    </div>
    <div className="app-dialog-body">
      {failed ? <p role="alert">โหลดบัตรสมาชิกไม่สำเร็จ กรุณาโหลดหน้าใหม่</p> :
        qr.image ? <img src={qr.image} width="280" height="280" alt="QR Code รหัสสมาชิกสำหรับพนักงาน" /> :
          <p role={qr.failed ? "alert" : "status"}>{qr.failed ? "แสดง QR ไม่สำเร็จ ใช้รหัสสมาชิกได้" : "กำลังเตรียมบัตรสมาชิก…"}</p>}
      {code && <div><strong className="member-code">{code}</strong><p>แสดงบัตรนี้ให้พนักงาน</p></div>}
    </div>
  </dialog>;
}

function MemberRewards({ member }: { member: Member }) {
  const [rewards, setRewards] = useState<Reward[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void request<{ items: Reward[] }>("/api/rewards", { signal: controller.signal })
      .then(({ items }) => setRewards(items))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) loadError(error, () => setFailed(true));
      });
    return () => controller.abort();
  }, [attempt]);

  return <div className="member-rewards">
    <section className="reward-balance" aria-labelledby="reward-balance-heading">
      <h2 id="reward-balance-heading">แต้มที่ใช้แลกได้</h2>
      <p><strong>{number.format(member.points)}</strong> แต้ม</p>
      {rewards && rewards.length > 1 && <small>ทุกรางวัลใช้แต้มจากยอดเดียวกัน</small>}
    </section>
    <div className="member-reward-catalog">
      {failed ? <div className="card">
        <p className="notice error" role="alert">โหลดรางวัลไม่สำเร็จ</p>
        <button type="button" className="button secondary" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>ลองอีกครั้ง</button>
      </div> : !rewards ? <p className="card" role="status">กำลังโหลดรางวัล…</p> : rewards.length > 0 ? <div className="reward-grid">
        {rewards.map((reward) => <RewardCard key={reward.id} member={member} reward={reward} />)}
      </div> : <p className="card">ตอนนี้ยังไม่มีรางวัลให้แลก</p>}
    </div>
    <details className="card disclosure app-disclosure member-reward-rules">
      <summary><CircleHelp size={19} aria-hidden="true" />กติกาการสะสมและแลกแต้ม<ChevronDown size={17} aria-hidden="true" /></summary>
      <p>ซักหรืออบที่ชำระเงินได้ครั้งละ 1 แต้ม บริการฟรีจากรางวัลไม่ได้แต้มเพิ่ม แต้มไม่มีวันหมดอายุและโอนให้บัญชีอื่นไม่ได้</p>
    </details>
  </div>;
}

function RewardCard({ member, reward }: { member: Member; reward: Reward }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const redeemable = Math.floor(member.points / reward.cost);
  const progress = Math.min(member.points, reward.cost);
  const titleId = "reward-" + reward.id;
  const progressId = titleId + "-progress";
  return <section className="card reward-card" aria-labelledby={titleId}>
    <div className="reward-heading">
      <span className="reward-icon"><Gift size={24} aria-hidden="true" /></span>
      <div><h2 id={titleId}>{reward.name}</h2><p>{reward.description}</p></div>
      <p className="reward-price"><strong>{number.format(reward.cost)}</strong><span>แต้ม</span></p>
    </div>
    <div className="reward-progress">
      <div className="reward-progress-label">
        <label htmlFor={progressId}>{redeemable ? `แลกได้ ${number.format(redeemable)} ครั้ง` : `อีก ${number.format(reward.cost - progress)} แต้มจึงจะแลกได้`}</label>
        <strong>{number.format(progress)} / {number.format(reward.cost)} แต้ม</strong>
      </div>
      <progress id={progressId} max={reward.cost} value={progress} />
    </div>
    <button className="button wide reward-action" type="button" aria-haspopup={redeemable ? "dialog" : undefined} disabled={redeemable === 0}
      onClick={() => dialog.current?.showModal()}>
      {redeemable ? <>แลกที่ร้าน <ArrowRight size={17} aria-hidden="true" /></> :
        <><LockKeyhole size={16} aria-hidden="true" />แต้มยังไม่ถึงเกณฑ์แลก</>}
    </button>
    <dialog ref={dialog} className="card reward-dialog" aria-labelledby={titleId + "-redeem"}>
      <h2 id={titleId + "-redeem"}>แสดงรหัสให้พนักงาน</h2>
      <p>{reward.name} · ใช้ {number.format(reward.cost)} แต้มต่อครั้ง</p>
      <div className="member-code-box"><p>รหัสสมาชิก</p><strong className="member-code">{member.memberCode}</strong></div>
      <p>พนักงานจะยืนยันรายการและหักแต้มที่เคาน์เตอร์</p>
      <form method="dialog" className="mt-4"><button className="button wide" type="submit">ปิด</button></form>
    </dialog>
  </section>;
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
  const items = page?.items;

  return <section id="member-history" className="card member-ledger" aria-labelledby="member-page-title" aria-busy={pending}>
    {error && <p className="notice error" role="alert">โหลดประวัติแต้มไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
    {!page && (error
      ? <button type="button" className="button secondary" onClick={() => { setError(false); setAttempt((value) => value + 1); }}>ลองอีกครั้ง</button>
      : <p role="status">กำลังโหลดประวัติแต้ม…</p>)}
    {page?.items.length === 0 && <div className="app-empty">
      <span className="app-icon"><Clock3 size={23} aria-hidden="true" /></span><strong>ยังไม่มีรายการแต้ม</strong>
      <p>เมื่อใช้บริการที่ร้าน ประวัติรับและใช้แต้มจะแสดงที่นี่</p>
    </div>}
    {!!items?.length && <>
      <div className="member-ledger-columns" aria-hidden="true"><span>รายการ</span><span>วันและเวลา</span><span>ยอดหลังรายการ</span><span>แต้ม</span></div>
      <ul className="point-history member-ledger-list">{items.map((entry) => <li className="member-ledger-entry" key={entry.id}>
        <span className="app-icon history-icon">{entry.kind === "earn" ? <Plus size={18} aria-hidden="true" /> : entry.kind === "redeem" ? <Gift size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}</span>
        <strong className="member-ledger-label">{labels[entry.kind]}{entry.rewardName ? " · " + entry.rewardName : entry.service ? " · " + (entry.service === "wash" ? "ซัก" : "อบ") : ""}</strong>
        <time dateTime={entry.createdAt}>{date.format(new Date(entry.createdAt))}</time>
        <span className="member-ledger-balance"><span className="member-ledger-balance-label">ยอดหลังรายการ </span>{number.format(entry.balanceAfter)} แต้ม</span>
        <strong className={entry.delta > 0 ? "delta positive" : "delta"}>{entry.delta > 0 ? "+" : ""}{number.format(entry.delta)} แต้ม</strong>
      </li>)}</ul>
    </>}
    {page?.nextCursor && <button type="button" className="button secondary member-ledger-more" disabled={pending}
      onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>{pending ? "กำลังโหลด…" : "แสดงประวัติเพิ่มเติม"}</button>}
  </section>;
}

export function PasswordChange({ shop = false }: { shop?: boolean }) {
  const loginPath = shop ? shopLoginPath() : "/customer";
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
      await request("/api/auth/password?area=" + (shop ? "shop" : "customer"), json("POST", result.data));
      location.replace(loginPath + "?passwordChanged=1");
    } catch (reason) {
      loadError(reason, () => setError(reason instanceof ApiError && reason.code === "invalid_current_password"
        ? "รหัสผ่านปัจจุบันไม่ถูกต้อง"
        : reason instanceof ApiError && reason.status === 429 ? "กรุณารอสักครู่แล้วลองอีกครั้ง" : "เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองอีกครั้ง"), loginPath);
    } finally { setPending(false); }
  }
  return <section className="card">
    <p className="mb-4 text-sm text-muted">หลังบันทึก ระบบจะให้ออกจากระบบทุกอุปกรณ์</p>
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
