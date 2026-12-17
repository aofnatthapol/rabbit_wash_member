import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, SlidersHorizontal } from "lucide-react";
import { appointmentDetails, appointmentLabels, formatJobNumber, jobNumberSearch, nextAppointmentStatus, queueViews, type Appointment, type AppointmentEvent, type AppointmentStatus, type QueueView } from "../shared/appointments";
import { ApiError, json, request } from "./api";

export const jobsPath = "/dashboard/jobs";
const api = "/api/shop/appointments";
type Queue = { asOf: string; items: Appointment[]; nextOffset: number | null };
type Detail = { appointment: Appointment; events: AppointmentEvent[] };
const thaiTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const dayFormat = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Bangkok" });
function localInput(date?: string | null) {
  return date ? new Date(Date.parse(date) + 7 * 60 * 60_000).toISOString().slice(0, 16) : "";
}
function fromInput(value: string) {
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) && Number.isFinite(Date.parse(value + "+07:00"))
    ? new Date(value + "+07:00").toISOString() : "";
}
const format = (date: string) => thaiTime.format(new Date(date));
const day = (date: string) => dayFormat.format(new Date(date));
const isClosed = ({ status }: Appointment) => status === "completed" || status === "cancelled";
function queuePath(view: QueueView, number?: string) {
  if (number) return `${jobsPath}?number=${encodeURIComponent(number)}`;
  return view === "active" ? jobsPath : `${jobsPath}?view=${view}`;
}
function detailPath(id: string, view: QueueView = "active", number?: string) {
  const params = new URLSearchParams({ job: id });
  if (number) params.set("number", number);
  else if (view !== "active") params.set("view", view);
  return `${jobsPath}?${params}`;
}

export function Appointments({ admin }: { admin: boolean }) {
  const query = new URLSearchParams(location.search);
  const view = queueViews.find((option) => option === query.get("view")) ?? "active";
  const searched = jobNumberSearch.safeParse(query.get("number"));
  const number = searched.success ? formatJobNumber(searched.data) : undefined;
  const id = query.get("job");
  if (id) return <AppointmentDetail id={id} admin={admin} back={queuePath(view, number)} />;
  if (admin && query.has("new")) return <AppointmentForm />;
  return <AppointmentQueue admin={admin} view={view} number={number} />;
}

function appointmentSlots(rows: Appointment[]) {
  return rows.flatMap((job) => [
    ...(job.status === "scheduled" ? [{ job, type: "รับผ้า", at: job.pickupAt }] : []),
    { job, type: "ส่งคืน", at: job.returnAt },
  ]).sort((a, b) => (a.at ?? "9999").localeCompare(b.at ?? "9999"));
}

