import { useEffect, useState, type FormEvent } from "react";
import { shopNotificationTopics } from "../../shared/shop-notifications";
import { ApiError, json, request } from "../api";
import { isStandalone, shopLoginPath } from "../portal-routes";

const endpoint = "/api/admin/push/";
type Device = { registration: ServiceWorkerRegistration; publicKey: string; subscription: PushSubscription | null };
type Status = "loading" | "unavailable" | "unsupported" | "error" | Device;

function serviceWorkerActivated(registration: ServiceWorkerRegistration, signal: AbortSignal) {
  const worker = registration.installing ?? registration.waiting;
  if (registration.active || !worker) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      complete();
      reject(new Error("Service worker activation timed out"));
    }, 10000);
    function complete() {
      window.clearTimeout(timeout);
      worker?.removeEventListener("statechange", onState);
      signal.removeEventListener("abort", onAbort);
    }
    function onState() {
      if (registration.active || worker?.state === "activated") {
        complete();
        resolve();
      } else if (worker?.state === "redundant") {
        complete();
        reject(new Error("Service worker installation failed"));
      }
    }
    function onAbort() {
      complete();
      reject(signal.reason);
    }
    signal.addEventListener("abort", onAbort, { once: true });
    worker.addEventListener("statechange", onState);
    if (signal.aborted) onAbort();
    else onState();
  });
}

function authRequired(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401) return false;
  location.replace(shopLoginPath());
  return true;
}

export function ShopNotificationSettings() {
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(0);
  const [selected, setSelected] = useState(0);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setStatus("unsupported");
        return;
      }
      try {
        const { publicKey } = await request<{ publicKey: string | null }>(endpoint + "config", { signal });
        if (signal.aborted) return;
        if (!publicKey) { setStatus("unavailable"); return; }
        const registration = await navigator.serviceWorker.register("/shop-push-sw.js", { scope: "/dashboard" });
        await serviceWorkerActivated(registration, signal);
        const subscription = await registration.pushManager.getSubscription();
        const topics = subscription ? (await request<{ topics: number }>(endpoint + "status", {
          ...json("POST", { endpoint: subscription.endpoint }), signal,
        })).topics : 0;
        if (signal.aborted) return;
        setSaved(topics);
        setSelected(topics);
        setStatus({ registration, publicKey, subscription });
      } catch (error) {
        if (!signal.aborted && !authRequired(error)) setStatus("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (typeof status === "string" || selected === saved || pending) return;
    setNotice(undefined);
    setPending(true);
    let created: PushSubscription | undefined;
    try {
      let subscription = status.subscription;
      if (selected === 0 && subscription) {
        await request(endpoint + "unsubscribe", json("POST", { endpoint: subscription.endpoint }));
        if (await subscription.unsubscribe().catch(() => false)) subscription = null;
      } else if (selected !== 0) {
        const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
        if (permission !== "granted") {
          setNotice({ text: permission === "denied"
            ? "อุปกรณ์บล็อกการแจ้งเตือนอยู่ เปิดสิทธิ์ในการตั้งค่าของอุปกรณ์แล้วลองอีกครั้ง"
            : "อนุญาตให้ Rabbit Wash Shop ส่งการแจ้งเตือนเพื่อบันทึกการตั้งค่านี้", error: true });
          return;
        }
        if (!subscription) {
          const key = Uint8Array.from(atob(status.publicKey.replaceAll("-", "+").replaceAll("_", "/") + "="), (character) => character.charCodeAt(0));
          created = await status.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
          subscription = created;
        }
        const { endpoint: url, keys } = subscription.toJSON();
        await request(endpoint + "subscribe", json("POST", { endpoint: url, keys, topics: selected }));
      }
      setStatus({ ...status, subscription });
      setSaved(selected);
      setNotice({ text: selected ? "บันทึกการแจ้งเตือนแล้ว" : "ปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว" });
    } catch (error) {
      if (created) await created.unsubscribe().catch(() => false);
      if (!authRequired(error)) setNotice({ text: "บันทึกการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง", error: true });
    } finally {
      setPending(false);
    }
  }

  return <section className="card portal-form-page" aria-label="การแจ้งเตือนบนอุปกรณ์">
    {status === "loading" && <p role="status">กำลังโหลดการตั้งค่าการแจ้งเตือน…</p>}
    {status === "unsupported" && <p>{isStandalone()
      ? "อุปกรณ์นี้ไม่รองรับการแจ้งเตือนขณะปิดแอป"
      : "เบราว์เซอร์นี้ยังรับการแจ้งเตือนไม่ได้ หากใช้ iPhone หรือ iPad ให้เปิด Rabbit Wash Shop จากหน้าจอโฮม"}</p>}
    {status === "unavailable" && <p>บริการแจ้งเตือนบนอุปกรณ์ยังไม่เปิดใช้งาน</p>}
    {status === "error" && <>
      <p className="notice error" role="alert">โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ</p>
      <button className="button secondary mt-3" type="button" onClick={() => { setStatus("loading"); setAttempt(value => value + 1); }}>ลองอีกครั้ง</button>
    </>}
    {typeof status !== "string" && <form onSubmit={(event) => void save(event)}>
      <fieldset className="grid gap-3" disabled={pending} aria-describedby="shop-push-help">
        <legend className="app-section-title mb-2">แจ้งเตือนบนอุปกรณ์นี้</legend>
        <p id="shop-push-help">เลือกรายการที่ต้องการรับ แม้ปิด Rabbit Wash Shop อยู่</p>
        {shopNotificationTopics.map(({ value, label }) => <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3" key={value}>
          <input className="size-4 accent-forest" type="checkbox" checked={(selected & value) !== 0}
            onChange={() => { setSelected(mask => mask ^ value); setNotice(undefined); }} />
          {label}
        </label>)}
        {notice && <p className={notice.error ? "notice error" : "notice success"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
        <button className="button w-fit" type="submit" disabled={selected === saved}>
          {pending ? "กำลังบันทึก…" : "บันทึกการแจ้งเตือน"}
        </button>
      </fieldset>
    </form>}
  </section>;
}
