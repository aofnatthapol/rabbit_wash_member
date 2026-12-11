import { useEffect, useState } from "react";
import { ArrowRight, Bell, Gift } from "lucide-react";
import type { MemberNotifications, PointNotification } from "../../shared/points";
import { ApiError, request } from "../api";
import { isStandalone } from "../portal-routes";

const date = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const number = new Intl.NumberFormat("th-TH");

function notificationTitle(item: PointNotification) {
  const points = number.format(Math.abs(item.delta));
  if (item.kind === "earn") return "ได้รับ " + points + " แต้ม";
  if (item.kind === "redeem") return "ใช้ " + points + " แต้มแลกรางวัล";
  const action = item.kind === "adjust" ? "ปรับแต้ม" : "กลับรายการแต้ม";
  return action + " " + (item.delta > 0 ? "+" : "−") + points + " แต้ม";
}

export function Notifications() {
  const [page, setPage] = useState<MemberNotifications>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let controller: AbortController | undefined;
    function load() {
      controller?.abort();
      const next = new AbortController();
      controller = next;
      setFailed(false);
      void request<MemberNotifications>("/api/member/notifications", { signal: next.signal })
        .then((data) => { if (!next.signal.aborted) setPage(data); })
        .catch((error: unknown) => {
          if (next.signal.aborted) return;
          if (error instanceof ApiError && error.status === 401) location.replace("/customer?signin=required");
          else setFailed(true);
        });
    }
    function refreshWhenVisible() { if (document.visibilityState === "visible") load(); }
    load();
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      controller?.abort();
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [attempt]);

  return <section className="card member-notifications" aria-labelledby="member-page-title">
    {failed && <div>
      <p className="notice error" role="alert">โหลดการแจ้งเตือนไม่สำเร็จ</p>
      <button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}>ลองอีกครั้ง</button>
    </div>}
    {!failed && !page && <p role="status">กำลังโหลดการแจ้งเตือน…</p>}
    {page?.availableReward && <a href="/member/rewards" className="member-notification-reward">
      <Gift size={22} aria-hidden="true" />
      <span><strong>มีแต้มพอแลกรางวัลแล้ว</strong><small>{page.availableReward.name} · {number.format(page.availableReward.cost)} แต้ม</small></span>
      <ArrowRight size={18} aria-hidden="true" />
    </a>}
    {page?.items.length === 0 && <div className="app-empty">
      <span className="app-icon"><Bell size={22} aria-hidden="true" /></span>
      <strong>ยังไม่มีการแจ้งเตือนรายการแต้ม</strong>
      <p>รายการรับและใช้แต้มจะแสดงที่นี่</p>
    </div>}
    {!!page?.items.length && <>
      <ul className="member-notification-list">{page.items.map(item => <li key={item.id}>
        <div><strong>{notificationTitle(item)}</strong>{item.rewardName && <span>{item.rewardName}</span>}</div>
        <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
      </li>)}</ul>
      <a className="member-notification-history" href="/member/history">ดูประวัติทั้งหมด <ArrowRight size={16} aria-hidden="true" /></a>
    </>}
    {isStandalone() && <a className="member-notification-history" href="/member/settings#push-settings">ตั้งค่าการแจ้งเตือน <ArrowRight size={16} aria-hidden="true" /></a>}
  </section>;
}
