<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# PMIS (antes PMO Control Tower) — guía para agentes

Dashboard interno del PMO de C807 (portafolio de iniciativas, requerimientos y proyectos bajo la metodología **VALOR**). Todo vive en **Supabase** (Postgres): los tableros propios (Estrategia, Iniciativas, PML y un tablero por proyecto), el directorio y lo de la app (usuarios, roles, baselines, encuestas, snapshots). Además lee varias hojas de **Google Sheets / Calendar** expuestas por Apps Script. Antes los datos venían de **Monday.com**; la app dejó Monday el 2026-12-22 (ver [docs/tableros/diseno.md](docs/tableros/diseno.md)).

Todo el producto está en español: UI, comentarios, nombres de dominio (`esPlantillaLite`, `calcConfirmacionRoi`, `atrasoDetalle`) y mensajes de commit. Mantén ese idioma.

## Stack

- Next.js **16** (App Router, Turbopack, `output: "standalone"`), React 19, TypeScript estricto
- Tailwind CSS v4 + variables CSS de tema en [src/app/globals.css](src/app/globals.css)
- Supabase: Auth en el cliente (Google + correo/contraseña) y Postgres solo desde el servidor (secret key). Esquema en [supabase/migrations/](supabase/migrations/)
- Recharts para gráficas; jsPDF + html2canvas para exportar reportes
- Vitest (entorno Node, sin DOM) para la lógica pura
- Deploy: Vercel (con cron en [vercel.json](vercel.json)); alternativa Docker en [Dockerfile](Dockerfile) / [compose.yml](compose.yml)

## Comandos

