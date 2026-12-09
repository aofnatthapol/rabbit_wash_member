import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { pointKinds, pointRequest, REWARD_COST, REWARD_NAME, type PointEntry, type PointRequest } from "../shared/points";
import { ApiError, json, request, requestWithStatus } from "./api";

type Member = { id: string; memberCode: string; points: number; active: number };
type Page<Row, Cursor = string> = { items: Row[]; nextCursor: Cursor | null };
type Dashboard = { members: number; contact: string };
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

export function BackOffice({ admin, accounts }: { admin: boolean; accounts: ReactNode }) {
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [summaryError, setSummaryError] = useState("");
  const [selected, setSelected] = useState("");
  const [area, setArea] = useState<"members" | "settings">("members");
  const [accountsVersion, setAccountsVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void request<Dashboard>("/api/staff/dashboard", { signal: controller.signal }).then(setDashboard)
      .catch((error: unknown) => { if (!controller.signal.aborted) setSummaryError(errorMessage(error)); });
    return () => controller.abort();
  }, []);
  const [copyStatus, setCopyStatus] = useState("");
  async function copy(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, location.origin).href);
      setCopyStatus("คัดลอกลิงก์แล้ว");
    } catch {
      setCopyStatus("คัดลอกไม่ได้ ใช้ลิงก์ด้านล่างแทนได้");
    }
  }
  return (
    <div className="admin-stack">
      <section className="card overview">
        <div><h2>ภาพรวมร้าน</h2>
          {dashboard ? <p>สมาชิกทั้งหมด <strong>{dashboard.members.toLocaleString("th-TH")}</strong> คน</p>
            : <p role={summaryError ? "alert" : "status"}>{summaryError || "กำลังโหลดข้อมูลร้าน…"}</p>}
        </div>
        <div>
          <h2>ลิงก์สำหรับสมาชิก</h2>
          <div className="actions">
            <a href="/signup">สมัครสมาชิก</a><button className="button secondary" type="button" onClick={() => void copy("/signup")}>คัดลอกลิงก์สมัคร</button>
            <a href="/member">หน้าสมาชิก</a><button className="button secondary" type="button" onClick={() => void copy("/member")}>คัดลอกลิงก์หน้าสมาชิก</button>
          </div>
          {copyStatus && <p role="status">{copyStatus}</p>}
        </div>
      </section>
      {admin && <nav className="actions" aria-label="เมนูหลังบ้าน">
        <button className="button" type="button" aria-pressed={area === "members"} onClick={() => setArea("members")}>สมาชิกและแต้ม</button>
        <button className="button" type="button" aria-pressed={area === "settings"} onClick={() => setArea("settings")}>บัญชีและตั้งค่าร้าน</button>
      </nav>}
      {area === "members" ? <div className="loyalty-layout">
        <Directory onSelect={setSelected} />
        {selected && <MemberPoints key={selected} code={selected} admin={admin} />}
      </div> : <>
        <AdminSetup contact={dashboard?.contact ?? ""} setContact={(contact) => setDashboard((current) => current && ({ ...current, contact }))}
          onStaffCreated={() => setAccountsVersion((value) => value + 1)} />
        <div key={accountsVersion}>{accounts}</div>
      </>}
    </div>
  );
}