function AppointmentQueue({ admin, view, number }: { admin: boolean; view: QueueView; number?: string }) {
  const [queue, setQueue] = useState<Queue>();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const url = api + "?view=" + view + (number ? "&number=" + encodeURIComponent(number) : "");
  useEffect(() => {
    const controller = new AbortController();
    void request<Queue>(url, { signal: controller.signal }).then(setQueue).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [url]);
  async function more(offset: number) {
    setPending(true);
    setError(false);
    try {
      const next = await request<Queue>(url + "&offset=" + offset);
      setQueue((current) => ({ ...next, items: [...(current?.items ?? []), ...next.items] }));
    } catch { setError(true); }
    finally { setPending(false); }
  }
  const now = queue?.asOf ?? new Date().toISOString();
  const slots = appointmentSlots(queue?.items ?? []);
  const filters = [
    { value: "active", label: admin ? "งานทั้งหมด" : "งานของฉัน" },
    { value: "today", label: "วันนี้" }, { value: "overdue", label: "เลยเวลานัด" },
    ...(admin ? [{ value: "unassigned" as const, label: "ยังไม่มอบหมาย" }] : []), { value: "archived", label: "ปิดงานแล้ว" },
  ] satisfies { value: QueueView; label: string }[];
  const filterLabel = number || filters.find((filter) => filter.value === view)?.label || "งานทั้งหมด";
  const listByJob = !!number || view === "archived" || view === "unassigned";
  const groups = [
    { view: "overdue", label: "เลยเวลานัด", slots: slots.filter(({ at }) => at && at < now) },
    { view: "today", label: "วันนี้", slots: slots.filter(({ at }) => at && at >= now && day(at) === day(now)) },
    { view: "upcoming", label: "นัดถัดไป", slots: slots.filter(({ at }) => at && day(at) > day(now)) },
    { view: "unscheduled", label: "รอนัดส่งคืน", slots: slots.filter(({ at }) => !at) },
  ].filter((group) => view === "active" || view === group.view);
  return <div className="admin-stack">
    <div className="job-section-heading job-queue-bar">
      <QueueFilters filters={filters} filterLabel={filterLabel} view={view} number={number} />
      {admin && <a className="button" href={jobsPath + "?new=1"}>สร้างนัดหมาย</a>}
    </div>
    {error && <p role="alert" className="notice error">โหลดคิวงานไม่สำเร็จ <a href={location.href}>ลองอีกครั้ง</a></p>}
    {!queue && !error && <p role="status">กำลังโหลดคิวงาน…</p>}
    {queue?.items.length === 0 && <p className="card">{number ? "ไม่พบเลขงานนี้ในคิวของคุณ" : view === "active" ? "ยังไม่มีงานในคิว" : "ไม่มีงานในตัวกรองนี้"}</p>}
    {listByJob ? !!queue?.items.length && <JobList>{queue.items.map((job) => <JobRow key={job.id} job={job} href={detailPath(job.id, view, number)} />)}</JobList> :
      groups.filter((group) => group.slots.length).map((group) => <section key={group.label}>
        <h2>{group.label}</h2><JobList>{group.slots.map(({ job, type, at }) => <JobRow key={job.id + type} job={job} href={detailPath(job.id, view)} type={type} at={at} />)}</JobList>
      </section>)}
    {queue?.nextOffset != null && <button className="button secondary" type="button" disabled={pending}
      onClick={() => void more(queue.nextOffset!)}>แสดงงานเพิ่มเติม</button>}
  </div>;
}

function QueueFilters({ filters, filterLabel, view, number }: {
  filters: { value: QueueView; label: string }[]; filterLabel: string; view: QueueView; number?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(false);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = jobNumberSearch.safeParse(new FormData(event.currentTarget).get("number"));
    if (!parsed.success) { setError(true); return; }
    location.assign(queuePath("active", formatJobNumber(parsed.data)));
  }
  return <>
    <button type="button" className="button secondary job-filter-trigger" aria-haspopup="dialog" aria-label={`ตัวกรอง: ${filterLabel}`}
      onClick={() => dialog.current?.showModal()}><SlidersHorizontal size={17} aria-hidden="true" /><span>{filterLabel}</span></button>
    <dialog ref={dialog} className="app-dialog" aria-labelledby="job-filter-heading">
      <div className="app-dialog-header"><h2 id="job-filter-heading">ตัวกรองคิวงาน</h2>
        <form method="dialog"><button type="submit" className="button secondary">ปิด</button></form>
      </div>
      <div className="app-dialog-body job-filter-body">
        <form onSubmit={search}>
          <label className="field">เลขงาน<input name="number" inputMode="numeric" autoComplete="off" maxLength={19}
            defaultValue={number} onChange={() => setError(false)} aria-invalid={error} required /></label>
          {error && <p className="field-error" role="alert">กรอกเลขงานให้ถูกต้อง</p>}
          <button className="button wide" type="submit">ค้นหาเลขงาน</button>
        </form>
        <nav className="job-filter-options" aria-label="มุมมองคิวงาน">
          {filters.map(({ value, label }) => <a key={value} href={queuePath(value)} aria-current={!number && view === value ? "page" : undefined}>
            {label}{!number && view === value && <Check size={18} aria-hidden="true" />}
          </a>)}
        </nav>
      </div>
    </dialog>
  </>;
}

function JobList({ children }: { children: ReactNode }) {
  return <div className="job-list-panel">
    <div className="job-list-columns" aria-hidden="true"><span>เลขงาน</span><span>ลูกค้าและบริการ</span><span>นัดหมาย</span><span>สถานะ</span></div>
    <ul className="job-list">{children}</ul>
  </div>;
}

function JobRow({ job, href, type, at }: { job: Appointment; href: string; type?: string; at?: string | null }) {
  const showPickup = job.status === "scheduled" || (isClosed(job) && !job.returnAt);
  const slotType = type ?? (showPickup ? "รับผ้า" : "ส่งคืน");
  const slotAt = type ? at : showPickup ? job.pickupAt : job.returnAt;
  return <li><a className="app-action-card job-row" href={href}>
    <span className="job-number">{formatJobNumber(job.jobNumber)}</span>
    <span className="job-row-customer"><strong>{job.customerName}</strong><small>{job.service} · {job.assigneeName || "ยังไม่ได้มอบหมาย"}</small></span>
    <span className="job-row-slot"><strong>{slotType}</strong><small>{slotAt ? format(slotAt) : "ยังไม่ได้นัด"}</small></span>
    <span className="job-row-status"><strong className="status-pill">{appointmentLabels[job.status]}</strong></span>
  </a></li>;
}

function AppointmentDetail({ id, admin, back }: { id: string; admin: boolean; back: string }) {
  const [detail, setDetail] = useState<Detail>();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const path = api + "/" + encodeURIComponent(id);
  useEffect(() => {
    const controller = new AbortController();
    void request<Detail>(path, { signal: controller.signal }).then(setDetail).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof ApiError && reason.status === 404 ? "ไม่พบงานนี้ในคิวของคุณ" : "โหลดงานไม่สำเร็จ");
    });
    return () => controller.abort();
  }, [path]);
  async function change(status: AppointmentStatus, version: number) {
    if (status === "cancelled" && !window.confirm("ยกเลิกนัดหมายนี้หรือไม่?")) return;
    setPending(true);
    setError("");
    try {
      await request(path + "/status", json("PATCH", { status, version }));
      setDetail(await request<Detail>(path));
    } catch { setError("อัปเดตสถานะไม่สำเร็จ กรุณาโหลดงานใหม่เพื่อตรวจสถานะล่าสุด"); }
    finally { setPending(false); }
  }
  const job = detail?.appointment;
  const next = job && !isClosed(job) ? nextAppointmentStatus[job.status as keyof typeof nextAppointmentStatus] : undefined;
  return <div className="admin-stack">
    <a className="settings-back job-back" href={back}>กลับไปคิวงาน</a>
    {error && <p className="notice error" role="alert">{error}</p>}
    {!job && !error && <p role="status">กำลังโหลดใบงาน…</p>}
    {job && (editing ? <AppointmentForm job={job} onCancel={() => setEditing(false)} /> : <div className="job-detail-layout">
      <section className="card">
        <div className="job-section-heading"><span className="job-number">{formatJobNumber(job.jobNumber)}</span>
          <span className="status-pill active">{appointmentLabels[job.status]}</span></div>
        <h2>{job.customerName}</h2>
        <p>{job.service} · {job.handoff === "shop" ? "รับผ้าที่ร้าน" : "ไปรับผ้า"}</p>
        <dl className="job-detail-grid">
          <div><dt>นัดรับ</dt><dd>{format(job.pickupAt)}</dd></div>
          <div><dt>นัดส่งคืน</dt><dd>{job.returnAt ? format(job.returnAt) : "ยังไม่ได้นัด"}</dd></div>
          <div><dt>ผู้รับผิดชอบ</dt><dd>{job.assigneeName || "ยังไม่ได้มอบหมาย"}</dd></div>
          {job.memberCode && <div><dt>รหัสสมาชิก</dt><dd>{job.memberCode}</dd></div>}
          {job.location && <div><dt>จุดนัดหรือหมายเหตุ</dt><dd className="shop-contact">{job.location}</dd></div>}
        </dl>
        <div className="actions">
          {next && <button className="button" type="button" disabled={pending} onClick={() => void change(next, job.version)}>{appointmentLabels[next]}</button>}
          <a className="button secondary" href={"tel:" + job.phone}>โทร {job.phone}</a>
          {job.location && job.handoff === "pickup" && <a className="button secondary" href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(job.location)} target="_blank" rel="noreferrer">เปิดแผนที่</a>}
          {admin && !isClosed(job) && <><button className="button secondary" type="button" disabled={pending} onClick={() => setEditing(true)}>แก้ไขนัด</button>
            <button className="button secondary" type="button" disabled={pending} onClick={() => void change("cancelled", job.version)}>ยกเลิกงาน</button></>}
        </div>
      </section>
      <section className="card job-timeline"><h2>ประวัติใบงาน</h2><ul className="job-events">
        {detail.events.map((event) => <li key={event.version}>
          <strong>{appointmentLabels[event.status]}</strong> · {event.actorName}<small>{format(event.recordedAt)} · นัดรับ {format(event.pickupAt)}{event.returnAt ? ` · นัดส่ง ${format(event.returnAt)}` : ""}{event.assigneeName ? ` · ${event.assigneeName}` : ""}</small>
        </li>)}
      </ul></section>
    </div>)}
  </div>;
}

