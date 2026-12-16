"use client";

import { useEffect } from "react";

/** Registra public/sw.js (PWA / app móvil). Solo en producción: en `next dev` un service worker guardaría
 *  archivos de Turbopack que cambian a cada rato y confundiría las pruebas en localhost. */
export default function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((e) => console.warn("No se pudo registrar el service worker:", e));
  }, []);
  return null;
}
