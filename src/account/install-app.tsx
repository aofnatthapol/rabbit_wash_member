import { useId, useRef, useState, useSyncExternalStore } from "react";
import { ChevronRight, Download, X } from "lucide-react";
import { isStandalone } from "../portal-routes";

type InstallPrompt = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const change = "rabbit-wash-install-change";
let promptEvent: InstallPrompt | null = null;
let installed = isStandalone();

window.addEventListener("beforeinstallprompt", (event) => {
  if (document.querySelector('link[rel="manifest"]')?.getAttribute("href") !== "/shop.webmanifest") return;
  event.preventDefault();
  promptEvent = event as InstallPrompt;
  window.dispatchEvent(new Event(change));
});

window.addEventListener("appinstalled", () => {
  installed = true;
  promptEvent = null;
  window.dispatchEvent(new Event(change));
});

function subscribe(callback: () => void) {
  window.addEventListener(change, callback);
  return () => window.removeEventListener(change, callback);
}

function installation() {
  return installed ? "installed" : promptEvent;
}

export function InstallApp() {
  const prompt = useSyncExternalStore(subscribe, installation);
  const [pending, setPending] = useState(false);
  const guide = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  if (prompt === "installed") return null;

  function showGuide() {
    guide.current?.showModal();
  }

  async function install() {
    if (!prompt || prompt === "installed" || pending) return;
    setPending(true);
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") installed = true;
    } catch {
      showGuide();
    } finally {
      if (promptEvent === prompt) promptEvent = null;
      window.dispatchEvent(new Event(change));
      setPending(false);
    }
  }

  return <div className="install-app">
    <div className="install-app-row">
      <button type="button" className="install-app-action"
        onClick={prompt ? () => void install() : showGuide} disabled={pending}
        aria-haspopup={prompt ? undefined : "dialog"}>
        <span className="install-app-icon"><Download size={17} aria-hidden="true" /></span>
        <span>{pending ? "กำลังเปิดการติดตั้ง…" : prompt ? "ติดตั้งแอป" : "วิธีติดตั้งแอป"}</span>
        {!prompt && <ChevronRight className="install-app-chevron" size={17} aria-hidden="true" />}
      </button>
      {prompt && <button type="button" className="install-app-help" onClick={showGuide} disabled={pending}
        aria-haspopup="dialog">วิธีติดตั้ง</button>}
    </div>
    <dialog className="card reward-dialog install-guide" ref={guide} aria-labelledby={headingId}>
      <header className="install-guide-heading">
        <h2 id={headingId}>วิธีติดตั้งแอป</h2>
        <button type="button" className="install-guide-close" aria-label="ปิดคำแนะนำ" onClick={() => guide.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <dl className="install-guide-options">
        <div>
          <dt>iPhone และ iPad · Safari</dt>
          <dd>แตะ <strong>แชร์</strong> แล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม</strong> เปิดตัวเลือกเปิดเป็นเว็บแอปหากมี แล้วแตะเพิ่ม</dd>
        </div>
        <div>
          <dt>Android · Chrome</dt>
          <dd>แตะเมนู ⋮ แล้วเลือก <strong>ติดตั้งแอป</strong> หรือ <strong>เพิ่มลงในหน้าจอหลัก</strong> ตามตัวเลือกที่แสดง</dd>
        </div>
        <div>
          <dt>คอมพิวเตอร์ · Chrome</dt>
          <dd>กดไอคอนติดตั้งในแถบที่อยู่ หรือเปิดเมนู ⋮ → <strong>แคสต์ บันทึก และแชร์</strong> → <strong>ติดตั้งหน้าเว็บเป็นแอป</strong></dd>
        </div>
      </dl>
    </dialog>
  </div>;
}