function AppointmentForm({ job, onCancel }: { job?: Appointment; onCancel?: () => void }) {
  const draftId = useRef("");
  const [team, setTeam] = useState<{ id: string; name: string }[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [handoff, setHandoff] = useState(job?.handoff ?? "pickup");
  useEffect(() => {
    const controller = new AbortController();
    void request<{ items: { id: string; name: string }[] }>("/api/shop/appointment-team", { signal: controller.signal })
      .then(({ items }) => setTeam(items)).catch(() => { if (!controller.signal.aborted) setError("โหลดรายชื่อพนักงานไม่สำเร็จ"); });
    return () => controller.abort();
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const parsed = appointmentDetails.safeParse({ customerName: value("name"), phone: value("phone"),
      memberCode: value("member") || null, service: value("service"), handoff, location: value("location"),
      pickupAt: fromInput(value("pickup")), returnAt: value("return") ? fromInput(value("return")) : null,
      assigneeId: value("assignee") || null });
    if (!parsed.success) { setError("ตรวจชื่อ เบอร์โทร จุดนัด และเวลา โดยเวลาส่งคืนต้องไม่ก่อนเวลารับผ้า"); return; }
    draftId.current ||= crypto.randomUUID();
    setPending(true);
    setError("");
    try {
      const saved = await request<{ id: string }>(job ? api + "/" + job.id : api, job
        ? json("PATCH", { version: job.version, details: parsed.data }) : json("POST", { id: draftId.current, details: parsed.data }));
      location.replace(detailPath(saved.id));
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 409
        ? "บันทึกไม่ได้ กรุณาตรวจรหัสสมาชิก ผู้รับผิดชอบ หรือโหลดใบงานล่าสุด" : "บันทึกนัดไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally { setPending(false); }
  }
  return <form className="job-form" onSubmit={save}>
    {job && <h2>แก้ไขนัดหมาย</h2>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <fieldset className="job-form-layout" disabled={pending}>
      <section className="card job-form-section" aria-labelledby="job-customer-heading">
        <h2 id="job-customer-heading">ข้อมูลลูกค้า</h2>
        <div className="job-form-grid">
        <label className="field">ชื่อลูกค้า<input name="name" required maxLength={100} defaultValue={job?.customerName} /></label>
        <label className="field">เบอร์โทร<input name="phone" type="tel" required defaultValue={job?.phone} /></label>
        <label className="field">รหัสสมาชิก (ถ้ามี)<input name="member" autoCapitalize="characters" defaultValue={job?.memberCode ?? new URLSearchParams(location.search).get("member") ?? ""} /></label>
        <label className="field">บริการ<input name="service" required maxLength={120} defaultValue={job?.service} /></label>
        </div>
      </section>
      <section className="card job-form-section" aria-labelledby="job-schedule-heading">
        <h2 id="job-schedule-heading">กำหนดนัดหมาย</h2>
        <div className="job-form-grid">
        <label className="field">วิธีรับผ้า<select value={handoff} onChange={(event) => setHandoff(event.target.value === "shop" ? "shop" : "pickup")}>
          <option value="pickup">ไปรับผ้า</option><option value="shop">รับผ้าที่ร้าน</option>
        </select></label>
        <label className="field">ผู้รับผิดชอบ<select name="assignee" disabled={!team} defaultValue={job?.assigneeId ?? ""} key={String(!!team)}>
          <option value="">ยังไม่มอบหมาย</option>
          {job?.assigneeId && !team?.some(({ id }) => id === job.assigneeId) && <option value={job.assigneeId}>{job.assigneeName}</option>}
          {team?.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </select></label>
        <label className="field">นัดรับ (เวลาไทย)<input type="datetime-local" name="pickup" required defaultValue={localInput(job?.pickupAt) || localInput(new Date().toISOString())} /></label>
        <label className="field">นัดส่งคืน (ถ้ามี)<input type="datetime-local" name="return" defaultValue={localInput(job?.returnAt)} /></label>
        </div>
        <label className="field job-location-field">จุดนัดหรือหมายเหตุ<textarea name="location" required={handoff === "pickup"} maxLength={300} defaultValue={job?.location} /></label>
      </section>
      <div className="actions job-form-actions"><button className="button" disabled={!team} type="submit">{pending ? "กำลังบันทึก…" : "บันทึกนัด"}</button>
        {onCancel && <button className="button secondary" type="button" onClick={onCancel}>ยกเลิกการแก้ไข</button>}
      </div>
    </fieldset>
  </form>;
}