function Directory({ onSelect }: { onSelect: (code: string) => void }) {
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
    <h2>รายชื่อสมาชิก</h2>
    <form onSubmit={submit}><fieldset disabled={pending}>
      <div className="field"><label htmlFor="directory-query">รหัสสมาชิก เบอร์โทร หรืออีเมล</label>
        <input id="directory-query" value={q} onChange={(event) => setQ(event.target.value)} maxLength={254} />
      </div>
      <button className="button" type="submit">ค้นหา</button>
    </fieldset></form>
    {failure && <p role="alert" className="notice error">{failure}</p>}
    {!page && !failure && <p role="status">กำลังโหลดสมาชิก…</p>}
    {page?.items.length === 0 && <p className="notice">ไม่พบสมาชิก</p>}
    <ul className="account-list">{page?.items.map((member) =>
      <li key={member.id}><span>{member.memberCode}<small>{member.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</small></span>
        <button className="button secondary" type="button" onClick={() => onSelect(member.memberCode)} aria-label={"เปิดสมาชิก " + member.memberCode}>เปิด</button>
      </li>)}</ul>
    {page?.nextCursor && <button className="button secondary" type="button" disabled={pending}
      onClick={() => { if (page.nextCursor) void more(page.nextCursor); }}>แสดงสมาชิกเพิ่มเติม</button>}
  </section>;
}

function MemberPoints({ code, admin }: { code: string; admin: boolean }) {
  const path = "/api/staff/loyalty/" + code;
  const [member, setMember] = useState<Member>();
  const [history, setHistory] = useState<Page<PointEntry, number>>();
  const [kind, setKind] = useState("");
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<Draft>();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [loadingError, setLoadingError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const historyPath = path + "/history?" + new URLSearchParams(kind ? { kind } : {});

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([request<Member>(path, { signal: controller.signal }),
      request<Page<PointEntry, number>>(historyPath, { signal: controller.signal })])
      .then(([details, page]) => { setMember(details); setHistory(page); setLoadingError(""); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadingError(errorMessage(error)); });
    return () => controller.abort();
  }, [path, historyPath, revision]);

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
    <h2>{code}</h2>
    {message && <p className="notice" role="status">{message}</p>}
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {loadingError && <p className="notice error" role="alert">{loadingError}</p>}
    {!member && !loadingError && <p role="status">กำลังโหลดยอดแต้ม…</p>}
    {member && <>
      <p className="points-value"><strong>{member.points.toLocaleString("th-TH")}</strong> แต้ม · {member.active ? "ใช้งานอยู่" : "ปิดบัญชี"}</p>
      {draft ? <div className="notice" role="group" aria-label="ยืนยันรายการแต้ม">
        <h3>ยืนยัน{labels[draft.kind]}</h3>
        {draft.kind === "redeem" && <p>{REWARD_NAME} ที่ร้านครั้งนี้ · ก่อนแลก {draft.expectedBalance} แต้ม · หลังแลก {draft.expectedBalance - REWARD_COST} แต้ม</p>}
        {draft.kind === "earn" && <p>{[draft.wash && "ซัก", draft.dry && "อบ"].filter(Boolean).join(" และ ")} · เพิ่ม {Number(draft.wash) + Number(draft.dry)} แต้ม</p>}
        {draft.kind === "adjust" && <p>เปลี่ยน {draft.delta} แต้ม · {draft.reason}</p>}
        {draft.kind === "reverse" && <p>รายการ {draft.transactionId} · {draft.reason}</p>}
        <div className="actions"><button type="button" className="button" disabled={pending} onClick={() => void apply()}>{pending ? "กำลังบันทึก…" : "ยืนยันรายการ"}</button>
          <button type="button" className="button secondary" disabled={pending} onClick={() => setDraft(undefined)}>ยกเลิก</button></div>
      </div> : <PointForms member={member} admin={admin} disabled={pending || !!loadingError} confirm={confirm} />}
      <div className="history-heading"><h3>ประวัติรายการแต้ม</h3>
        <label>ประเภท <select value={kind} disabled={pending} onChange={(event) => { setHistory(undefined); setKind(event.target.value); }}>
          <option value="">ทั้งหมด</option>{pointKinds.map((value) => <option key={value} value={value}>{labels[value]}</option>)}
        </select></label></div>
      {!history && !loadingError && <p role="status">กำลังโหลดประวัติ…</p>}
      {history?.items.length === 0 && <p>ยังไม่มีรายการแต้มตามตัวกรองนี้</p>}
      <ul className="account-list point-history">{history?.items.map((entry) => <li key={entry.id}>
        <div><strong>{labels[entry.kind]}{entry.rewardName ? " · " + entry.rewardName : entry.service ? " · " + services[entry.service] : ""}</strong>
          <small>{timestamp.format(new Date(entry.createdAt))} · {entry.actor}</small>
          <small>ยอดหลังรายการ {entry.balanceAfter} แต้ม{entry.serviceRef ? " · อ้างอิง " + entry.serviceRef : ""}{entry.reversesId ? " · กลับรายการ " + entry.reversesId : ""}</small>
          {entry.reason && <small>เหตุผล {entry.reason}</small>}
          {!!entry.reversed && <small>กลับรายการแล้ว</small>}
          {admin && !entry.reversed && entry.kind !== "reverse" && !draft &&
            <form className="actions reverse-form" onSubmit={(event) => {
              event.preventDefault();
              confirm({ kind: "reverse", transactionId: entry.id, reason: String(new FormData(event.currentTarget).get("reason")) });
            }}>
              <label>เหตุผลกลับรายการ <input name="reason" required maxLength={200} /></label>
              <button className="button secondary" disabled={pending} type="submit">กลับรายการ</button>
            </form>}
        </div><strong>{entry.delta > 0 ? "+" : ""}{entry.delta}</strong>
      </li>)}</ul>
      {history?.nextCursor && <button className="button secondary" disabled={pending} type="button"
        onClick={() => { if (history.nextCursor) void more(history.nextCursor); }}>แสดงประวัติเพิ่มเติม</button>}
    </>}
  </section>;
}

