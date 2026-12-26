
// Invoice X Pro Technology — PWA + Firebase Push Service Worker

const CACHE_VERSION = "31";
const CACHE_NAME = `ixp-cache-${CACHE_VERSION}`;

const APP_SHELL = [
  "./",
  "./index.html",
  "./moments.css",
  "./moments.js",
  "./stamp-center.css",
  "./stamp-center.js"
];

const OFFLINE_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline — Invoice X Pro</title>
<style>
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  text-align: center;
  padding: 24px;
  background: #F7F4EC;
  color: #0F1A2E;
  font-family: sans-serif;
}
h1 { font-size: 22px; }
p {
  color: rgba(15,26,46,.6);
  max-width: 34ch;
  font-size: 14px;
  line-height: 1.5;
}
button {
  margin-top: 20px;
  background: #0F1A2E;
  color: #FDFCF8;
  border: 0;
  padding: 12px 24px;
  border-radius: 999px;
  font-weight: 600;
}
</style>
</head>
<body>
<h1>You're offline</h1>
<p>Invoice X Pro needs a connection to sign in and sync client records. Reconnect and try again.</p>
<button onclick="location.reload()">Retry</button>
</body>
</html>`;

const NEVER_CACHE_HOSTS = [
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "firestore.googleapis.com",
  "www.googleapis.com",
  "fcm.googleapis.com"
];

// INSTALL
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL))
  );
});

// ACTIVATE
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key =>
              key.startsWith("ixp-cache-") &&
              key !== CACHE_NAME
            )
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// UPDATE MESSAGE
self.addEventListener("message", event => {
  if (
    event.data === "SKIP_WAITING" ||
    event.data?.type === "SKIP_WAITING"
  ) {
    self.skipWaiting();
  }
});

// FETCH / OFFLINE SUPPORT
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Do not cache authenticated API or Firebase responses.
  if (/firestore|firebase|identitytoolkit|cloudfunctions|invoice-x-pro-notifications/i.test(url.href)) return;
  const isDocument = request.mode === "navigate" || request.destination === "document" || /\.html?(?:$|\?)/i.test(url.pathname);
  if (isDocument) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request, {cache:"no-store"});
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, fresh.clone());
        }
        return fresh;
      } catch (err) {
        return (await caches.match(request)) || (await caches.match("./index.html")) ||
          new Response("You are offline. Reconnect and reload Invoice X Pro.", {status:503,headers:{"Content-Type":"text/plain;charset=utf-8"}});
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request,response.clone());
      }
      return response;
    } catch (err) { return cached || Response.error(); }
  })());
});

// BACKGROUND PUSH NOTIFICATIONS
self.addEventListener("push", event => {
  let payload = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = {
      notification: {
        body: event.data ? event.data.text() : ""
      }
    };
  }

  const notificationData =
    payload.notification || payload.data || {};

  const title =
    notificationData.title || "Invoice X Pro";

  const options = {
    body:
      notificationData.body ||
      "You have a new notification.",

    icon: "./icon-192.png",
    badge: "./icon-192.png",

    data: {
      url:
        payload.fcmOptions?.link ||
        payload.webpush?.fcmOptions?.link ||
        "./index.html"
    },

    tag: "ixp-push-" + Date.now(),
    renotify: false
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// NOTIFICATION CLICK
self.addEventListener("notificationclick", event => {
  event.notification.close();

  const target =
    event.notification.data?.url || "./index.html";

  event.waitUntil(
    self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then(clients => {

      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(target);
      }
    })
  );
});
  
