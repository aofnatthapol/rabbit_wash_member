/* global self */
const notificationsPath = "/member/notifications";

self.addEventListener("push", (event) => {
  let tag = "rwm-points";
  try {
    const payload = event.data?.json();
    if (typeof payload?.tag === "string" && /^rwm-points-[0-9]{1,16}$/.test(payload.tag)) tag = payload.tag;
  } catch {
    // Always show a visible generic notification, even if no payload was delivered.
  }
  event.waitUntil(self.registration.showNotification("Rabbit Wash Member", {
    body: "คุณมีรายการแต้มใหม่",
    icon: "/icons/rabbit-wash-192.png",
    tag,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const destination = new URL(notificationsPath, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => client.url === destination);
    if (open) return open.focus();
    return self.clients.openWindow(destination);
  })());
});
