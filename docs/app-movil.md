# App móvil (PWA + APK)

La app se instala en el teléfono de dos formas, ambas sobre el mismo sitio de Vercel:

- **PWA**: desde Chrome, menú ⋮ → «Instalar app» (Android) o Compartir → «Agregar a inicio» (iPhone).
- **APK Android** (Trusted Web Activity): Chrome a pantalla completa con ícono propio. El proyecto Android, la llave de
  firma y cómo compilar están en `../pmo-android/` (fuera de este repo; ver su `LEEME.md`).

Ninguna de las dos copia la app al teléfono: lo que se ve es siempre lo último desplegado en Vercel.

## Qué vive en este repo

| Archivo | Para qué |
|---|---|
| `src/app/manifest.ts` | Manifest de la PWA (nombre, colores, íconos). El APK toma de aquí sus datos al generarse. |
| `public/iconos/` | Íconos 192/512 y el *maskable* (logo dentro de la zona segura del 80 % central). |
| `src/app/apple-icon.png` | Ícono para iPhone. |
| `public/sw.js` | Service worker mínimo: página «Sin conexión» y caché de `/_next/static/`. **Nunca** toca `/api/*`. |
| `public/offline.html` | Lo que se ve sin internet. |
| `src/components/RegistrarServiceWorker.tsx` | Registra `sw.js`, solo en producción (en `next dev` no). |
| `public/.well-known/assetlinks.json` | Prueba ante Android de que el APK `com.c807.pmo` es del dueño del sitio: sin él, el APK muestra la barra de URL. |
| `next.config.ts` → `headers()` | `sw.js` sin caché (cada deploy entrega el nuevo) y `assetlinks.json` como JSON. |

## Reglas

- **No guardes en caché nada de `/api/*`** en el service worker: lleva el token del usuario y datos internos.
- Si cambias `sw.js` de forma que lo ya guardado deba descartarse, sube su `VERSION`.
- Si cambias la llave de firma del APK (o se publica en Google Play con su firma), actualiza la huella en
  `assetlinks.json`.
- Nombre, ícono o colores nuevos en `manifest.ts` → hay que generar y repartir un APK nuevo (ver `../pmo-android/LEEME.md`).
- Login con Google: funciona en el APK porque corre en Chrome (Google bloquea su login en WebViews genéricos;
  por eso se eligió TWA y no un WebView o Capacitor).
