import { useEffect, useRef, useState, type FormEvent } from "react";
import { Upload } from "lucide-react";
import { claimReview, claimServiceLabels, claimStatusLabels, machineFields, machineNumberPattern, slipMaxBytes, slipMimeTypes, slipRetentionMs, slipSourceMaxBytes,
  type Machine, type PointClaim, type ReviewClaim } from "../shared/point-claims";
import { ApiError, json, request } from "./api";
import { claimFormPath, claimHistoryPath } from "./portal-routes";
import { TimePicker } from "./ui/time-picker";
import { ServicePicker } from "./ui/service-picker";
const machineApi = "/api/admin/claim-machines";
const memberApi = "/api/member/point-claims";
const reviewApi = "/api/shop/point-claims";
const bangkokOffset = 7 * 3_600_000;
const dateTime = (value: string) => {
  const [isoDate, clock] = new Date(Date.parse(value) + bangkokOffset).toISOString().slice(0, 16).split("T");
  return `${isoDate.split("-").reverse().join("/")} ${clock}`;
};
function formatDateInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/");
}
function parseBangkokTime(date: string, clock: string) {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) return undefined;
  const local = date.split("/").reverse().join("-") + "T" + clock;
  const used = Date.parse(local + "+07:00");
  if (!Number.isFinite(used) || new Date(used + bangkokOffset).toISOString().slice(0, 16) !== local) return undefined;
  return used;
}
type Page<T> = { items: T[]; nextOffset: number | null };
const serviceOptions = ["wash", "dry"] as const;
const statusOptions = ["pending", "approved", "needs_info"] as const;

async function prepareSlip(file: File) {
  if (file.size <= slipMaxBytes) return file;
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("image_processing_unavailable");
    for (const [maxSide, quality] of [[1800, .84], [1600, .76], [1400, .70], [1100, .65]]) {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= slipMaxBytes) return new File([blob], "slip.jpg", { type: "image/jpeg" });
    }
    throw new Error("image_too_large");
  } finally { image.close(); }
}

function describeError(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "invalid_claim": return "ตรวจวันที่ เวลา และหมายเลขเครื่องอีกครั้ง เวลาใช้งานต้องไม่อยู่ในอนาคต";
      case "invalid_slip": case "request_too_large": return "กรุณาแนบไฟล์สลิป JPG, PNG หรือ WebP ใหม่";
      case "slip_storage_full": return "พื้นที่เก็บสลิปเต็มชั่วคราว กรุณาติดต่อร้าน";
      case "machine_unavailable": return "ไม่พบเครื่องที่เปิดรับคำขอสำหรับบริการนี้ กรุณาตรวจหมายเลขเครื่องและประเภทบริการ";
      case "claim_not_submitted": return "ส่งคำขอไม่ได้ สลิปนี้อาจถูกใช้แล้ว กรุณาตรวจในประวัติคำขอหรือติดต่อร้าน";
      case "review_unavailable": return "บันทึกไม่ได้ คำขออาจถูกตรวจแล้ว เลขธุรกรรมถูกใช้แล้ว หรือบัญชีสมาชิกถูกปิด";
      case "claim_not_pending": return "คำขอนี้ถูกตรวจแล้ว กรุณาโหลดหน้าใหม่";
      case "slip_unavailable": return "เปิดสลิปไม่ได้ กรุณาขอข้อมูลเพิ่มเติมจากสมาชิก";
      case "try_again_later": return "มีการส่งคำขอหลายครั้ง กรุณารอสักครู่แล้วลองใหม่";
    }
    if (error.status === 403) return "บัญชีนี้ไม่มีสิทธิ์ทำรายการ";
    if (error.status === 401) return "เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง";
  }
  return "ระบบบันทึกหรือโหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง";
}

