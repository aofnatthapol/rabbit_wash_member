import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDownUp, ArrowRight, ArrowUpRight, ClipboardList, Clock3, Copy, Gift, Link2, PackagePlus, QrCode, Search, UserRoundCheck, UserRoundSearch, UsersRound } from "lucide-react";
import { memberCodeSchema, pointKinds, pointRequest, type PointEntry, type PointRequest, type Reward } from "../../shared/points";
import { ApiError, json, request, requestWithStatus } from "../api";
import type { DashboardPage } from "../portal-routes";
import { PasswordChange } from "./member";
import { RewardManagement } from "./reward-management";

type Member = { id: string; memberCode: string; points: number; active: number };
type Page<Row, Cursor = string> = { items: Row[]; nextCursor: Cursor | null };
type Dashboard = { members: number; activeMembers: number; contact: string };
type LoyaltyPage = "members" | "history" | "rewards";
type Draft = PointRequest extends infer R ? R extends PointRequest ? Omit<R, "key"> : never : never;

const labels = { earn: "รับแต้ม", redeem: "แลกรางวัล", adjust: "ปรับแต้ม", reverse: "กลับรายการ" };
const services = { wash: "ซัก", dry: "อบ" };
const timestamp = new Intl.DateTimeFormat("th-TH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
});

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) location.replace("/login");
    if (error.code === "duplicate_service") return "เลขอ้างอิงนี้ถูกบันทึกสำหรับบริการเดียวกันแล้ว กรุณาตรวจประวัติก่อนทำรายการอีกครั้ง";
    if (error.code === "idempotency_conflict") return "คำขอนี้ใช้รหัสเดียวกับรายการที่มีข้อมูลต่างกัน กรุณาตรวจประวัติก่อนทำรายการอีกครั้ง";
    if (error.code === "already_reversed") return "รายการนี้ถูกกลับไปแล้ว";
    if (error.status === 409) return "ทำรายการไม่ได้ กรุณาตรวจยอดและสถานะล่าสุดก่อนยืนยันอีกครั้ง";
    if (error.status === 400) return "กรุณาตรวจข้อมูลที่กรอก";
    if (error.status === 403) return "บัญชีนี้ไม่มีสิทธิ์ทำรายการ";
  }
  return "ระบบขัดข้องชั่วคราว กรุณาลองอีกครั้ง";
}

export function BackOffice({ admin, area, accounts }: { admin: boolean; area: Exclude<DashboardPage, "settings">; accounts: ReactNode }) {
  if (area === "account") return <DashboardAccounts admin={admin} accounts={accounts} />;
  if (area === "password") return <div className="portal-form-page"><PasswordChange shop /></div>;
  if (area === "overview" || area === "shop-contact") return <DashboardSummary page={area} admin={admin} />;
  if (area === "manage-rewards") return admin ? <RewardManagement /> :
    <p className="notice error" role="alert">หน้านี้สำหรับเจ้าของร้าน</p>;
  return <LoyaltyWorkspace admin={admin} page={area} />;
}

function DashboardSummary({ page, admin }: { page: "overview" | "shop-contact"; admin: boolean }) {
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [summaryError, setSummaryError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<Dashboard>("/api/staff/dashboard", { signal: controller.signal }).then(setDashboard)
      .catch((error: unknown) => { if (!controller.signal.aborted) setSummaryError(errorMessage(error)); });
    return () => controller.abort();
  }, []);
  const summaryState = <p className={summaryError ? "notice error" : "text-sm text-muted"} role={summaryError ? "alert" : "status"}>
    {summaryError || "กำลังโหลดข้อมูลร้าน…"}
  </p>;
  if (page === "shop-contact") return <div className="portal-form-page">
    {!dashboard ? summaryState : admin ? <AdminSetup mode="shop" contact={dashboard.contact}
      onSaved={(contact) => setDashboard((current) => current && ({ ...current, contact: contact ?? current.contact }))} />
      : <section className="card"><h2>ช่องทางติดต่อร้าน</h2><p className="shop-contact">{dashboard.contact || "ติดต่อพนักงานที่หน้าร้าน"}</p></section>}
  </div>;

  return (
    <div className="admin-stack">
      {dashboard ? <div className="dashboard-metrics">
        <section className="card staff-metric">
          <span className="app-icon"><UsersRound size={22} aria-hidden="true" /></span>
          <h2>สมาชิกทั้งหมด</h2>
          <p className="metric-value"><strong>{dashboard.members.toLocaleString("th-TH")}</strong> คน</p>
        </section>
        <section className="card staff-metric">
          <span className="app-icon"><UserRoundCheck size={22} aria-hidden="true" /></span>
          <h2>สมาชิกที่ใช้งานอยู่</h2>
          <p className="metric-value"><strong>{dashboard.activeMembers.toLocaleString("th-TH")}</strong> คน</p>
        </section>
      </div> : summaryState}
      <div className="dashboard-shortcuts">
        <a href="/dashboard/members" className="card"><UsersRound size={20} aria-hidden="true" />ค้นหาสมาชิกและให้แต้ม<ArrowRight size={17} aria-hidden="true" /></a>
        <a href="/dashboard/rewards" className="card"><Gift size={20} aria-hidden="true" />แลกรางวัล<ArrowRight size={17} aria-hidden="true" /></a>
        <a href="/dashboard/history" className="card"><Clock3 size={20} aria-hidden="true" />ดูประวัติแต้ม<ArrowRight size={17} aria-hidden="true" /></a>
        {admin && <a href="/dashboard/rewards/manage" className="card"><PackagePlus size={20} aria-hidden="true" />จัดการรางวัล<ArrowRight size={17} aria-hidden="true" /></a>}
      </div>
      <CustomerLink />
    </div>
  );
}

