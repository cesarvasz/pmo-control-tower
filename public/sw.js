// Service worker de la PWA / app móvil (ver docs/app-movil.md).
//
// Hace lo mínimo a propósito:
//  - /api/* NUNCA pasa por aquí: lleva el token del usuario y datos internos; siempre va directo a la red.
//  - Páginas: red primero; sin conexión se muestra /offline.html (no se guardan copias de páginas con datos).
//  - /_next/static/*: archivos con hash en el nombre (no cambian nunca) → se sirven de la caché si ya están.
//  - Avisos push (fase 5): los muestra y, al tocarlos, abre su pantalla (ver src/lib/push.ts y src/lib/avisosPush.ts).
// Para invalidar todo lo guardado basta con subir VERSION.

const VERSION = "v1";
const CACHE_SHELL = `pmo-shell-${VERSION}`;
const CACHE_ESTATICOS = `pmo-estaticos-${VERSION}`;
const PRECARGA = ["/offline.html", "/iconos/icono-192.png", "/iconos/icono-512.png"];
// En localhost (next dev) solo se registra para probar los avisos: no toca ninguna petición, porque guardaría archivos de
// Turbopack que cambian a cada rato.
const ES_LOCAL = ["localhost", "127.0.0.1"].includes(self.location.hostname);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_SHELL).then((c) => c.addAll(PRECARGA)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(
        nombres.filter((n) => n !== CACHE_SHELL && n !== CACHE_ESTATICOS).map((n) => caches.delete(n)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (ES_LOCAL) return;
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE_ESTATICOS).then(async (cache) => {
        const guardada = await cache.match(req);
        if (guardada) return guardada;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});

// ── Avisos push ──────────────────────────────────────────────────────────────
// El servidor manda { titulo, cuerpo, url, etiqueta } (AvisoPush). Misma etiqueta = el aviso nuevo reemplaza al anterior.
self.addEventListener("push", (event) => {
  let aviso = {};
  try { aviso = event.data ? event.data.json() : {}; } catch { aviso = { cuerpo: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(aviso.titulo || "PMO Control Tower", {
    body: aviso.cuerpo || "",
    icon: "/iconos/icono-192.png",
    tag: aviso.etiqueta || undefined,
    renotify: !!aviso.etiqueta,
    data: { url: aviso.url || "/" },
    lang: "es",
  }));
});

// Al tocar el aviso: si la app ya está abierta, se va a esa pantalla en esa misma ventana; si no, se abre.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const propia = ventanas.find((v) => new URL(v.url).origin === self.location.origin);
    if (propia) {
      await propia.focus();
      if ("navigate" in propia) await propia.navigate(destino).catch(() => {});
      return;
    }
    await self.clients.openWindow(destino);
  })());
});
