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
| `next.config.ts` → `headers()` | `sw.js` sin caché (cada deploy entrega el nuevo), `assetlinks.json` como JSON y el APK con su tipo de Android. |
| `public/descargas/pmo-control-tower.apk` | El APK firmado, para descargarlo desde la web (público, sin sesión: solo abre la web, no lleva secretos). |
| `src/components/InstalarApp.tsx` + `src/lib/instalarApp.ts` | Aviso «Instala la app» arriba de cada página en el teléfono: Android → botón para descargar el APK (también en el menú ⋯); iPhone → pasos para instalarla desde Safari. Dentro de la app no sale. |

## Reglas

- **No guardes en caché nada de `/api/*`** en el service worker: lleva el token del usuario y datos internos.
- Si cambias `sw.js` de forma que lo ya guardado deba descartarse, sube su `VERSION`.
- Si cambias la llave de firma del APK (o se publica en Google Play con su firma), actualiza la huella en
  `assetlinks.json`.
- Nombre, ícono o colores nuevos en `manifest.ts` → hay que generar y repartir un APK nuevo (ver `../pmo-android/LEEME.md`).
  Para repartirlo: reemplaza `public/descargas/pmo-control-tower.apk` por el nuevo (mismo nombre) y sube a main; si
  cambia de tamaño, actualiza el «1.4 MB» del botón en `InstalarApp.tsx`.
- Login con Google: funciona en el APK porque corre en Chrome (Google bloquea su login en WebViews genéricos;
  por eso se eligió TWA y no un WebView o Capacitor).

## Avisos push (fase 5)

Cada persona los activa en su teléfono o navegador desde el menú ⋯ → «Avisos» (en escritorio, el botón 📲). Llegan tres avisos, elegidos por el PMO el 2026-12-16:

| Aviso | A quién | Cuándo |
|---|---|---|
| Nueva fecha por aprobar | Aprobadores de la New Limit Date (Sponsors; sin Sponsor, Admins) | Al pedirla |
| Nueva fecha aprobada / rechazada | Quien la pidió | Al resolverla (app o Google Chat) |
| Hoy te toca la Reunión Diaria | Quien informa ese día (rotación + backup, por nombre en el Directorio) | Lunes a viernes 7:30, cron `/api/cron/aviso-reunion-diaria`; no en asueto |

Piezas:

- `src/lib/avisosPush.ts` (puro, con pruebas): texto de cada aviso, quién informa en la Reunión Diaria, correo por nombre.
- `src/lib/push.ts` (servidor): guarda las suscripciones (tabla `push_suscripciones`, por correo de la cuenta) y manda con `web-push`. Nunca lanza; una suscripción vencida (404/410) se borra sola.
- `/api/push` (GET llave pública, POST suscribir, DELETE quitar) y `/api/push/prueba`.
- `public/sw.js`: eventos `push` (muestra el aviso; misma etiqueta = reemplaza) y `notificationclick` (abre la pantalla del aviso). En localhost el service worker no toca ninguna petición: solo sirve para probar avisos.
- `src/components/AvisosPushModal.tsx`: activar, probar y desactivar.
- Llaves VAPID en el entorno: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (secreta), `VAPID_SUBJECT` (ver `.env.example`). Sin ellas, todo sigue igual y los avisos quedan apagados.

El APK ya trae los avisos habilitados (`enableNotifications: true` en `twa-manifest.json`): no hace falta uno nuevo. En Android 13+ el teléfono pide permiso la primera vez.