function DashboardAccounts({ admin, accounts }: { admin: boolean; accounts: ReactNode }) {
  const [accountsVersion, setAccountsVersion] = useState(0);
  if (!admin) return <section className="card portal-form-page">
    <h2>บัญชีพนักงาน</h2>
    <a href="/dashboard/settings/password">จัดการรหัสผ่านบัญชีของฉัน</a>
  </section>;
  return <div className="admin-stack">
    <AdminSetup mode="staff" onSaved={() => setAccountsVersion((value) => value + 1)} />
    <div key={accountsVersion}>{accounts}</div>
  </div>;
}

function LoyaltyWorkspace({ admin, page }: { admin: boolean; page: LoyaltyPage }) {
  const [selected, setSelected] = useState(() => memberCodeSchema.safeParse(new URLSearchParams(location.search).get("member")).data ?? "");
  const guidance = { members: "เลือกสมาชิกเพื่อบันทึกแต้ม", history: "เลือกสมาชิกเพื่อดูประวัติ", rewards: "เลือกสมาชิกเพื่อแลกรางวัล" };
  return <>
    {admin && page === "rewards" && <div className="mb-4">
      <a href="/dashboard/rewards/manage" className="button secondary"><PackagePlus size={18} aria-hidden="true" />จัดการรางวัล</a>
    </div>}
    <div className="loyalty-layout">
      <Directory selected={selected} onSelect={setSelected} awardPoints={page === "members"} />
      {selected ? <MemberPoints key={selected} code={selected} admin={admin} page={page} /> : <section className="card member-workspace">
        <h2 className="app-section-title"><ClipboardList size={20} aria-hidden="true" />รายการแต้ม</h2>
        <div className="app-empty">
          <span className="app-icon"><UserRoundSearch size={25} aria-hidden="true" /></span>
          <strong>{guidance[page]}</strong>
        </div>
      </section>}
    </div>
  </>;
}