export function ClaimForm() {
  const [slip, setSlip] = useState<File>();
  const [clock, setClock] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const draftId = useRef("");
  const today = dateTime(new Date().toISOString()).split(" ")[0];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    if (!slip) {
      setError("กรุณาแนบสลิปการโอน");
      return;
    }
    const date = String(form.get("date") ?? "");
    const used = parseBangkokTime(date, clock);
    if (used === undefined || used > Date.now() + 5 * 60_000) {
      setError("ตรวจวันที่และเวลาใช้งานอีกครั้ง");
      return;
    }
    draftId.current ||= crypto.randomUUID();
    form.set("id", draftId.current);
    form.set("usedAt", new Date(used).toISOString());
    form.set("slip", slip);
    form.delete("date");
    setPending(true);
    setError("");
    try {
      await request(memberApi, { method: "POST", body: form });
      location.replace(claimHistoryPath + "&sent=1");
    } catch (reason) { setError(describeError(reason)); }
    finally { setPending(false); }
  }
  return <form className="card portal-form-page claim-entry" onSubmit={submit}>
    <p className="notice">ปัจจุบันรองรับการโอนชำระ เท่านั้น</p>
    {error && <p className="notice error" role="alert">{error}</p>}
    <fieldset className="claim-entry-layout" disabled={pending}>
      <div className="claim-entry-fields">
      <div className="job-form-grid">
        <label className="field">วันที่ใช้งาน<input type="text" name="date" inputMode="numeric" required
          defaultValue={today} placeholder="DD/MM/YYYY" maxLength={10} pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}"
          onChange={(event) => { event.currentTarget.value = formatDateInput(event.currentTarget.value); }} /></label>
        <TimePicker value={clock} onChange={setClock} />
      </div>
      <ServicePicker mode="claim" />
      <label className="field">หมายเลขเครื่อง<input type="text" name="number" inputMode="numeric" required
        pattern={machineNumberPattern} maxLength={20} /></label>
      </div>
      <div className="claim-entry-attachment">
        <SlipAttachment file={slip} onChange={setSlip} />
        <div className="claim-form-actions"><button className="button" disabled={!slip} type="submit">{pending ? "กำลังส่ง…" : "ส่งคำขอแต้ม"}</button></div>
      </div>
    </fieldset>
  </form>;
}

function SlipAttachment({ file, onChange }: { file?: File; onChange: (value: File | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return <div className="field">
    <span>สลิปการโอน (ต้องแนบ)</span>
    <input ref={input} type="file" name="slip" accept={slipMimeTypes.join(",")} hidden onChange={async (event) => {
      const selected = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!selected) return;
      if (!selected.size || selected.size > slipSourceMaxBytes || !slipMimeTypes.some((type) => type === selected.type)) {
        setError("เลือก JPG, PNG หรือ WebP ไม่เกิน 10 MB");
        return;
      }
      setError("");
      setPreparing(true);
      onChange(undefined);
      try { onChange(await prepareSlip(selected)); }
      catch { setError("เตรียมรูปไม่ได้ กรุณาเลือกสลิปที่เล็กลงและอ่านได้ชัด"); }
      finally { setPreparing(false); }
    }} />
    {!file ? <button type="button" ref={pick} className="claim-upload-target" disabled={preparing} onClick={() => input.current?.click()}>
      <span className="app-icon"><Upload size={20} aria-hidden="true" /></span>
      <span><strong>{preparing ? "กำลังเตรียมรูป…" : "แนบสลิป"}</strong><small>JPG, PNG หรือ WebP ไม่เกิน 10 MB</small></span>
    </button> : <div className="claim-upload-preview">
      {preview?.file === file && <img src={preview.url} alt="ตัวอย่างสลิปที่แนบ" />}
      <div className="claim-upload-details"><p title={file.name}>{file.name}</p>
        <div className="actions">
          <button type="button" className="button secondary" onClick={() => input.current?.click()}>เปลี่ยนสลิป</button>
          <button type="button" className="claim-remove-slip" onClick={() => {
            onChange(undefined);
            setError("");
            requestAnimationFrame(() => pick.current?.focus());
          }}>ลบ</button>
        </div>
      </div>
    </div>}
    {error && <small className="field-error" role="alert">{error}</small>}
  </div>;
}

export function ClaimHistory() {
  return <ClaimList<PointClaim> url={memberApi} empty="ยังไม่มีคำขอแต้ม" render={(claim) => <>
    <ClaimHeading claim={claim} />
    {claim.reviewNote && <p>{claim.reviewNote}</p>}
    {claim.status === "needs_info" && <a href={claimFormPath}>ส่งคำขอใหม่พร้อมข้อมูลที่แก้ไข</a>}
  </>} />;
}

export function ReviewClaims() {
  const [status, setStatus] = useState<PointClaim["status"]>("pending");
  return <div className="admin-stack">
    <div className="actions" role="group" aria-label="สถานะคำขอ">
      {statusOptions.map((option) => <button key={option} className="button secondary" type="button" aria-pressed={status === option}
        onClick={() => setStatus(option)}>{claimStatusLabels[option]}</button>)}
    </div>
    <ClaimList<ReviewClaim> key={status} url={reviewApi + "?status=" + status} empty="ไม่มีคำขอในสถานะนี้"
      render={(claim, refresh) => <ReviewCard claim={claim} onReviewed={(message) => refresh(message)} />} />
  </div>;
}

function ClaimList<T extends PointClaim>({ url, empty, render }: {
  url: string; empty: string; render: (claim: T, refresh: (message: string) => void) => React.ReactNode;
}) {
  const [page, setPage] = useState<Page<T>>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<Page<T>>(url, { signal: controller.signal }).then(setPage)
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(describeError(reason)); });
    return () => controller.abort();
  }, [url, reload]);
  async function more() {
    if (pending || page?.nextOffset == null) return;
    setError("");
    setPending(true);
    try {
      const next = await request<Page<T>>(url + (url.includes("?") ? "&" : "?") + "offset=" + page.nextOffset);
      setPage({ items: [...page.items, ...next.items], nextOffset: next.nextOffset });
    } catch (reason) { setError(describeError(reason)); }
    finally { setPending(false); }
  }
  return <div className="admin-stack">
    {message && <p className="notice success" role="status">{message}</p>}
    {error && <p className="notice error" role="alert">{error} <button className="button secondary" type="button" onClick={() => {
      setError(""); setReload((value) => value + 1);
    }}>ลองอีกครั้ง</button></p>}
    {!page && !error && <p role="status">กำลังโหลดคำขอ…</p>}
    {page?.items.length === 0 && <p className="card">{empty}</p>}
    {page?.items.map((item) => <section className="card claim-card" key={item.id}>{render(item, (next) => {
      setMessage(next); setPage(undefined); setReload((value) => value + 1);
    })}</section>)}
    {page?.nextOffset != null && <div><button type="button" className="button secondary" disabled={pending} onClick={() => void more()}>แสดงคำขอเพิ่มเติม</button></div>}
  </div>;
}

