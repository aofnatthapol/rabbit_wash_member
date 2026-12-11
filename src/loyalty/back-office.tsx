import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight, BadgePlus, ClipboardList, Clock3, Copy, Gift, Link2, QrCode, Search, UserRoundCheck, UsersRound, WashingMachine, Wind } from "lucide-react";
import { memberCodeSchema, pointKinds, pointRequest, type PointEntry, type PointRequest, type Reward } from "../../shared/points";
import { ApiError, json, request, requestWithStatus } from "../api";
import { shopAwardPath, shopLoginPath, type DashboardPage } from "../portal-routes";
import { PasswordChange } from "./member";
import { RewardManagement } from "./reward-management";
import { ShopNotificationSettings } from "./shop-notification-settings";

type Member = { id: string; memberCode: string; points: number; active: number };
type Page<Row, Cursor = string> = { items: Row[]; nextCursor: Cursor | null };
type Dashboard = { members: number; activeMembers: number; contact: string };
type LoyaltyPage = "members" | "history" | "rewards";
type Draft = PointRequest extends infer R ? R extends PointRequest ? Omit<R, "key"> : never : never;

const labels = { earn: "รับแต้ม", redeem: "แลกรางวัล", adjust: "ปรับแต้ม", reverse: "กลับรายการ" };
const services = { wash: "ซัก", dry: "อบ" };
const number = new Intl.NumberFormat("th-TH");
const timestamp = new Intl.DateTimeFormat("th-TH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
});

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) location.replace(shopLoginPath());
    if (error.code === "duplicate_service") return "เลขอ้างอิงนี้ถูกบันทึกสำหรับบริการเดียวกันแล้ว กรุณาตรวจประวัติก่อนทำรายการอีกครั้ง";
    if (error.code === "idempotency_conflict") return "คำขอนี้ใช้รหัสเดียวกับรายการที่มีข้อมูลต่างกัน กรุณาตรวจประวัติก่อนทำรายการอีกครั้ง";
    if (error.code === "already_reversed") return "รายการนี้ถูกกลับไปแล้ว";
    if (error.status === 409) return "ทำรายการไม่ได้ กรุณาตรวจยอดและสถานะล่าสุดก่อนยืนยันอีกครั้ง";
    if (error.status === 400) return "กรุณาตรวจข้อมูลที่กรอก";
    if (error.status === 404) return "ไม่พบสมาชิก กรุณาตรวจรหัสบนบัตรแล้วลองอีกครั้ง";
    if (error.status === 403) return "บัญชีนี้ไม่มีสิทธิ์ทำรายการ";
  }
  return "ระบบขัดข้องชั่วคราว กรุณาลองอีกครั้ง";
}

export function BackOffice({ admin, area, accounts, openAwardMethods }: {
  admin: boolean; area: Exclude<DashboardPage, "settings">; accounts: ReactNode; openAwardMethods: () => void;
}) {
  if (area === "account") return <DashboardAccounts admin={admin} accounts={accounts} />;
  if (area === "password") return <div className="portal-form-page"><PasswordChange shop /></div>;
  if (area === "overview" || area === "shop-contact") return <DashboardSummary page={area} admin={admin} openAwardMethods={openAwardMethods} />;
  if (area === "notifications") return admin ? <ShopNotificationSettings /> :
    <p className="notice error" role="alert">หน้านี้สำหรับเจ้าของร้าน</p>;
  if (area === "manage-rewards") return admin ? <RewardManagement /> :
    <p className="notice error" role="alert">หน้านี้สำหรับเจ้าของร้าน</p>;
  return <LoyaltyWorkspace admin={admin} page={area} openAwardMethods={openAwardMethods} />;
}

function DashboardSummary({ page, admin, openAwardMethods }: {
  page: "overview" | "shop-contact"; admin: boolean; openAwardMethods: () => void;
}) {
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
    <div className="dashboard-home">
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
      <section className="card dashboard-actions" aria-labelledby="dashboard-actions-heading">
        <h2 id="dashboard-actions-heading">งานหน้าร้าน</h2>
        <div className="dashboard-shortcuts">
          <button className="dashboard-primary-task" type="button" aria-haspopup="dialog" onClick={openAwardMethods}>
            <span className="app-icon"><BadgePlus size={19} aria-hidden="true" /></span>ค้นหาสมาชิกและให้แต้ม<ArrowRight size={17} aria-hidden="true" />
          </button>
          <a href="/dashboard/rewards"><span className="app-icon"><Gift size={19} aria-hidden="true" /></span>แลกรางวัล<ArrowRight size={17} aria-hidden="true" /></a>
          <a href="/dashboard/history"><span className="app-icon"><Clock3 size={19} aria-hidden="true" /></span>ดูประวัติแต้ม<ArrowRight size={17} aria-hidden="true" /></a>
        </div>
      </section>
      <CustomerLink />
    </div>
  );
}

