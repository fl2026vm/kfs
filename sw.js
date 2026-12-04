/* KFS · service worker: riceve gli avvisi del motore (Firebase Cloud Messaging) e, al tocco, apre la proposta giusta.
   Mostra sempre una notifica per ogni avviso: è quello che chiedono iPhone e Chrome. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener("push", function (e) {
  var p = {};
  try { p = e.data ? e.data.json() : {}; } catch (x) { p = { data: { body: e.data ? e.data.text() : "" } }; }
  var d = p.data || p.notification || {};
  var opt = { body: d.body || "", icon: "icon-192.png", badge: "badge-96.png", lang: "it", data: { link: d.link || "./" } };
  if (d.tag) { opt.tag = d.tag; opt.renotify = true; }
  /* se KFS è aperta sullo schermo, le dico che è arrivato un avviso: suona il jingle */
  var tell = self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    list.forEach(function (c) { c.postMessage({ kfsPush: { title: d.title || "KFS", body: d.body || "", cat: d.cat || "" } }); });
  }).catch(function () {});
  e.waitUntil(Promise.all([self.registration.showNotification(d.title || "KFS", opt), tell]));
});

function groupOf(u) { var g = u.searchParams.get("g") || ""; return !g || g === "main" ? "main" : g; }

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.link) || "./", self.registration.scope);
  var m = /^#e-([\w-]+)$/.exec(url.hash), id = m ? m[1] : "";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i], cu = new URL(c.url);
      if (cu.origin === url.origin && cu.pathname === url.pathname && groupOf(cu) === groupOf(url) && "focus" in c) {
        c.postMessage({ kfsOpen: id });
        return c.focus();
      }
    }
    return self.clients.openWindow(url.href);
  }));
});