function CustomerLink() {
  const url = new URL("/customer", location.origin).href;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [qrFailed, setQrFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("คัดลอกลิงก์แล้ว");
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopyStatus("เลือกข้อความไว้แล้ว ใช้คำสั่งคัดลอกของอุปกรณ์ได้เลย");
    }
  }

  async function showQr() {
    dialog.current?.showModal();
    if (qrImage) return;
    setQrFailed(false);
    try {
      const { toDataURL } = await import("qrcode");
      setQrImage(await toDataURL(url, { width: 280 }));
    } catch {
      setQrFailed(true);
    }
  }

  return <section className="card customer-link" aria-labelledby="customer-link-heading">
    <h2 id="customer-link-heading" className="app-section-title"><Link2 size={20} aria-hidden="true" />ลิงก์ธุรกิจสำหรับลูกค้า</h2>
    <label className="sr-only" htmlFor="customer-link-url">URL หน้าสมาชิก</label>
    <div className="share-controls">
      <input ref={input} id="customer-link-url" type="url" readOnly value={url} />
      <div className="actions">
        <button className="button" type="button" onClick={() => void copy()}><Copy size={16} aria-hidden="true" />คัดลอกลิงก์</button>
        <button className="button secondary" type="button" aria-haspopup="dialog" onClick={() => void showQr()}><QrCode size={17} aria-hidden="true" />แสดง QR Code</button>
      </div>
    </div>
    <div className="share-footer">
      <a href={url}>เปิดหน้าลูกค้า <ArrowUpRight size={15} aria-hidden="true" /></a>
      {local && <span>URL สำหรับทดสอบในเครื่อง</span>}
      <span role="status">{copyStatus}</span>
    </div>
    <dialog ref={dialog} className="card reward-dialog" aria-labelledby="customer-qr-heading">
      <h2 id="customer-qr-heading">QR Code สำหรับลูกค้า</h2>
      {qrImage ? <img className="mx-auto my-3 rounded-lg" width="280" height="280" src={qrImage} alt="QR Code เปิดหน้าสมาชิก Rabbit Wash" />
        : qrFailed ? <p className="notice error" role="alert">สร้าง QR Code ไม่สำเร็จ กรุณาใช้ลิงก์ด้านล่าง</p>
          : <p role="status">กำลังสร้าง QR Code…</p>}
      <a className="wrap-anywhere" href={url}>{url}</a>
      {local && <p className="mt-2 text-sm text-muted">QR Code นี้ใช้ URL สำหรับทดสอบในเครื่อง</p>}
      <form method="dialog" className="mt-4"><button className="button wide" type="submit">ปิด</button></form>
    </dialog>
  </section>;
}

function Directory({ selected, onSelect, awardPoints }: { selected: string; onSelect: (code: string) => void; awardPoints: boolean }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState({ value: "", count: 0 });
  const [page, setPage] = useState<Page<Member>>();
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<Page<Member>>("/api/staff/directory?q=" + encodeURIComponent(search.value), { signal: controller.signal })
      .then(setPage).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(errorMessage(error)); });
    return () => controller.abort();
  }, [search]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setFailure("");
    setPage(undefined);
    onSelect("");
    setSearch({ value: q.trim(), count: search.count + 1 });
  }

  async function more(cursor: string) {
    setPending(true);
    setFailure("");
    try {
      const next = await request<Page<Member>>("/api/staff/directory?cursor=" + encodeURIComponent(cursor));
      setPage((current) => current && ({ ...next, items: [...current.items, ...next.items] }));
    } catch (error) { setFailure(errorMessage(error)); }
    finally { setPending(false); }
  }

  return <section className="card">
    <h2 className="app-section-title"><UsersRound size={20} aria-hidden="true" />รายชื่อสมาชิก</h2>
    <form onSubmit={submit}><fieldset className="search-fields" disabled={pending}>
      <label htmlFor="directory-query">รหัสสมาชิก เบอร์โทร หรืออีเมล</label>
      <input id="directory-query" type="search" value={q} onChange={(event) => setQ(event.target.value)} maxLength={254} />
      <button className="button" type="submit"><Search size={17} aria-hidden="true" />ค้นหา</button>
    </fieldset></form>
    {failure && <p role="alert" className="notice error">{failure}</p>}
    {!page && !failure && <p role="status">กำลังโหลดสมาชิก…</p>}
    {page?.items.length === 0 && <p className="empty-state" role="status">ไม่พบสมาชิก ลองค้นหาด้วยข้อมูลอื่น</p>}
    {!!page?.items.length && <div className="table-scroll" role="region" tabIndex={0} aria-label="ตารางรายชื่อสมาชิก">
      <table className="data-table">
        <thead><tr><th scope="col">รหัสสมาชิก</th><th scope="col">สถานะ</th><th scope="col">ทำรายการ</th></tr></thead>
        <tbody>{page.items.map((member) =>
          <tr key={member.id} className={selected === member.memberCode ? "selected" : undefined}>
            <th scope="row"><strong>{member.memberCode}</strong></th>
            <td><span className={member.active ? "status-pill active" : "status-pill"}>{member.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</span></td>
            <td><button className="button secondary" type="button" aria-current={selected === member.memberCode ? "true" : undefined}
              onClick={() => onSelect(member.memberCode)} aria-label={(awardPoints ? "ให้แต้มสมาชิก " : "เปิดสมาชิก ") + member.memberCode}>
              {awardPoints ? "ให้แต้ม" : "เปิด"} <ArrowRight size={15} aria-hidden="true" />
            </button></td>
          </tr>
        )}</tbody>
      </table>
    </div>}
    {page?.nextCursor && <button className="button secondary" type="button" disabled={pending}
      onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>แสดงสมาชิกเพิ่มเติม</button>}
  </section>;
}