function DashboardAccounts({ admin, accounts }: { admin: boolean; accounts: ReactNode }) {
  const [accountsVersion, setAccountsVersion] = useState(0);
  const [addingStaff, setAddingStaff] = useState(false);
  if (!admin) return <section className="card portal-form-page">
    <h2>บัญชีพนักงาน</h2>
    <a href="/dashboard/settings/password">จัดการรหัสผ่านบัญชีของฉัน</a>
  </section>;
  return <div className="admin-stack shop-accounts">
    <div className="shop-accounts-toolbar">
      <button className="button" type="button" aria-expanded={addingStaff} aria-controls="shop-add-staff"
        onClick={() => setAddingStaff(value => !value)}>{addingStaff ? "ปิดฟอร์มเพิ่มพนักงาน" : "เพิ่มพนักงาน"}</button>
    </div>
    <div className="shop-accounts-roster" key={accountsVersion}>{accounts}</div>
    <section id="shop-add-staff" hidden={!addingStaff} aria-label="เพิ่มพนักงาน">
      {addingStaff && <AdminSetup mode="staff" onSaved={() => setAccountsVersion(value => value + 1)} />}
    </section>
  </div>;
}

function LoyaltyWorkspace({ admin, page, openAwardMethods }: { admin: boolean; page: LoyaltyPage; openAwardMethods: () => void }) {
  const [selected, setSelected] = useState(() => memberCodeSchema.safeParse(new URLSearchParams(location.search).get("member")).data ?? "");
  const [rewardId, setRewardId] = useState("");
  const manual = page === "members" && new URLSearchParams(location.search).get("method") === "manual";
  const searchInput = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!selected && restoreFocus.current) {
      restoreFocus.current = false;
      searchInput.current?.focus();
    }
  }, [selected]);
  useEffect(() => {
    if (page === "members" && !manual && !selected) openAwardMethods();
  }, [page, manual, selected, openAwardMethods]);

  const changeMember = useCallback((code: string) => {
    const url = new URL(location.href);
    if (code) url.searchParams.set("member", code);
    else url.searchParams.delete("member");
    history.replaceState(history.state, "", url);
    setSelected(code);
  }, []);

  const directory = <Directory mode={page} selected={selected} onSelect={changeMember} searchInput={searchInput} />;
  const record = selected && <MemberPoints key={selected} code={selected} admin={admin} page={page}
    rewardId={rewardId} onRewardChange={setRewardId} onBack={() => {
      if (page === "members" && !manual) openAwardMethods();
      else restoreFocus.current = true;
      changeMember("");
    }} backToSearch={page !== "members" || manual} />;

  if (page === "history") return <div className="loyalty-layout staff-history-layout">
    {directory}
    {record || <section className="card staff-history-empty">
      <h2 className="app-section-title"><Clock3 size={20} aria-hidden="true" />ประวัติรายการแต้ม</h2>
      <p>ค้นหาสมาชิกด้านบนเพื่อดูรายการรับแต้ม แลกรางวัล และปรับแต้ม</p>
    </section>}
  </div>;

  const selectedClass = selected ? " has-selected-member" : "";
  if (page === "rewards") return <div className={"loyalty-layout staff-redemption-layout" + selectedClass}>
    {record || <RewardCatalog rewardId={rewardId} onRewardChange={setRewardId} />}
    {directory}
  </div>;

  if (!manual) return record ? <div className="staff-earn-entry">{record}</div> :
    <button className="button" type="button" aria-haspopup="dialog" onClick={openAwardMethods}>เลือกวิธีค้นหาสมาชิก</button>;

  const backToMethods = <button type="button" className="button secondary staff-earn-back" aria-haspopup="dialog"
    onClick={openAwardMethods}><ArrowLeft size={16} aria-hidden="true" />กลับไปเลือกวิธีค้นหา</button>;
  return <>{!selected && backToMethods}<div className={"loyalty-layout staff-earn-layout" + selectedClass}>
    {directory}
    {record || <section className="card staff-workspace-placeholder staff-earn-guide">
      <h2 className="app-section-title"><ClipboardList size={20} aria-hidden="true" />แต้มจากบริการที่ชำระเงิน</h2>
      <dl><div><dt><WashingMachine size={20} aria-hidden="true" />ซัก</dt><dd>+1 แต้ม</dd></div>
        <div><dt><Wind size={20} aria-hidden="true" />อบ</dt><dd>+1 แต้ม</dd></div></dl>
      <p>ค้นหาสมาชิกแล้วเลือกบริการที่ชำระเงินก่อนยืนยันรายการ</p>
    </section>}
  </div></>;
}