function ClaimHeading({ claim }: { claim: PointClaim }) {
  return <>
    <div className="job-section-heading"><h2>{claimServiceLabels[claim.service]} · เครื่อง {claim.number}</h2>
      <span className={claim.status === "approved" ? "status-pill active" : "status-pill"}>{claimStatusLabels[claim.status]}</span></div>
    <p className="text-muted"><time dateTime={claim.usedAt}>{dateTime(claim.usedAt)}</time></p>
  </>;
}

function ReviewCard({ claim, onReviewed }: { claim: ReviewClaim; onReviewed: (message: string) => void }) {
  const [action, setAction] = useState<"approve" | "needs_info">("approve");
  const [open, setOpen] = useState(false);
  const [slipReady, setSlipReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const slipUrl = `${reviewApi}/${claim.id}/slip`;
  const expired = claim.reviewedAt && Date.now() >= Date.parse(claim.reviewedAt) + slipRetentionMs;
  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (action === "approve" && !slipReady)) return;
    const form = new FormData(event.currentTarget);
    const input = claimReview.safeParse(action === "approve" ? { decision: action, reference: form.get("reference") }
      : { decision: action, note: form.get("note") });
    if (!input.success) { setError("กรุณาตรวจเลขอ้างอิงธุรกรรมหรือกรอกเหตุผล"); return; }
    setPending(true);
    setError("");
    try {
      await request(`${reviewApi}/${claim.id}`, json("PATCH", input.data));
      onReviewed(action === "approve" ? "อนุมัติและบันทึก 1 แต้มแล้ว" : "ส่งเหตุผลให้สมาชิกแล้ว");
    } catch (reason) { setError(describeError(reason)); }
    finally { setPending(false); }
  }
  return <>
    <ClaimHeading claim={claim} />
    <p>สมาชิก {claim.memberCode}</p>
    {claim.reviewNote && <p>{claim.reviewNote}</p>}
    {claim.paymentRef && <p>เลขอ้างอิง {claim.paymentRef}</p>}
    {expired ? <p className="text-muted">ครบระยะเวลาเก็บสลิปแล้ว</p> : <details className="claim-review" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{claim.status === "pending" ? "เปิดสลิปและตรวจคำขอ" : "เปิดสลิป"}</summary>
      {open && <div className={claim.status === "pending" ? "claim-review-workspace" : undefined}>
        <a href={slipUrl} target="_blank" rel="noreferrer" aria-label="เปิดภาพสลิปขนาดเต็ม"><img className="claim-slip" src={slipUrl} alt="สลิปการชำระเงิน"
          onLoad={() => setSlipReady(true)} onError={() => { setSlipReady(false); setError("เปิดสลิปไม่ได้ กรุณาขอข้อมูลเพิ่ม"); }} /></a>
        <div>
        {error && <p className="notice error" role="alert">{error}</p>}
        {claim.status === "pending" && <form onSubmit={review}>
          <fieldset disabled={pending}>
            <label className="field">ผลการตรวจ<select value={action} onChange={(event) => setAction(event.target.value === "approve" ? "approve" : "needs_info")}>
              <option value="approve">อนุมัติและให้ 1 แต้ม</option><option value="needs_info">ขอข้อมูลเพิ่มเติม</option>
            </select></label>
            {action === "approve" ? <label className="field">เลขอ้างอิงธุรกรรมที่ตรวจแล้ว<input name="reference" maxLength={60} required /></label>
              : <label className="field">เหตุผลที่ให้สมาชิกแก้ไข<textarea name="note" maxLength={200} required /></label>}
            <button className="button" type="submit" disabled={action === "approve" && !slipReady}>{pending ? "กำลังบันทึก…" : action === "approve" ? "ยืนยันและให้แต้ม" : "ส่งเหตุผลให้สมาชิก"}</button>
          </fieldset>
        </form>}
        </div>
      </div>}
    </details>}
  </>;
}