function MemberPoints({ code, admin, page }: { code: string; admin: boolean; page: LoyaltyPage }) {
  const path = "/api/staff/loyalty/" + code;
  const [member, setMember] = useState<Member>();
  const [history, setHistory] = useState<Page<PointEntry, number>>();
  const [rewards, setRewards] = useState<Reward[]>();
  const [kind, setKind] = useState("");
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<Draft>();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [loadingError, setLoadingError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const historyPath = page === "history" ? path + "/history?" + new URLSearchParams(kind ? { kind } : {}) : "";
  const draftReward = draft?.kind === "redeem" ? rewards?.find((reward) => reward.id === draft.rewardId) : undefined;

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (draft) confirmHeading.current?.focus(); }, [draft]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([request<Member>(path, { signal: controller.signal }),
      historyPath ? request<Page<PointEntry, number>>(historyPath, { signal: controller.signal }) : undefined,
      page === "rewards" ? request<{ items: Reward[] }>("/api/rewards", { signal: controller.signal }) : undefined])
      .then(([details, entries, catalog]) => { setMember(details); setHistory(entries); setRewards(catalog?.items); setLoadingError(""); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadingError(errorMessage(error)); });
    return () => controller.abort();
  }, [path, historyPath, page, revision]);

  function confirm(next: Draft) {
    const parsed = pointRequest.safeParse({ ...next, key: crypto.randomUUID() });
    setMessage("");
    if (!parsed.success) { setFailure("กรุณาเลือกบริการและตรวจข้อมูลที่กรอก"); return; }
    setFailure("");
    setDraft(next);
  }

  async function apply() {
    if (!draft || busy.current) return;
    busy.current = true;
    setPending(true);
    setFailure("");
    let storageKey = "";
    try {
      // Keep the attempt across a reload after an uncertain network response.
      // Only a digest and the idempotency key go into browser storage.
      const signature = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([code, draft])));
      storageKey = "rabbit-point:" + Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      const { status } = await requestWithStatus(path + "/transactions", json("POST", { ...draft, key }));
      sessionStorage.removeItem(storageKey);
      setMessage(status === 200
        ? "รายการนี้ถูกบันทึกไว้แล้ว ยอดแต้มไม่เปลี่ยนจากการส่งซ้ำ"
        : "บันทึก" + labels[draft.kind] + "แล้ว");
      setDraft(undefined);
      setRevision((value) => value + 1);
    } catch (error) {
      setFailure(errorMessage(error));
      if (error instanceof ApiError && error.status === 409) {
        sessionStorage.removeItem(storageKey);
        setDraft(undefined);
        setRevision((value) => value + 1);
      }
    } finally { setPending(false); busy.current = false; }
  }

  async function more(cursor: number) {
    setPending(true);
    try {
      const next = await request<Page<PointEntry, number>>(historyPath + (kind ? "&" : "") + "cursor=" + cursor);
      setHistory((current) => current && ({ ...next, items: [...current.items, ...next.items] }));
    } catch (error) { setFailure(errorMessage(error)); }
    finally { setPending(false); }
  }

  return <section className="card">
    <h2 className="app-section-title" ref={heading} tabIndex={-1}><ArrowDownUp size={20} aria-hidden="true" />{code}</h2>
    {message && <p className="notice success" role="status">{message}</p>}
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {loadingError && <p className="notice error" role="alert">{loadingError}</p>}
    {!member && !loadingError && <p role="status">กำลังโหลดยอดแต้ม…</p>}
    {member && <>
      <div className="points-value">
        <p><strong>{member.points.toLocaleString("th-TH")}</strong> แต้ม</p>
        <span className={member.active ? "status-pill active" : "status-pill"}>{member.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</span>
      </div>
      <nav className="member-workspace-links" aria-label="รายการของสมาชิกนี้">
        {page !== "members" && <a href={"/dashboard/members?member=" + encodeURIComponent(code)}>ให้แต้ม</a>}
        {page !== "rewards" && <a href={"/dashboard/rewards?member=" + encodeURIComponent(code)}>แลกรางวัล</a>}
        {page !== "history" && <a href={"/dashboard/history?member=" + encodeURIComponent(code)}>ดูประวัติ</a>}
      </nav>
      {draft ? <div className="notice confirmation" role="group" aria-labelledby="confirm-points">
        <h3 id="confirm-points" ref={confirmHeading} tabIndex={-1}>ยืนยัน{labels[draft.kind]}</h3>
        {draft.kind === "redeem" && draftReward && <p>{draftReward.name} · ใช้ {draftReward.cost} แต้ม · ก่อนแลก {draft.expectedBalance} แต้ม · หลังแลก {draft.expectedBalance - draftReward.cost} แต้ม</p>}
        {draft.kind === "earn" && <p>{[draft.wash && "ซัก", draft.dry && "อบ"].filter(Boolean).join(" และ ")} · เพิ่ม {Number(draft.wash) + Number(draft.dry)} แต้ม</p>}
        {draft.kind === "adjust" && <p>เปลี่ยน {draft.delta} แต้ม · {draft.reason}</p>}
        {draft.kind === "reverse" && <p>รายการ {draft.transactionId} · {draft.reason}</p>}
        <div className="actions"><button type="button" className="button" disabled={pending} onClick={() => void apply()}>{pending ? "กำลังบันทึก…" : "ยืนยันรายการ"}</button>
          <button type="button" className="button secondary" disabled={pending} onClick={() => { setDraft(undefined); heading.current?.focus(); }}>ยกเลิก</button></div>
      </div> : page !== "history" && <PointForms member={member} rewards={rewards} admin={admin} disabled={pending || !!loadingError} confirm={confirm} />}
      {page === "history" && <>
      <div className="history-heading"><h3>ประวัติรายการแต้ม</h3>
        <label>ประเภท <select value={kind} disabled={pending} onChange={(event) => { setHistory(undefined); setKind(event.target.value); }}>
          <option value="">ทั้งหมด</option>{pointKinds.map((value) => <option key={value} value={value}>{labels[value]}</option>)}
        </select></label></div>
      {!history && !loadingError && <p role="status">กำลังโหลดประวัติ…</p>}
      {history?.items.length === 0 && <p className="empty-state">ยังไม่มีรายการแต้มตามตัวกรองนี้</p>}
      <ul className="account-list point-history">{history?.items.map((entry) => <li key={entry.id}>
        <div><strong>{labels[entry.kind]}{entry.rewardName ? " · " + entry.rewardName : entry.service ? " · " + services[entry.service] : ""}</strong>
          <small>{timestamp.format(new Date(entry.createdAt))} · {entry.actor}</small>
          <small>ยอดหลังรายการ {entry.balanceAfter} แต้ม{entry.serviceRef ? " · อ้างอิง " + entry.serviceRef : ""}{entry.reversesId ? " · กลับรายการ " + entry.reversesId : ""}</small>
          {entry.reason && <small>เหตุผล {entry.reason}</small>}
          {!!entry.reversed && <small>กลับรายการแล้ว</small>}
          {admin && !entry.reversed && entry.kind !== "reverse" && !draft &&
            <details className="reverse-form"><summary>กลับรายการ</summary>
            <form className="actions mt-2" onSubmit={(event) => {
              event.preventDefault();
              confirm({ kind: "reverse", transactionId: entry.id, reason: String(new FormData(event.currentTarget).get("reason")) });
            }}>
              <label>เหตุผลกลับรายการ <input name="reason" required maxLength={200} /></label>
              <button className="button secondary" disabled={pending} type="submit">ตรวจรายการ</button>
            </form></details>}
        </div><strong className={entry.delta > 0 ? "delta positive" : "delta"}>{entry.delta > 0 ? "+" : ""}{entry.delta}</strong>
      </li>)}</ul>
      {history?.nextCursor && <button className="button secondary" disabled={pending} type="button"
        onClick={() => { if (history.nextCursor) void more(history.nextCursor); }}>แสดงประวัติเพิ่มเติม</button>}
      </>}
    </>}
  </section>;
}