function RewardCatalog({ rewardId, onRewardChange }: { rewardId: string; onRewardChange: (id: string) => void }) {
  const [rewards, setRewards] = useState<Reward[]>();
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void request<{ items: Reward[] }>("/api/rewards", { signal: controller.signal }).then(({ items }) => setRewards(items))
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(errorMessage(error)); });
    return () => controller.abort();
  }, [attempt]);

  return <section className="card staff-reward-catalog" aria-labelledby="staff-reward-catalog-title">
    <h2 className="app-section-title" id="staff-reward-catalog-title"><Gift size={20} aria-hidden="true" />รางวัลที่เปิดให้แลก</h2>
    {failure ? <><p className="notice error" role="alert">{failure}</p><button type="button" className="button secondary"
      onClick={() => { setFailure(""); setAttempt(value => value + 1); }}>ลองอีกครั้ง</button></> :
      !rewards ? <p role="status">กำลังโหลดรางวัล…</p> :
      rewards.length ? <RewardChoices rewards={rewards} rewardId={rewardId} onRewardChange={onRewardChange} /> :
      <p className="empty-state">ตอนนี้ยังไม่มีรางวัลให้แลก</p>}
  </section>;
}

function RewardChoices({ rewards, rewardId, onRewardChange, points }: {
  rewards: Reward[]; rewardId: string; onRewardChange: (id: string) => void; points?: number;
}) {
  return <fieldset className="staff-reward-choices">
    <legend className="sr-only">เลือกรางวัล</legend>
    {rewards.map(reward => <label className="staff-reward-option" key={reward.id}>
      <input type="radio" name="reward-choice" checked={rewardId === reward.id} onChange={() => onRewardChange(reward.id)} />
      <span className="staff-reward-option-name"><strong>{reward.name}</strong>
        {reward.description && <small>{reward.description}</small>}</span>
      <span className="staff-reward-option-cost"><strong>{number.format(reward.cost)} แต้ม</strong>
        {points !== undefined && <small>{points < reward.cost ? "ขาด " + number.format(reward.cost - points) + " แต้ม" : "แลกได้"}</small>}</span>
    </label>)}
  </fieldset>;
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
    <h2 id="customer-link-heading" className="app-section-title"><span className="app-icon"><Link2 size={20} aria-hidden="true" /></span>ลิงก์ธุรกิจสำหรับลูกค้า</h2>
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
      <span>{local ? "URL สำหรับทดสอบในเครื่อง" : "ใช้เป็นลิงก์ปุ่มสมาชิกในริชเมนู LINE"}</span>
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

function Directory({ selected, onSelect, mode, searchInput }: {
  selected: string; onSelect: (code: string) => void; mode: LoyaltyPage; searchInput: RefObject<HTMLInputElement | null>;
}) {
  const [q, setQ] = useState(mode === "history" ? selected : "");
  const [search, setSearch] = useState({ value: "", count: 0 });
  const [page, setPage] = useState<Page<Member>>();
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const showResults = mode === "rewards" || search.value !== "";
  const action = mode === "members" ? "ให้แต้ม" : mode === "rewards" ? "เลือก" : "ดูประวัติ";
  useEffect(() => {
    if (!showResults) return;
    const controller = new AbortController();
    void request<Page<Member>>("/api/staff/directory?q=" + encodeURIComponent(search.value), { signal: controller.signal })
      .then(setPage).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(errorMessage(error)); });
    return () => controller.abort();
  }, [search, showResults]);

  function filter(value: string) {
    setFailure("");
    setPage(undefined);
    onSelect("");
    setSearch((current) => ({ value: value.trim(), count: current.count + 1 }));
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

  return <section className="card staff-directory" aria-labelledby="staff-directory-title">
    <h2 id="staff-directory-title" className="app-section-title"><UsersRound size={20} aria-hidden="true" />
      {mode === "members" ? "ค้นหาสมาชิกเพื่อให้แต้ม" : mode === "rewards" ? "เลือกสมาชิกผู้แลกรางวัล" : "ค้นหาประวัติสมาชิก"}</h2>
    <form onSubmit={(event) => { event.preventDefault(); filter(q); }}><fieldset className="search-fields" disabled={pending}>
      <label htmlFor="directory-query">{mode === "members" ? "รหัสสมาชิกหรือเบอร์โทร" : "รหัสสมาชิก เบอร์โทร หรืออีเมล"}</label>
      <input id="directory-query" ref={searchInput} type="search" autoComplete="off" value={q} onChange={(event) => setQ(event.target.value)} maxLength={254} />
      <button className="button" type="submit"><Search size={17} aria-hidden="true" />ค้นหา</button>
    </fieldset></form>
    {search.value && <button type="button" className="directory-reset" disabled={pending} onClick={() => {
      setQ("");
      filter("");
      searchInput.current?.focus();
    }}>ล้างการค้นหา</button>}
    {failure && <p role="alert" className="notice error">{failure}</p>}
    {showResults && !page && !failure && <p role="status">กำลังโหลดสมาชิก…</p>}
    {page?.items.length === 0 && <p className="empty-state" role="status">ไม่พบสมาชิก ลองค้นหาด้วยข้อมูลอื่น</p>}
    {!(mode === "history" && selected) && !!page?.items.length && <div className="table-scroll" role="region" tabIndex={0} aria-label="ตารางรายชื่อสมาชิก">
      <table className="data-table">
        <thead><tr><th scope="col">รหัสสมาชิก</th><th scope="col">สถานะ</th><th scope="col">ทำรายการ</th></tr></thead>
        <tbody>{page.items.map((member) =>
          <tr key={member.id} className={selected === member.memberCode ? "selected" : undefined}>
            <th scope="row"><strong>{member.memberCode}</strong></th>
            <td><span className={member.active ? "status-pill active" : "status-pill"}>{member.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</span></td>
            <td><button className="button secondary" type="button" aria-current={selected === member.memberCode ? "true" : undefined}
              onClick={() => onSelect(member.memberCode)} aria-label={action + "สมาชิก " + member.memberCode}>
              {action} <ArrowRight size={15} aria-hidden="true" />
            </button></td>
          </tr>
        )}</tbody>
      </table>
    </div>}
    {page?.nextCursor && <button className="button secondary" type="button" disabled={pending}
      onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>แสดงสมาชิกเพิ่มเติม</button>}
  </section>;
}

function MemberPoints({ code, admin, page, rewardId, onRewardChange, onBack, backToSearch }: {
  code: string; admin: boolean; page: LoyaltyPage; rewardId: string; onRewardChange: (id: string) => void;
  onBack: () => void; backToSearch: boolean;
}) {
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
  const success = useRef<HTMLParagraphElement>(null);
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const historyPath = page === "history" ? path + "/history?" + new URLSearchParams(kind ? { kind } : {}) : "";
  const draftReward = draft?.kind === "redeem" ? rewards?.find((reward) => reward.id === draft.rewardId) : undefined;

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (draft) confirmHeading.current?.focus(); }, [draft]);
  useEffect(() => { if (message) success.current?.focus(); }, [message]);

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

  const memberLinks = <nav className="member-workspace-links" aria-label="รายการของสมาชิกนี้">
    {page !== "members" && <a href={shopAwardPath + "?member=" + encodeURIComponent(code)}>ให้แต้ม</a>}
    {page !== "rewards" && <a href={"/dashboard/rewards?member=" + encodeURIComponent(code)}>แลกรางวัล</a>}
    {page !== "history" && <a href={"/dashboard/history?member=" + encodeURIComponent(code)}>ดูประวัติ</a>}
  </nav>;
  const memberHeading = <h2 className="app-section-title" ref={heading} tabIndex={-1}>
    <ArrowDownUp size={20} aria-hidden="true" />{code}
  </h2>;
  const balance = member && <div className="points-value">
    <p><span className="staff-points-label">แต้มคงเหลือ</span><strong>{number.format(member.points)}</strong> แต้ม</p>
    <span className={member.active ? "status-pill active" : "status-pill"}>{member.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</span>
  </div>;

  return <section className="card staff-member-record">
    {page !== "history" && <button className={"button secondary staff-back-to-members" + (backToSearch ? "" : " staff-back-to-methods")}
      type="button" disabled={pending} onClick={onBack}>
      <ArrowLeft size={17} aria-hidden="true" />{backToSearch ? "กลับไปรายชื่อสมาชิก" : "กลับไปเลือกวิธีค้นหา"}
    </button>}
    {page === "history" ? <div className="staff-history-context">
      {memberHeading}{balance}{member && memberLinks}
    </div> : memberHeading}
    {message && <p className="notice success" role="status" ref={success} tabIndex={-1}>{message}</p>}
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {loadingError && <p className="notice error" role="alert">{loadingError}</p>}
    {!member && !loadingError && <p role="status">กำลังโหลดยอดแต้ม…</p>}
    {member && <>
      {page !== "history" && balance}
      {draft ? <div className="notice confirmation" role="group" aria-labelledby="confirm-points">
        <h3 id="confirm-points" ref={confirmHeading} tabIndex={-1}>ยืนยัน{labels[draft.kind]}</h3>
        {draft.kind === "redeem" && draftReward && <p>{draftReward.name} · ใช้ {draftReward.cost} แต้ม · ก่อนแลก {draft.expectedBalance} แต้ม · หลังแลก {draft.expectedBalance - draftReward.cost} แต้ม</p>}
        {draft.kind === "earn" && <p>{[draft.wash && "ซัก", draft.dry && "อบ"].filter(Boolean).join(" และ ")} · เพิ่ม {Number(draft.wash) + Number(draft.dry)} แต้ม</p>}
        {draft.kind === "adjust" && <p>เปลี่ยน {draft.delta} แต้ม · {draft.reason}</p>}
        {draft.kind === "reverse" && <p>รายการ {draft.transactionId} · {draft.reason}</p>}
        <div className="actions"><button type="button" className="button" disabled={pending} onClick={() => void apply()}>{pending ? "กำลังบันทึก…" : "ยืนยันรายการ"}</button>
          <button type="button" className="button secondary" disabled={pending} onClick={() => { setDraft(undefined); heading.current?.focus(); }}>ยกเลิก</button></div>
      </div> : page === "members" || page === "rewards" && rewards !== undefined ?
        <PointForms member={member} rewards={page === "rewards" ? rewards : undefined} rewardId={rewardId}
          onRewardChange={onRewardChange} admin={admin} disabled={pending || !!loadingError} confirm={confirm} /> :
        page === "rewards" && !loadingError && <p role="status">กำลังโหลดรางวัล…</p>}
      {page !== "history" && memberLinks}
      {page === "history" && <>
      <div className="history-heading"><h3>ประวัติรายการแต้ม</h3>
        <div className="staff-history-filter"><label htmlFor="staff-history-kind">ประเภท</label>
          <select id="staff-history-kind" value={kind} disabled={pending} onChange={(event) => { setHistory(undefined); setKind(event.target.value); }}>
          <option value="">ทั้งหมด</option>{pointKinds.map((value) => <option key={value} value={value}>{labels[value]}</option>)}
          </select></div></div>
      {!history && !loadingError && <p role="status">กำลังโหลดประวัติ…</p>}
      {history?.items.length === 0 && <p className="empty-state">ยังไม่มีรายการแต้มตามตัวกรองนี้</p>}
      {!!history?.items.length && <table className="data-table staff-history-table" role="table">
        <caption className="sr-only">รายการแต้มของสมาชิก {code}</caption>
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">รายการ</th><th scope="col" role="columnheader">วันและเวลา</th>
          <th scope="col" role="columnheader">ผู้ทำรายการ</th><th scope="col" role="columnheader">แต้ม</th>
          <th scope="col" role="columnheader">ยอดหลังรายการ</th>
        </tr></thead>
        <tbody role="rowgroup">{history.items.map(entry => <tr key={entry.id} role="row">
          <th scope="row" role="rowheader" className="staff-history-item">
            <strong>{labels[entry.kind]}{entry.rewardName ? " · " + entry.rewardName : entry.service ? " · " + services[entry.service] : ""}</strong>
            {entry.serviceRef && <small>อ้างอิง {entry.serviceRef}</small>}
            {entry.reversesId && <small>กลับรายการ {entry.reversesId}</small>}
            {entry.reason && <small>เหตุผล {entry.reason}</small>}
            {!!entry.reversed && <small>กลับรายการแล้ว</small>}
            {admin && !entry.reversed && entry.kind !== "reverse" && !draft &&
              <details className="reverse-form"><summary>กลับรายการ</summary>
              <form className="mt-2" onSubmit={(event) => {
                event.preventDefault();
                confirm({ kind: "reverse", transactionId: entry.id, reason: String(new FormData(event.currentTarget).get("reason")) });
              }}><fieldset disabled={pending}>
                <label>เหตุผลกลับรายการ <input name="reason" required maxLength={200} /></label>
                <button className="button secondary" type="submit">ตรวจรายการ</button>
              </fieldset></form></details>}
          </th>
          <td className="staff-history-time" role="cell"><time dateTime={entry.createdAt}>{timestamp.format(new Date(entry.createdAt))}</time></td>
          <td className="staff-history-actor" role="cell">{entry.actor}</td>
          <td className="staff-history-change" role="cell"><strong className={entry.delta > 0 ? "delta positive" : "delta"}>
            {entry.delta > 0 ? "+" : ""}{number.format(entry.delta)}</strong></td>
          <td className="staff-history-balance" role="cell"><span className="staff-history-balance-label">ยอดหลังรายการ </span>{number.format(entry.balanceAfter)} แต้ม</td>
        </tr>)}</tbody>
      </table>}
      {history?.nextCursor && <button className="button secondary" disabled={pending} type="button"
        onClick={() => { if (history.nextCursor) void more(history.nextCursor); }}>แสดงประวัติเพิ่มเติม</button>}
      </>}
    </>}
  </section>;
}