export function ClaimMachines() {
  const [items, setItems] = useState<Machine[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<{ items: Machine[] }>(machineApi, { signal: controller.signal }).then((data) => setItems(data.items))
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(describeError(reason)); });
    return () => controller.abort();
  }, []);
  async function save(machine: Machine) {
    if (pending) return false;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const saved = await request<Machine>(machineApi, json("POST", machine));
      setItems((current) => [...(current ?? []).filter((item) => item.number !== saved.number || item.service !== saved.service), saved]
        .sort((a, b) => a.number.localeCompare(b.number) || a.service.localeCompare(b.service)));
      setMessage(`${claimServiceLabels[saved.service]} · เครื่อง ${saved.number} ${saved.active ? "เปิดให้ขอแต้มแล้ว" : "ปิดรับคำขอแล้ว"}`);
      return true;
    } catch (reason) { setError(describeError(reason)); return false; }
    finally { setPending(false); }
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = machineFields.safeParse({ number: data.get("number"), service: data.get("service") });
    if (!input.success) { setError("กรุณากรอกหมายเลขเครื่องเป็นตัวเลข 1–20 หลัก"); return; }
    if (await save({ ...input.data, active: true })) form.reset();
  }

  return <div className="admin-stack portal-form-page">
    {error && <p className="notice error" role="alert">{error}</p>}
    {message && <p className="notice success" role="status">{message}</p>}
    <form className="card" onSubmit={add}><h2>เพิ่มเครื่อง</h2><fieldset disabled={pending || !items}>
      <label className="field">หมายเลขเครื่อง<input name="number" inputMode="numeric" pattern={machineNumberPattern} required maxLength={20} /></label>
      <label className="field">บริการ<select name="service">{serviceOptions.map((service) => <option value={service} key={service}>{claimServiceLabels[service]}</option>)}</select></label>
      <button className="button" type="submit">เพิ่มเครื่อง</button>
    </fieldset></form>
    {!items && !error && <p role="status">กำลังโหลดเครื่อง…</p>}
    {items?.length === 0 && <p className="card">ยังไม่มีเครื่องสำหรับขอแต้ม</p>}
    {!!items?.length && <ul className="card machine-list">{items.map((machine) => <li className="job-section-heading" key={machine.number + machine.service}>
      <span>{claimServiceLabels[machine.service]} · เครื่อง {machine.number} <span className="status-pill">{machine.active ? "เปิดอยู่" : "ปิดอยู่"}</span></span>
      <button className="button secondary" type="button" disabled={pending} onClick={() => void save({ ...machine, active: !machine.active })}>
        {machine.active ? "ปิดรับคำขอ" : "เปิดรับคำขอ"}</button>
    </li>)}</ul>}
  </div>;
}