function PointForms({ member, rewards, admin, disabled, confirm }: {
  member: Member; rewards?: Reward[]; admin: boolean; disabled: boolean; confirm: (draft: Draft) => void;
}) {
  const redeem = rewards !== undefined;
  const [rewardId, setRewardId] = useState("");
  const reward = rewards?.find((item) => item.id === rewardId) ?? rewards?.[0];
  const missingPoints = reward ? Math.max(0, reward.cost - member.points) : 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const serviceRef = String(data.get("reference") ?? "").trim() || undefined;
    if (redeem) {
      if (reward && missingPoints === 0) {
        confirm({ kind: "redeem", rewardId: reward.id, expectedRewardCost: reward.cost,
          expectedRewardVersion: reward.version, expectedBalance: member.points, serviceRef });
      }
    } else confirm({ kind: "earn", wash: data.has("wash"), dry: data.has("dry"), serviceRef });
  }
  return <div className="point-forms">
    <form onSubmit={submit}><fieldset disabled={disabled || !member.active}>
      <div className="field"><label htmlFor="service-reference">เลขอ้างอิงบริการ (ถ้ามี)</label>
        <input id="service-reference" name="reference" maxLength={60} /></div>
      {rewards ? <>
        {rewards.length > 1 && <div className="field"><label htmlFor="reward-choice">เลือกรางวัล</label>
          <select id="reward-choice" value={reward?.id ?? ""} onChange={(event) => setRewardId(event.target.value)}>
            {rewards.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.cost} แต้ม</option>)}
          </select></div>}
        {reward ? <>
          <p className="mb-3">{missingPoints ? `ขาดอีก ${missingPoints} แต้มจึงจะแลกได้` : `ใช้ ${reward.cost} แต้มต่อครั้ง`}</p>
          <button className="button" type="submit" disabled={missingPoints > 0}>แลก{reward.name}</button>
        </> : <p className="empty-state">ตอนนี้ยังไม่มีรางวัลให้แลก</p>}
      </> : <>
        <p>เลือกเฉพาะบริการที่ชำระเงิน ซักฟรีจากรางวัลไม่ได้แต้ม</p>
        <div className="actions"><label className="checkbox"><input type="checkbox" name="wash" />ซัก +1</label>
          <label className="checkbox"><input type="checkbox" name="dry" />อบ +1</label></div>
        <button className="button" type="submit">ให้แต้ม</button>
      </>}
    </fieldset></form>
    {admin && !redeem && <details><summary>ปรับแต้ม</summary><form onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      confirm({ kind: "adjust", delta: Number(data.get("delta")), reason: String(data.get("reason")) });
    }}><fieldset disabled={disabled}>
      <div className="field"><label htmlFor="delta">จำนวนแต้ม (+ เพิ่ม / − หัก)</label><input id="delta" name="delta" type="number" min={-10000} max={10000} required /></div>
      <div className="field"><label htmlFor="adjust-reason">เหตุผลปรับแต้ม</label><input id="adjust-reason" name="reason" maxLength={200} required /></div>
      <button className="button secondary" type="submit">ตรวจรายการปรับแต้ม</button>
    </fieldset></form></details>}
  </div>;
}

