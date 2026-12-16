// Service worker de la PWA / app móvil (ver docs/app-movil.md).
//
// Hace lo mínimo a propósito:
//  - /api/* NUNCA pasa por aquí: lleva el token del usuario y datos internos; siempre va directo a la red.
//  - Páginas: red primero; sin conexión se muestra /offline.html (no se guardan copias de páginas con datos).
//  - /_next/static/*: archivos con hash en el nombre (no cambian nunca) → se sirven de la caché si ya están.
// Para invalidar todo lo guardado basta con subir VERSION.

const VERSION = "v1";
const CACHE_SHELL = `pmo-shell-${VERSION}`;
const CACHE_ESTATICOS = `pmo-estaticos-${VERSION}`;
const PRECARGA = ["/offline.html", "/iconos/icono-192.png", "/iconos/icono-512.png"];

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
