import { useEffect, useRef, useState, type FormEvent } from "react";
import { Gift, Pencil, Plus } from "lucide-react";
import { rewardFields, type ManagedReward } from "../../shared/points";
import { ApiError, json, request } from "../api";
import { shopLoginPath } from "../portal-routes";

const path = "/api/admin/rewards";
const number = new Intl.NumberFormat("th-TH");

function rewardError(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 401) location.replace(shopLoginPath() + "?signin=required");
    if (error.status === 403) return "บัญชีนี้ไม่มีสิทธิ์จัดการรางวัล";
    if (error.status === 409) return "รางวัลนี้เปลี่ยนแปลงแล้ว กรุณาโหลดรายการล่าสุด";
  }
  return fallback;
}

export function RewardManagement() {
  const [items, setItems] = useState<ManagedReward[]>();
  const [editing, setEditing] = useState<ManagedReward | null>();
  const [revision, setRevision] = useState(0);
  const [loadingError, setLoadingError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void request<{ items: ManagedReward[] }>(path, { signal: controller.signal })
      .then(({ items: list }) => setItems(list))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadingError(rewardError(error, "โหลดรายการรางวัลไม่สำเร็จ"));
      });
    return () => controller.abort();
  }, [revision]);

  function reload() {
    setEditing(undefined);
    setItems(undefined);
    setLoadingError("");
    setRevision((value) => value + 1);
  }

  return <div className={"reward-management" + (editing !== undefined ? " is-editing" : "")}>
    {message && <p role="status" className="notice success">{message}</p>}
    <section className="card staff-managed-reward-list" aria-labelledby="reward-list-title">
      <div className="management-heading">
        <h2 className="app-section-title" id="reward-list-title"><Gift size={20} aria-hidden="true" />รางวัลของร้าน</h2>
        {editing === undefined && <button type="button" className="button" onClick={() => { setMessage(""); setEditing(null); }}>
          <Plus size={18} aria-hidden="true" />เพิ่มรางวัล
        </button>}
      </div>
      {loadingError ? <>
        <p className="notice error" role="alert">{loadingError}</p>
        <button type="button" className="button secondary" onClick={reload}>โหลดรายการล่าสุด</button>
      </> : !items ? <p role="status">กำลังโหลดรางวัล…</p> : items.length === 0 ?
        <p className="empty-state">ยังไม่มีรางวัล</p> :
        <ul className="account-list reward-management-list">
          {items.map((item) => <li key={item.id} className={editing?.id === item.id ? "reward-being-edited" : undefined}>
            <div className="managed-reward-details">
              <strong>{item.name}</strong>
              {item.description && <small>{item.description}</small>}
              <div className="managed-reward-meta">
                <span>{number.format(item.cost)} แต้ม</span>
                <span className={item.active ? "status-pill active" : "status-pill"}>{item.active ? "เปิดให้แลก" : "ปิดการแลก"}</span>
              </div>
            </div>
            {editing === undefined && <button className="button secondary" type="button" aria-label={"แก้ไข " + item.name}
              onClick={() => { setMessage(""); setEditing(item); }}><Pencil size={16} aria-hidden="true" />แก้ไข</button>}
          </li>)}
        </ul>}
    </section>
    {editing !== undefined && <RewardEditor key={editing?.id ?? "new"} reward={editing}
      onCancel={() => setEditing(undefined)} onReload={reload}
      onSaved={(saved) => {
        setMessage(`บันทึก «${saved.name}» แล้ว · ${saved.active ? "เปิดให้แลก" : "ปิดการแลก"}`);
        reload();
      }} />}
  </div>;
}

function RewardEditor({ reward, onSaved, onCancel, onReload }: {
  reward: ManagedReward | null;
  onSaved: (reward: ManagedReward) => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const name = useRef<HTMLInputElement>(null);
  const [createId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  useEffect(() => { name.current?.focus(); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || changed) return;
    const fields = new FormData(event.currentTarget);
    const input = rewardFields.safeParse({
      name: fields.get("name"), description: fields.get("description"),
      cost: Number(fields.get("cost")), service: fields.get("service") || null, active: fields.has("active"),
    });
    if (!input.success) { setError("กรุณากรอกชื่อรางวัลและแต้มเป็นจำนวนเต็ม 1 ถึง 1,000,000"); return; }
    setPending(true);
    setError("");
    try {
      const saved = await request<ManagedReward>(reward ? path + "/" + encodeURIComponent(reward.id) : path,
        reward ? json("PATCH", { ...input.data, version: reward.version }) : json("POST", { ...input.data, id: createId }));
      onSaved(saved);
    } catch (reason) {
      setChanged(reason instanceof ApiError && reason.status === 409);
      setError(rewardError(reason, "บันทึกรางวัลไม่สำเร็จ กรุณาลองอีกครั้ง"));
    } finally { setPending(false); }
  }

  return <section className="card" aria-labelledby="reward-editor-title">
    <h2 id="reward-editor-title">{reward ? "แก้ไขรางวัล" : "เพิ่มรางวัล"}</h2>
    {error && <p className="notice error" role="alert">{error}</p>}
    <form onSubmit={(event) => void save(event)}>
      <fieldset className="reward-editor-fields" disabled={pending || changed}>
        <div className="field"><label htmlFor="reward-name">ชื่อรางวัล</label>
          <input id="reward-name" ref={name} name="name" maxLength={100} defaultValue={reward?.name} required /></div>
        <div className="field"><label htmlFor="reward-description">รายละเอียด (ถ้ามี)</label>
          <textarea id="reward-description" name="description" maxLength={240} defaultValue={reward?.description} rows={2} /></div>
        <div className="reward-editor-row">
          <div className="field"><label htmlFor="reward-cost">แต้มที่ใช้ต่อครั้ง</label>
            <input id="reward-cost" name="cost" type="number" min={1} max={1000000} step={1} defaultValue={reward?.cost} required /></div>
          <div className="field"><label htmlFor="reward-service">ประเภทบริการ</label>
            <select id="reward-service" name="service" defaultValue={reward?.service ?? ""}>
              <option value="">รางวัลทั่วไป</option><option value="wash">ซัก</option><option value="dry">อบ</option>
            </select></div>
        </div>
        <label className="checkbox reward-enabled-option"><input type="checkbox" name="active" defaultChecked={reward ? Boolean(reward.active) : true} />เปิดให้แลก</label>
      </fieldset>
      <div className="actions">
        {changed ? <button type="button" className="button" onClick={onReload}>โหลดรายการล่าสุด</button> :
          <button type="submit" className="button" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกรางวัล"}</button>}
        <button type="button" className="button secondary" disabled={pending} onClick={onCancel}>ยกเลิก</button>
      </div>
    </form>
  </section>;
}
