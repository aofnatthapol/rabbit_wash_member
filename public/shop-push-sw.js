/* global self */
const dashboard = "/dashboard";
const messages = new Map([
  [1, "มีสมาชิกสมัครใหม่"],
  [2, "มีรายการให้แต้มสมาชิก"],
  [4, "มีรายการแลกรางวัล"],
]);

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    // Show a generic message if the browser supplies no valid payload.
  }
  const tag = typeof payload?.tag === "string" && /^rws-\d{1,16}$/.test(payload.tag) ? payload.tag : "rws-activity";
  event.waitUntil(self.registration.showNotification("Rabbit Wash Shop", {
    body: messages.get(payload?.topic) ?? "มีกิจกรรมใหม่ในร้าน",
    icon: "/icons/rabbit-wash-192.png",
    tag,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const destination = new URL(dashboard, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => client.url === destination);
    if (open) return open.focus();
    return self.clients.openWindow(destination);
  })());
});
