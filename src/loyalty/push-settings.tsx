import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { ApiError, json, request } from "../api";

type Device = { registration: ServiceWorkerRegistration; publicKey: string; subscription: PushSubscription | null; subscribed: boolean };
type Status = "loading" | "unsupported" | "unavailable" | "failed" | Device;

function nativeKey(key: string) {
  return Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/") + "="), char => char.charCodeAt(0));
}

function installedApp() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIOS() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || /Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1;
}

async function subscribeDevice(device: Device) {
  const { registration, publicKey } = device;
  const subscription = device.subscription ?? await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: nativeKey(publicKey),
  });
  try {
    const { endpoint, keys } = subscription.toJSON();
    await request("/api/member/push/subscribe", json("POST", { endpoint, keys }));
    return subscription;
  } catch (error) {
    if (!device.subscription) await subscription.unsubscribe().catch(() => false);
    throw error;
  }
}

export function FirstLaunchPush({ userId }: { userId: string }) {
  if (!installedApp() || !("Notification" in window) || Notification.permission === "denied") return null;
  // iOS requires a direct interaction for a new Web Push permission request.
  if (isIOS() && Notification.permission === "default") return null;
  const key = "rabbit-wash-push-first-launch:" + userId;
  try { if (localStorage.getItem(key) === "attempted") return null; } catch { /* Storage may be disabled. */ }
  return <PushSettings autoKey={key} />;
}

export function PushSettings({ autoKey }: { autoKey?: string } = {}) {
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const needsHomeScreen = isIOS() && !installedApp();
  const autoAttempted = useRef(false);

  useEffect(() => {
    if (!autoKey || typeof status === "string" || status.subscribed || autoAttempted.current) return;
    autoAttempted.current = true;
    try { localStorage.setItem(autoKey, "attempted"); } catch { /* Attempt at most once in this view. */ }
    async function enable(device: Device) {
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission() : Notification.permission;
      if (permission === "granted") await subscribeDevice(device);
    }
    void enable(status).catch(() => {
      // The browser can require interaction even in an installed app.
      // Members can still opt in from Settings.
    });
  }, [autoKey, status]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function initialize() {
      if (needsHomeScreen || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setStatus("unsupported");
        return;
      }
      try {
        const { publicKey } = await request<{ publicKey: string | null }>("/api/member/push/config", { signal });
        if (signal.aborted) return;
        if (!publicKey) { setStatus("unavailable"); return; }
        await navigator.serviceWorker.register("/sw.js");
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        const subscribed = subscription && Notification.permission === "granted"
          ? (await request<{ subscribed: boolean }>("/api/member/push/status", {
            ...json("POST", { endpoint: subscription.endpoint }), signal,
          })).subscribed : false;
        if (!signal.aborted) setStatus({ registration, publicKey, subscription, subscribed });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) location.replace("/customer?signin=required");
        else setStatus("failed");
      }
    }
    void initialize();
    return () => controller.abort();
  }, [attempt, needsHomeScreen]);

  async function toggle() {
    if (typeof status === "string" || pending) return;
    setMessage("");
    setPending(true);
    try {
      if (status.subscribed && status.subscription) {
        await request("/api/member/push/unsubscribe", json("POST", { endpoint: status.subscription.endpoint }));
        const removed = await status.subscription.unsubscribe().catch(() => false);
        setStatus({ ...status, subscription: removed ? null : status.subscription, subscribed: false });
        setMessage("ปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว");
      } else {
        const subscription = await subscribeDevice(status);
        setStatus({ ...status, subscription, subscribed: true });
        setMessage("เปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว");
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) location.replace("/customer?signin=required");
      else if (Notification.permission === "denied") setMessage("อุปกรณ์นี้บล็อกการแจ้งเตือนอยู่ เปิดสิทธิ์ในการตั้งค่าเบราว์เซอร์หรือโทรศัพท์แล้วลองอีกครั้ง");
      else if (error instanceof ApiError && error.status === 409) setMessage("ลงทะเบียนอุปกรณ์ไม่ได้ กรุณาปิดการรับแจ้งเตือนบนอุปกรณ์เดิมหรือเข้าสู่ระบบใหม่แล้วลองอีกครั้ง");
      else setMessage("เปลี่ยนการตั้งค่าการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally { setPending(false); }
  }

  if (autoKey) return null;

  return <section className="card portal-form-page push-settings" id="push-settings" aria-labelledby="push-settings-heading">
    <h2 className="app-section-title" id="push-settings-heading"><Bell size={19} aria-hidden="true" />แจ้งเตือนแต้มบนอุปกรณ์นี้</h2>
    {status === "loading" && <p role="status">กำลังตรวจการแจ้งเตือน…</p>}
    {status === "unsupported" && <p>{needsHomeScreen
      ? "บน iPhone หรือ iPad ให้เพิ่มแอปไปที่หน้าจอโฮม แล้วเปิดจากไอคอนเพื่อเปิดการแจ้งเตือน"
      : "อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนขณะปิดแอป"}</p>}
    {status === "unavailable" && <p>ยังไม่เปิดบริการแจ้งเตือนบนอุปกรณ์</p>}
    {status === "failed" && <>
      <p role="alert">โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ</p>
      <button type="button" className="button secondary" onClick={() => { setStatus("loading"); setAttempt(value => value + 1); }}>ลองอีกครั้ง</button>
    </>}
    {typeof status !== "string" && <>
      <p>รับข้อความเมื่อมีรายการแต้มใหม่ แม้ปิดแอป การตั้งค่านี้ใช้กับบัญชีและอุปกรณ์ที่กำลังใช้งาน</p>
      <button type="button" className="button secondary" disabled={pending} onClick={() => void toggle()}>
        {pending ? "กำลังบันทึก…" : status.subscribed ? "ปิดการแจ้งเตือน" : "เปิดการแจ้งเตือน"}
      </button>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
