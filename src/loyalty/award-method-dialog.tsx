import { useRef, useState, type MouseEvent, type RefObject } from "react";
import { ArrowLeft, ArrowRight, Keyboard, QrCode, X } from "lucide-react";
import { shopAwardManualPath, shopAwardPath } from "../portal-routes";
import { MemberQrScanner } from "./member-qr-scanner";

function openScannedMember(code: string) {
  location.assign(shopAwardPath + "?member=" + encodeURIComponent(code));
}

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function AwardMethodDialog({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  const [scanning, setScanning] = useState(false);
  const backdropStart = useRef(false);

  function closeDialog() {
    setScanning(false);
    dialog.current?.close();
  }

  function openManualSearch() {
    closeDialog();
    if (location.pathname + location.search === shopAwardManualPath) {
      document.getElementById("directory-query")?.focus();
    } else location.assign(shopAwardManualPath);
  }

  return <dialog ref={dialog} className={"card reward-dialog staff-award-dialog" + (scanning ? " is-scanning" : "")}
    aria-labelledby="staff-award-dialog-title"
    onPointerDown={(event) => { backdropStart.current = isBackdrop(event); }}
    onClick={(event) => {
      if (backdropStart.current && isBackdrop(event)) closeDialog();
      backdropStart.current = false;
    }}
    onCancel={() => setScanning(false)} onClose={() => setScanning(false)}>
    <header className="staff-award-dialog-header">
      {scanning && <button type="button" className="button secondary staff-award-dialog-close" aria-label="กลับไปเลือกวิธีค้นหา"
        onClick={() => setScanning(false)}><ArrowLeft size={19} aria-hidden="true" /></button>}
      <h2 id="staff-award-dialog-title">{scanning ? "สแกนบัตรสมาชิก" : "เลือกวิธีค้นหาสมาชิก"}</h2>
      <button className="button secondary staff-award-dialog-close" type="button" aria-label="ปิดตัวเลือกให้แต้ม"
        onClick={closeDialog}><X size={19} aria-hidden="true" /></button>
    </header>
    {scanning ? <MemberQrScanner onScan={openScannedMember} /> : <div className="staff-earn-choices">
      <button type="button" className="staff-earn-choice staff-earn-choice-primary" onClick={() => setScanning(true)}>
        <span className="staff-earn-choice-top">
          <span className="app-icon"><QrCode size={25} aria-hidden="true" /></span>
          <ArrowRight size={17} aria-hidden="true" />
        </span>
        <span><strong>สแกน QR Code</strong><small>ใช้กล้องอ่านบัตรสมาชิก</small></span>
      </button>
      <button type="button" className="staff-earn-choice" onClick={openManualSearch}>
        <span className="staff-earn-choice-top">
          <span className="app-icon"><Keyboard size={25} aria-hidden="true" /></span>
          <ArrowRight size={17} aria-hidden="true" />
        </span>
        <span><strong>กรอกข้อมูล</strong><small>รหัสสมาชิกหรือเบอร์โทร</small></span>
      </button>
    </div>}
  </dialog>;
}
