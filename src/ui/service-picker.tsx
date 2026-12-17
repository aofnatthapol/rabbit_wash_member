import { WashingMachine, Wind } from "lucide-react";

const options = [
  { value: "wash", label: "ซัก", Icon: WashingMachine },
  { value: "dry", label: "อบ", Icon: Wind },
] as const;

export function ServicePicker({ mode }: { mode: "claim" | "award" }) {
  const multiple = mode === "award";
  return <fieldset className="service-picker">
    <legend>{multiple ? "บริการที่ชำระเงิน" : "บริการ"}</legend>
    <div>{options.map(({ value, label, Icon }) => <label className="checkbox" key={value}>
      <input type={multiple ? "checkbox" : "radio"} name={multiple ? value : "service"} value={value}
        defaultChecked={!multiple && value === "wash"} required={!multiple} />
      <Icon size={19} aria-hidden="true" />{label}{multiple && " +1"}
    </label>)}</div>
  </fieldset>;
}
