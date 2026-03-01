self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = {};
  }

  const title = payload.title || "LoveChatty";
  const options = {
    body: payload.body || "",
    icon: payload.icon || "/logo_new.png",
    badge: payload.badge || "/favicon.ico",
    tag: payload.tag || undefined,
    data: payload.data || {},
    renotify: Boolean(payload.renotify),
    requireInteraction: Boolean(payload.requireInteraction),
    actions: Array.isArray(payload.actions) ? payload.actions : [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const action = event.action || "";
  const data = event.notification.data || {};
  const targetUrl = data.url || "/dashboard";

  event.waitUntil(
    (async () => {
      const allClients = await clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      if (allClients.length > 0) {
        const client = allClients[0];
        if ("focus" in client) {
          await client.focus();
        }
        if ("navigate" in client && targetUrl) {
          await client.navigate(targetUrl);
        }
        client.postMessage({
          type: "notification:click",
          action,
          data,
        });
        return;
      }

      await clients.openWindow(targetUrl);
    })(),
  );
});