function AdminSetup({ mode, contact, onSaved }: {
  mode: "shop" | "staff"; contact?: string; onSaved: (contact?: string) => void;
}) {
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const shop = mode === "shop";
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setPending(true); setMessage(""); setFailure("");
    try {
      if (shop) {
        const saved = await request<{ contact: string }>("/api/admin/shop", json("PATCH", data));
        onSaved(saved.contact);
      } else {
        await request("/api/admin/staff", json("POST", data));
        form.reset();
        onSaved();
      }
      setMessage(shop ? "บันทึกช่องทางติดต่อแล้ว" : "สร้างบัญชีพนักงานแล้ว");
    } catch (error) { setFailure(errorMessage(error)); }
    finally { setPending(false); }
  }
  return <section className="card">
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {message && <p className="notice success" role="status">{message}</p>}
    {!shop ? <form onSubmit={save}><fieldset disabled={pending}>
        <h2>สร้างบัญชีพนักงาน</h2>
        <div className="field"><label htmlFor="staff-name">ชื่อพนักงาน</label><input id="staff-name" name="name" required maxLength={80} /></div>
        <div className="field"><label htmlFor="staff-email">อีเมลพนักงาน</label><input id="staff-email" name="email" type="email" required /></div>
        <div className="field"><label htmlFor="staff-password">รหัสผ่านพนักงาน</label><input id="staff-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></div>
        <button className="button" type="submit">สร้างพนักงาน</button>
      </fieldset></form> : <form onSubmit={save}><fieldset disabled={pending}>
        <h2>ข้อมูลร้าน</h2>
        <div className="field"><label htmlFor="shop-contact">ช่องทางติดต่อที่ให้สมาชิกเห็น</label>
          <textarea id="shop-contact" name="contact" key={contact} defaultValue={contact} rows={3} maxLength={300} /></div>
        <button className="button" type="submit">บันทึกข้อมูลร้าน</button>
      </fieldset></form>}
  </section>;
}