```bash
npm run dev         # http://localhost:3000
npm run lint        # eslint (flat config). `next lint` ya NO existe en Next 16
npm run typecheck   # tsc --noEmit
npm test            # vitest run  (src/**/*.test.ts)
npx vitest run src/lib/kpi.test.ts   # un solo archivo
npm run build
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) corre **lint → typecheck → test** en cada push/PR a `main`. Antes de dar un cambio por terminado, corre los tres.

## Arquitectura

```
src/
├─ app/
│  ├─ (app)/      páginas protegidas con Sidebar + Topbar (layout hace el gating por permisos)
│  ├─ api/        Route Handlers — único lugar que habla con Sheets/Apps Script y Supabase
│  ├─ login/      fuera del shell
│  └─ encuesta/[token]/   encuesta NPS pública (sin login, por token)
├─ components/    UI; subcarpetas por reporte (clonacion/, implementacion/, tramites/)
├─ context/       Auth, Permissions (useMe), Groups, Data (useData)
├─ lib/           lógica de negocio pura + clientes de servidor
└─ types/index.ts tipos compartidos
apps-script/      código .gs de los WebApps de Google (se pega a mano en script.google.com)
```

**Flujo de datos (Single Fetch):** `DataContext` llama una vez a `/api/dashboard` → el handler hace `Promise.all` a los tableros de Supabase (Iniciativas, PML, Estrategia, Directorio y Proyectos, con la forma de los boards de Monday: `BoardItem`), Calendar y el resto de Supabase → `buildDashboardData()` ([src/lib/dashboardData.ts](src/lib/dashboardData.ts)) arma el modelo → las páginas leen con `useData()` y navegan como SPA. El botón "Actualizar" del Topbar llama `refresh()`; además se mantiene al día solo con los avisos en vivo mientras haya abierta una página que llame `useDashboardEnVivo()` (ver «Pantallas en vivo»). Las fuentes de ROI (003, Tiempo 0/Clonación, Implementación) tienen endpoints propios bajo `/api/roi/*`.

**Separación servidor / cliente — no la rompas:**

- Solo servidor: [src/lib/fuentes.ts](src/lib/fuentes.ts), [src/lib/supabase-admin.ts](src/lib/supabase-admin.ts), [src/lib/store.ts](src/lib/store.ts), `auth-server.ts`, `users.ts`, `roles.ts`, `groups.ts`, `surveys.ts`. Nunca los importes desde un componente `"use client"`.
- Los secretos (`SUPABASE_SECRET_KEY`, URLs de WebApps, `CRON_SECRET`) **no** llevan prefijo `NEXT_PUBLIC_`. Solo la URL y la publishable key de Supabase y `NEXT_PUBLIC_ALLOWED_DOMAIN` son públicas. En Vercel la URL y la publishable key se llaman `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` (sin prefijo) y [next.config.ts](next.config.ts) las incrusta en el build.
- La mayoría de los módulos de `lib/` son **puros** (sin I/O) y se usan en cliente y servidor; ahí va la lógica de negocio y ahí van los tests.

## Patrones a seguir

**Route Handler nuevo** — copia la forma de [src/app/api/board-alcance/route.ts](src/app/api/board-alcance/route.ts):

```ts
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireAction(request.headers.get("authorization"), "mi_accion"); // o requirePage(..., "roi")
    // validar body → 400 con { error: "..." } si falta algo
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err); // traduce "forbidden", "invalid-token", etc. a 401/403/404/409
  }
}
```

Errores de dominio nuevos: lanza `new Error("codigo-kebab")` y agrega el caso en [src/lib/api-errors.ts](src/lib/api-errors.ts).

**Llamadas desde el cliente:** usa `authedFetch()` de [src/lib/api.ts](src/lib/api.ts) (adjunta el access token de Supabase Auth). No uses `fetch` directo a `/api/*`. Además alimenta el indicador global de actividad ([src/lib/actividad.ts](src/lib/actividad.ts): «Cargando… / Guardando… / Guardado / No se guardó» en el Topbar y la barra de progreso arriba): GET cuenta como carga y lo demás como guardado. Un POST que solo lee lleva `{ actividad: "carga" }`; un sondeo de fondo, `{ actividad: "silenciosa" }`. Un guardado de varios pasos (escribir y recargar) va dentro de `conActividad("guardado", …)` para que cuente como uno.

**Fuentes externas lentas** (Apps Script: calendario, recordatorios, hojas de ROI; tardan de 3 a 25 s): pásalas por `conCache` de [src/lib/cacheServidor.ts](src/lib/cacheServidor.ts) — copia fresca, copia vigente que se sirve al instante y se renueva en segundo plano, y la última copia si la fuente falla. `persistir` la guarda también en la tabla `cache_externo` (solo datos chicos). Lo que se guarda como histórico (el cron semanal) va siempre a la fuente (`fresco`).

**Pantallas en vivo** (lo que otro usuario cambia aparece solo): cada tabla compartida tiene triggers que avisan por el canal privado `pmo-cambios` de Supabase Realtime ([supabase/migrations/20261222170000_avisos_en_vivo.sql](supabase/migrations/20261222170000_avisos_en_vivo.sql)); el aviso trae solo la tabla, el tablero y la pestaña que hizo el cambio, y cada pantalla vuelve a pedir lo suyo a `/api` en silencio ([src/lib/enVivo.ts](src/lib/enVivo.ts), [src/components/EnVivo.tsx](src/components/EnVivo.tsx)).
- Tabla nueva con datos que se ven en pantalla → sus dos triggers en una migración (como en esa) y su nombre en `TABLAS_DE_TABLERO` / `TABLAS_GLOBALES` de [src/lib/enVivoTablas.ts](src/lib/enVivoTablas.ts) (una prueba compara las listas con la migración).
- Ruta GET nueva que muestre datos compartidos → en `RUTAS` de enVivoTablas.ts, con las tablas de las que depende.
- En la pantalla: `useCarga` ya se mantiene sola; una carga propia usa `useRecargaEnVivo({ url, cargar, aplicar })` con la lectura silenciosa (`pedirJson(url, "silenciosa")`). Una página que muestra el dashboard llama `useDashboardEnVivo()`.
- Los cambios de la misma pestaña no recargan (la pantalla que los hizo ya los muestra). Un editor en línea no guarda al salir si no se cambió nada: si no, pisaría el cambio de otro que llegó en vivo mientras estaba abierto.

**Consultas a Supabase en paralelo:** `Promise.all([unwrap(await a), unwrap(await b)])` NO es paralelo (el `await` de `a` termina antes de crear `b`); usa `leer(a)` / `leerFilas(a)` de [src/lib/supabase-admin.ts](src/lib/supabase-admin.ts). Cada vuelta a la base cuesta ~100–200 ms: en rutas que corren a menudo (abrir un tablero, cada cambio), junta las lecturas que no dependen entre sí.

**Permisos:** todo pasa por el catálogo de [src/lib/registry.ts](src/lib/registry.ts).
- Página nueva → una entrada en `PAGES` (y la carpeta en `app/(app)/`). Aparece sola en sidebar, editor de roles y gating.
- Capacidad nueva (editar metas, aprobar fechas…) → una entrada en `ACTIONS` y `requireAction` en el handler. Admin la tiene siempre; a otros roles se les otorga desde `/roles`.
- Roles y grupos del menú son **dinámicos** (Supabase), no se definen en código. `resolvePermissions(stored, groups)` y `buildNav(perms, groups)` siempre reciben la lista de grupos.

**UI:** reutiliza [src/components/ui.tsx](src/components/ui.tsx) (`Loader`, `ErrorBox`, `StatCard`, `Pill`, `EstadoPill`, `SectionHeader`, `FilterReset`, …) y [src/components/Modal.tsx](src/components/Modal.tsx). Colores siempre con variables de tema (`var(--text-muted)`, `var(--ok)`, `var(--warn)`, `var(--bad)`, `var(--accent)`…), nunca hex sueltos, para que funcionen tema claro y oscuro. La paleta de reportes ejecutivos/PDF vive en [src/lib/reportTheme.ts](src/lib/reportTheme.ts).

**Tests:** la lógica nueva en `lib/` lleva su `*.test.ts` al lado (fechas, días hábiles, dinero, KPI, reglas de plantillas). Compara montos en centavos para evitar ruido de punto flotante.

## Dominio — lo que no se deduce del código

- **VALOR** = fases del proyecto: **V**aluación (1), **A**probación (2), **L**aunch (3), **O**peración / Implementación (4), **R**esultado / Beneficio (5).
- **Fuentes (tableros de la app, antes boards de Monday):** el tablero de Iniciativas (INI), el de Requerimientos (REQ, se muestra como "PML"), Estrategia y un tablero por proyecto (`PM-XXX`). Se leen con la forma de los boards de Monday (`BoardItem`, en `features/tableros/datos/fuente-dashboard.ts`) para que los procesadores no cambien; para leer columnas usa los helpers de [src/lib/board-cols.ts](src/lib/board-cols.ts) (`colText`, …) en vez de recorrer `column_values` a mano. Los ids de Monday (`monday_board_id`, `monday_item_id`) se conservan: son la llave de las bases del EVM, atribuciones, On Hold, Clase y NPS.
- **Tres plantillas de board de proyecto** conviven. La tercera, *VALOR Lite* (PM-015, PM-016), nombra los grupos con letra (`L | Launch`). Cualquier regla que mire el nombre de un grupo debe pasar por `sinLetraDeFase` / `isFase1..5` ([src/lib/dashboard.ts](src/lib/dashboard.ts)), `esPlantillaLite` ([src/lib/proj.ts](src/lib/proj.ts)) y `valorStageOf` ([src/lib/valorStepper.ts](src/lib/valorStepper.ts)); no compares strings de grupo a mano.
- **KPIs principales:** EVM (SPI/CPI), Beneficio $ Confirmado, Calidad de Entregas, Cumplimiento de Entrega, NPS. El cron semanal (`/api/cron/weekly-snapshot`, lunes 8:00 Guatemala = `0 14 * * 1` UTC) los guarda como histórico y debe producir **los mismos números** que las tarjetas de Control Tower: si cambias un cálculo, cámbialo en la función compartida, no en la página.
- **Fechas:** zona horaria `America/Guatemala` (UTC-6, sin horario de verano). Los días hábiles descuentan asuetos ([src/lib/holidays.ts](src/lib/holidays.ts), [src/lib/business.ts](src/lib/business.ts)).
- **Roles de negocio:** PM, CKU, PKU, Sponsor. La vista de cada uno se recorta en `players.ts` y `sponsorScope.ts`.

## Seguridad

- `.env.local` nunca se versiona (está en `.gitignore`); la plantilla es `.env.example`. Si agregas una variable, agrégala ahí con un comentario.
- Auth: el servidor verifica el access token de Supabase (`verifyRequest` en [src/lib/auth-server.ts](src/lib/auth-server.ts), con `auth.getClaims`) y exige el dominio `@c807.com`. Para datos usa `requireSession` / `requireAction` / `requirePage` (rechazan cuentas en espera); `verifyRequest` a secas solo en `/api/me` y `GET /api/groups`. Excepciones sin sesión: la encuesta pública por token, el cron (protegido por `CRON_SECRET`) y la vista pública de una prioridad de Gerencia General (`/prioridad/<nombre>`, decisión del usuario 2026-12-29: todo de lectura salvo los acuerdos, que se registran y cierran sin sesión por `/api/prioridad-publica/acuerdos` y quedan como «Vista pública», con tope por hora; datos en [src/lib/prioridadPublicaServidor.ts](src/lib/prioridadPublicaServidor.ts)). Su versión en JSON, `/prioridad/<nombre>/datos` (EVM, avance y acuerdos), también es sin sesión, solo de lectura y con CORS abierto para que la lea otra página.
- La base solo se toca desde el servidor (`getSupabaseAdmin()`, secret key). Todas las tablas tienen RLS sin políticas y sin permisos para `anon`/`authenticated`: con la publishable key no se lee nada. Tabla nueva → migración en `supabase/migrations/` con el mismo patrón (RLS + revoke), regenerar [src/types/supabase.ts](src/types/supabase.ts) y su lectura/escritura en `store.ts` (traducción fila → tipo en `storeRows.ts`, con tests).
- Cuentas: registro abierto pero **En espera** (sin rol) hasta que un Admin asigna uno; `requireSession` lo bloquea en el servidor (`pending-approval`).

## Git

- Este directorio (`pmo-app/`) es el repo real: rama `main`, remoto `github.com/cesarvasz/pmo-control-tower`. El repo padre (`PMO CT/`) es solo un contenedor local sin remoto.
- Mensajes de commit en español, con el formato `Área: qué cambia` en la primera línea (p. ej. `Implementación: metas por cliente (Vol × CM1) y % de meta alcanzada`) y un cuerpo que explique el porqué y las decisiones.
- **No hagas push a `main`** salvo que el usuario lo pida explícitamente. Se prueba primero en localhost.
