import type { NextConfig } from "next";

// URL y publishable key de Supabase: PÚBLICAS por diseño (el navegador las usa solo para el login;
// con ellas no se lee ninguna tabla). Vercel no deja guardar como Sensitive una variable con
// prefijo NEXT_PUBLIC_, así que allá se llaman SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY y aquí se
// incrustan en el build con los nombres que usa el código. En local siguen sirviendo las
// NEXT_PUBLIC_ del .env.local. (La SECRET key nunca pasa por aquí: solo la lee el servidor.)
const supabasePublico = {
  NEXT_PUBLIC_SUPABASE_URL:
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};

const nextConfig: NextConfig = {
  env: supabasePublico,
  // Fija la raíz del workspace a este proyecto. Evita que Next infiera
  // C:\Users\pmoa01 como root por el package-lock.json extraviado del home.
  turbopack: {
    root: __dirname,
  },
  // Misma razón, para el output file tracing: sin esto el build anida la
  // salida en .next/standalone/pmo-app/ y se rompen los COPY del Dockerfile.
  outputFileTracingRoot: __dirname,
  // Empaqueta en .next/standalone solo los archivos que el servidor necesita,
  // incluido un subconjunto de node_modules. Requerido por el Dockerfile.
  output: "standalone",
  // App móvil (PWA / APK, ver docs/app-movil.md). sw.js nunca se guarda en caché: así cada deploy entrega el service
  // worker nuevo. assetlinks.json es lo que Android consulta para abrir el APK sin barra de URL.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        source: "/.well-known/assetlinks.json",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
      // El APK (botón «Descargar la app» en Android): con su tipo, Android lo ofrece para instalar al abrirlo; sin caché larga,
      // para que al reemplazarlo por una versión nueva se baje la nueva.
      {
        source: "/descargas/pmo-control-tower.apk",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: "attachment; filename=\"PMO-Control-Tower.apk\"" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
    ];
  },
  // «Gestión de Iniciativas» se mudó a la pestaña Iniciativas de /tableros (2026-12-22): los enlaces viejos (favoritos,
  // mensajes del bot ya enviados) llegan ahí. Next pasa los parámetros de la URL (p. ej. ?google=ok) al destino.
  async redirects() {
    return [{ source: "/gestion-iniciativas", destination: "/tableros?pestana=iniciativas", permanent: false }];
  },
  // Bot de Google Chat: la foto de la Status Card usa Chrome de @sparticuz/chromium en Vercel. Su binario (bin/*.br) se
  // carga por ruta en tiempo de ejecución y el tracing no lo ve solo: se incluye a mano en la función del bot.
  outputFileTracingIncludes: {
    "/api/google-chat": ["./node_modules/@sparticuz/chromium/bin/**/*"],
    "/api/google-chat/foto/*": ["./node_modules/@sparticuz/chromium/bin/**/*"],
  },
};

export default nextConfig;
