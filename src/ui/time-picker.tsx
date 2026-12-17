import { Clock3 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

const twoDigits = (value: number) => String(value).padStart(2, "0");
const hours = Array.from({ length: 24 }, (_, value) => twoDigits(value));
const minutes = Array.from({ length: 60 }, (_, value) => twoDigits(value));
const currentTime = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(11, 16);

export function TimePicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("00:00");
  const [hour, minute] = draft.split(":");

  useEffect(() => {
    if (!open) return;
    const selections = dialog.current?.querySelectorAll<HTMLInputElement>("input:checked");
    selections?.forEach((input) => {
      const list = input.closest<HTMLElement>(".time-picker-options");
      const row = input.closest<HTMLElement>("label");
      if (list && row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    });
    selections?.[0]?.focus({ preventScroll: true });
  }, [open]);

  function show() {
    dialog.current?.showModal();
    setDraft(value || currentTime());
    setOpen(true);
  }

  return <div className="field">
    <span id={`${heading}-label`}>เวลา (24 ชม.)</span>
    <button type="button" className="time-picker-trigger" ref={trigger} aria-haspopup="dialog"
      aria-labelledby={`${heading}-label ${heading}-value`} onClick={show}>
      <Clock3 size={18} aria-hidden="true" />
      <span id={`${heading}-value`} className={value ? undefined : "text-muted"}>{value || "เลือกเวลา"}</span>
    </button>
    {createPortal(<dialog ref={dialog} className="app-dialog time-picker-dialog" aria-labelledby={heading} onClose={() => {
      setOpen(false);
      trigger.current?.focus();
    }}>
      <div className="app-dialog-header"><h2 id={heading}>เลือกเวลา</h2>
        <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>ยกเลิก</button>
      </div>
      <div className="app-dialog-body">
        <p className="time-picker-value" aria-live="polite">{draft}</p>
        <div className="time-picker-columns">
          <TimeOptions label="ชั่วโมง" name={`${heading}-hour`} items={hours} value={hour} onChange={(next) => setDraft(`${next}:${minute}`)} />
          <TimeOptions label="นาที" name={`${heading}-minute`} items={minutes} value={minute} onChange={(next) => setDraft(`${hour}:${next}`)} />
        </div>
        <button type="button" className="button wide" onClick={() => { onChange(draft); dialog.current?.close(); }}>ใช้เวลานี้</button>
      </div>
    </dialog>, document.body)}
  </div>;
}

function TimeOptions({ label, name, items, value, onChange }: {
  label: string; name: string; items: string[]; value: string; onChange: (value: string) => void;
}) {
  return <fieldset className="time-picker-unit">
    <legend>{label}</legend>
    <div className="time-picker-options">
      {items.map((item) => <label key={item}>
        <input className="sr-only" type="radio" name={name} checked={item === value} value={item} aria-label={`${label} ${item}`}
          onChange={() => onChange(item)} onFocus={(event) => event.currentTarget.parentElement?.scrollIntoView({ block: "nearest" })} />
        <span>{item}</span>
      </label>)}
    </div>
  </fieldset>;
}