function PointForms({ member, admin, disabled, confirm }: { member: Member; admin: boolean; disabled: boolean; confirm: (draft: Draft) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const serviceRef = String(data.get("reference") ?? "").trim() || undefined;
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "redeem") {
      confirm({ kind: "redeem", expectedBalance: member.points, serviceRef });
    } else confirm({ kind: "earn", wash: data.has("wash"), dry: data.has("dry"), serviceRef });
  }
  return <div className="point-forms">
    <form onSubmit={submit}><fieldset disabled={disabled || !member.active}>
      <div className="field"><label htmlFor="service-reference">เลขอ้างอิงบริการ (ถ้ามี)</label>
        <input id="service-reference" name="reference" maxLength={60} /></div>
      <p>เลือกเฉพาะบริการที่ชำระเงิน ซักฟรีจากรางวัลไม่ได้แต้ม</p>
      <div className="actions"><label className="checkbox"><input type="checkbox" name="wash" />ซัก +1</label>
        <label className="checkbox"><input type="checkbox" name="dry" />อบ +1</label></div>
      <div className="actions"><button className="button" type="submit" value="earn">รับแต้ม</button>
        <button className="button secondary" type="submit" value="redeem" disabled={member.points < REWARD_COST}>แลก{REWARD_NAME} · {REWARD_COST} แต้ม</button></div>
    </fieldset></form>
    {admin && <details><summary>ปรับแต้ม</summary><form onSubmit={(event) => {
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

function AdminSetup({ contact, setContact, onStaffCreated }: {
  contact: string; setContact: (contact: string) => void; onStaffCreated: () => void;
}) {
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>, shop: boolean) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setPending(true); setMessage(""); setFailure("");
    try {
      if (shop) {
        const saved = await request<{ contact: string }>("/api/admin/shop", json("PATCH", data));
        setContact(saved.contact);
      } else {
        await request("/api/admin/staff", json("POST", data));
        form.reset();
        onStaffCreated();
      }
      setMessage(shop ? "บันทึกช่องทางติดต่อแล้ว" : "สร้างบัญชีพนักงานแล้ว");
    } catch (error) { setFailure(errorMessage(error)); }
    finally { setPending(false); }
  }
  return <section className="card">
    {failure && <p className="notice error" role="alert">{failure}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    <div className="portal-grid">
      <form onSubmit={(event) => void save(event, false)}><fieldset disabled={pending}>
        <h2>สร้างบัญชีพนักงาน</h2>
        <div className="field"><label htmlFor="staff-name">ชื่อพนักงาน</label><input id="staff-name" name="name" required maxLength={80} /></div>
        <div className="field"><label htmlFor="staff-email">อีเมลพนักงาน</label><input id="staff-email" name="email" type="email" required /></div>
        <div className="field"><label htmlFor="staff-password">รหัสผ่านพนักงาน</label><input id="staff-password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></div>
        <button className="button" type="submit">สร้างพนักงาน</button>
      </fieldset></form>
      <form onSubmit={(event) => void save(event, true)}><fieldset disabled={pending}>
        <h2>ข้อมูลร้าน</h2>
        <div className="field"><label htmlFor="shop-contact">ช่องทางติดต่อที่ให้สมาชิกเห็น</label>
          <textarea id="shop-contact" name="contact" key={contact} defaultValue={contact} rows={3} maxLength={300} /></div>
        <button className="button" type="submit">บันทึกข้อมูลร้าน</button>
      </fieldset></form>
    </div>
  </section>;
}