function PointForms({ member, rewards, rewardId, onRewardChange, admin, disabled, confirm }: {
  member: Member; rewards?: Reward[]; rewardId: string; onRewardChange: (id: string) => void;
  admin: boolean; disabled: boolean; confirm: (draft: Draft) => void;
}) {
  const redeem = rewards !== undefined;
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
      {rewards && !reward ? <p className="empty-state">ตอนนี้ยังไม่มีรางวัลให้แลก</p> : <>
        {reward && rewards && <RewardChoices rewards={rewards} rewardId={reward.id} onRewardChange={onRewardChange} points={member.points} />}
        {reward ? missingPoints > 0 ?
          <p className="redemption-cost">ขาดอีก {number.format(missingPoints)} แต้มจึงจะแลกได้</p> :
          <dl className="staff-redemption-summary" aria-label="สรุปแต้มก่อนยืนยัน">
            <div><dt>ก่อนแลก</dt><dd>{number.format(member.points)} แต้ม</dd></div>
            <div><dt>ใช้แต้ม</dt><dd>{number.format(reward.cost)} แต้ม</dd></div>
            <div><dt>คงเหลือ</dt><dd>{number.format(member.points - reward.cost)} แต้ม</dd></div>
          </dl> :
          <fieldset className="service-picker">
            <legend>บริการที่ชำระเงิน</legend>
            <div>
              <label className="checkbox"><input type="checkbox" name="wash" /><WashingMachine size={19} aria-hidden="true" />ซัก +1</label>
              <label className="checkbox"><input type="checkbox" name="dry" /><Wind size={19} aria-hidden="true" />อบ +1</label>
            </div>
          </fieldset>}
        <div className="field"><label htmlFor="service-reference">เลขอ้างอิงบริการ (ถ้ามี)</label>
          <input id="service-reference" name="reference" maxLength={60} /></div>
        <div className="staff-transaction-action"><button className="button point-submit" type="submit"
          disabled={missingPoints > 0}>{reward ? "แลก" + reward.name : "ให้แต้ม"}</button></div>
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
