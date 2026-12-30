# Tableros propios — diseño

Objetivo: que la app tenga sus propios tableros (boards) guardados en Supabase y deje de depender
de Monday. Los tableros son **libres** (cada quien agrega columnas y grupos), y cualquier tablero
se puede **guardar como plantilla** para reusarlo.

Decisiones tomadas (2026-11-10):

1. **Una sola columna "Persona"**, siempre ligada al directorio de personas (el Directorio RH
   pasa a ser una tabla de la app). Se acaba la diferencia entre *people* y relación a RH.
2. **Roles de columna y categorías de status**: las métricas leen por rol (Fecha límite, Costo…),
   nunca por nombre ni id de columna.
3. **Importación tal cual**: los 19 tableros de Monday se importan con su estructura actual;
   solo se les asignan roles. Ordenarlos en plantillas limpias es opcional y posterior.
4. **Permisos con "solo lo mío"**: además de permisos por rol y por columna, un rol puede
   limitarse a los elementos donde la persona es responsable.
5. **Extensible**: agregar o quitar funcionalidades (tipos de columna, roles, vistas, acciones)
   debe ser agregar o quitar un módulo, sin tocar el resto.

6. **Todo en una sola página de prueba** (instrucción del 2026-11-10): mientras se construye,
   Tableros vive solo en `/tableros`, con una pestaña por funcionalidad, **sin tocar la estructura
   de la app**. No está en el menú (`registry.ts`), sus acciones no están en `ACTIONS` (las tiene
   quien tiene `manage_roles`, ver `dominio/acciones.ts`) y no cambia ninguna métrica. Las
   pestañas salen del registro `ui/pestanas.ts`. Al terminar se conecta al menú y a las métricas.

---

## 1. Lo que hay hoy en Monday (estudio del 2026-11-10)

19 tableros de proyecto en 5 generaciones de la plantilla VALOR, más 4 de catálogo.

| Generación | Tableros | Fases | Subitems |
|---|---|---|---|
| VALOR clásico | PM-001, 002 | grupos Valuación / Aprobación / Launch \| Lanzamiento / Operación / Revisión | Actividades |
| VALOR Desarrollo | PM-003 a 009 | ídem, "Launch \| Desarrollo" | Hitos de desarrollo (PMS ID, Owner, Developer, TLD) |
| VALOR nueva plantilla | PM-010 a 014 | ídem clásico; items con Type HITO/ENTREGABLE/STEP | Actividades (Type ACTIVIDAD/HITO) |
| VALOR Lite | PM-015 a 018 | grupos con letra V \| A \| L \| O \| R | Actividades (PM-016 sin subitems) |
| Programa | PM-019 | grupos por cuenta; la fase va en columna "Fase VALOR" | — |

Catálogos: Iniciativas (embudo), PML / VALOR Lite (requerimientos), Directorio RH (personas),
Estrategia. Tipos de columna en uso: números, fecha, fórmula, dropdown, archivo, people, status,
timeline, relación, espejo, checkbox, texto, texto largo, email, id, creation log, hora.
Sin uso: *Dependent On* (0/434), *Completion Status*, columnas "link to Duplicate of…".

---

## 2. Principio de extensibilidad: todo es un registro

Igual que hoy `src/lib/registry.ts` es el catálogo de páginas y acciones, los tableros se arman
con **registros**: listas en código donde cada entrada es un módulo independiente. Agregar una
funcionalidad = agregar una entrada; quitarla = quitar la entrada (los datos se conservan).

| Registro | Qué contiene | Ejemplo de cómo crece |
|---|---|---|
| `TIPOS_COLUMNA` | cada tipo de columna: cómo se valida, guarda, muestra, edita, filtra, ordena e importa de Monday | agregar "Moneda" o "Calificación ⭐" |
| `ROLES_COLUMNA` | los roles que pueden tener las columnas y qué tipos aceptan | agregar rol "Riesgo" para un KPI nuevo |
| `CATEGORIAS_STATUS` | hecho / en curso / atascado / fuera de medición / en pausa | agregar "en revisión" |
| `VISTAS` | maneras de ver un tablero: Tabla, Gantt… | agregar Kanban o Calendario |
| `ACTIONS` (el actual) | acciones con permiso | "Administrar plantillas" |
| `CATEGORIAS_TABLERO` | proyecto, PML, iniciativas, estrategia, libre — y qué roles pide cada una | agregar "Programa" |

### Estructura de carpetas

```
src/features/tableros/
  dominio/                 ← lógica PURA (sin red ni BD), con tests
    tipos-columna/
      index.ts             ← el registro TIPOS_COLUMNA
      texto.ts  numero.ts  fecha.ts  timeline.ts  status.ts  dropdown.ts
      persona.ts  checkbox.ts  archivo.ts  formula.ts  relacion.ts  espejo.ts ...
    roles.ts               ← ROLES_COLUMNA + CATEGORIAS_STATUS
    formulas.ts            ← evaluador seguro de fórmulas (nunca eval)
    permisos.ts            ← puede(usuario, acción, tablero, columna, elemento)
    plantillas.ts          ← tablero → plantilla y plantilla → tablero
    metricas.ts            ← ADAPTADOR: tablero → ProjItem (lo que ya usan las métricas)
    importar-monday.ts     ← copia de Monday → tablero
  datos/                   ← SOLO SERVIDOR: lectura/escritura en Supabase
  ui/
    pestanas.ts            ← registro de pestañas de /tableros (una por funcionalidad)
    vistas/  index.ts (registro VISTAS)  tabla/  gantt/
    celdas/  (un editor por tipo de columna, registrado junto al tipo)
src/app/(app)/tableros/    ← la página de prueba (solo arma las pestañas)
src/app/api/tableros/      ← rutas del servidor (todas pasan por datos/puerta.ts)
```

Cada tipo de columna es un objeto con la misma forma:

```ts
interface TipoColumna<V, C> {
  clave: string;                 // "fecha"
  etiqueta: string;              // "Fecha"
  config: { defecto: C; validar(c: unknown): C };   // ej. etiquetas de un status
  valor:  { validar(v: unknown, c: C): V | null; texto(v: V, c: C): string; comparar(a: V, b: V): number };
  calculado?: (elemento, tablero) => V;             // fórmula, espejo: no se guardan
  desdeMonday?: (columnaMonday, valorMonday) => V;  // para la importación
}
```

La UI registra aparte su editor de celda para cada `clave`, así el dominio no depende de React.

---

## 3. Modelo de datos (Supabase)

Igual que el resto del esquema: RLS activo, sin políticas, solo el servidor (service_role) lee
y escribe; los permisos se revisan en una sola puerta en el servidor.

| Tabla | Para qué | Campos clave |
|---|---|---|
| `personas` | Directorio (antes Directorio RH) | nombre, email, tipo (CKU, Sponsor, Dev interno…), rol, TLD, hrs_mes, activo, `app_user_id` (liga con el login → "solo lo mío"), `monday_item_id` |
| `tableros` | Cada tablero | nombre, código (PM-001), categoría, `plantilla_id`, archivado, `monday_board_id` |
| `tablero_grupos` | Grupos / fases | título, color, orden, `fase` (V/A/L/O/R opcional) |
| `tablero_columnas` | Columnas de items y de subitems | `nivel` (item/sub), título, `tipo`, `rol`, `config` jsonb (etiquetas, opciones, fórmula, tablero destino…), orden, ancho, oculta |
| `elementos` | Items y subitems en una sola tabla | `tablero_id`, `grupo_id`, `parent_id`, nombre, orden, `valores` jsonb `{columna_id: valor}`, `responsables uuid[]`, creado/actualizado/archivado, `monday_item_id` |
| `elemento_comentarios` | Bitácora (antes Updates) | elemento, autor, texto, fecha |
| `elemento_archivos` | Archivos (Supabase Storage) | elemento, columna, ruta, nombre, tamaño |
| `tablero_historial` | Quién cambió qué y cuándo (trigger) | elemento, columna, antes, después, persona, fecha |
| `plantillas` | Plantillas reutilizables | nombre, descripción, versión, `definicion` jsonb (grupos, columnas con roles, items base), creada desde qué tablero |
| `tablero_permisos` | Permisos por rol | ver abajo |

Por qué `valores` en jsonb y no una columna de BD por cada columna del tablero: agregar o quitar
una columna del tablero es solo agregar o quitar una fila en `tablero_columnas`; no hay migración.
`responsables` es una copia indexada de la columna con rol Responsable, para filtrar rápido
"lo mío" sin recorrer el jsonb.

### Valor guardado por tipo

| Tipo | Valor | Tipo | Valor |
|---|---|---|---|
| texto, texto largo, email | `"…"` | status | `"id-etiqueta"` |
| número | `123.5` | dropdown | `["id", …]` |
| fecha | `"2026-11-10"` | persona | `["persona-uuid", …]` |
| timeline | `{ "desde": "…", "hasta": "…" }` | relación | `["elemento-uuid", …]` |
| checkbox | `true` | archivo | `["archivo-uuid", …]` |
| fórmula, espejo | (se calculan, no se guardan) | id automático | (lo da la app) |

### Roles de columna

Status · Responsable · Plan (inicio–fin) · Fecha límite · Nueva fecha límite · Fin real ·
Costo · Beneficio · Esfuerzo planeado · Esfuerzo real · Tipo (HITO / ENTREGABLE / ACTIVIDAD) ·
Fase VALOR. Cada categoría de tablero dice qué roles necesita para medirse (un proyecto sin
columna con rol Fecha límite no puede medir Cumplimiento, y la app lo avisa).

La fase sale del grupo (`tablero_grupos.fase`) o de una columna con rol Fase VALOR (caso PM-019).

---

## 4. Permisos

Tres capas, todas revisadas en `dominio/permisos.ts` (función pura, con tests) y aplicadas en una
sola puerta del servidor:

1. **Acciones globales** (registro actual `ACTIONS`): crear tableros, administrar plantillas,
   administrar el directorio de personas.
2. **Por tablero o categoría** (`tablero_permisos`: rol + tablero o categoría):
   - nivel: `ver` · `editar valores` · `editar estructura` (columnas, grupos) · `administrar`
   - `columnas_editables`: lista de roles/columnas que puede editar (vacío = todas)
   - `solo_lo_mio`: solo ve y edita elementos donde su persona está en `responsables`
3. **El dato**: la persona del usuario sale de `personas.app_user_id` (se liga por email al entrar).

Ejemplo — rol Developer en categoría "proyecto": `editar valores`, columnas = [Status, Fin real],
`solo_lo_mio` = sí → ve sus hitos y solo puede marcar status y fecha de fin.

---

## 5. Métricas: un solo adaptador

`dominio/metricas.ts` convierte un tablero al mismo `ProjItem` que hoy produce `projProcess`
(leyendo por rol). Cómo (hecho en Fase 2): el tablero se pasa a la forma de Monday (`MondayItem[]`)
emitiendo cada rol con el título que espera `projProcess` ("Limit Date", "Cost $", "CPM"…), las
etiquetas de status propias por su categoría ("Listo" → "Done") y conservando los ids de Monday en
lo importado (bases del EVM y atribuciones están guardadas por ese id); luego se usa el MISMO
`projProcess`. Igual que hoy, la fecha límite sale del fin del Plan si no hay columna propia y el
costo de Esfuerzo real × 9, por eso la categoría Proyecto acepta esos roles como alternativa.
`dominio/paridad.ts` compara ProjItem por ProjItem; en la app: botón "Comparar con Monday". Así Control Tower, Players, Portafolio, EVM y reportes **no cambian** y
funcionan a la vez con proyectos que siguen en Monday y con tableros de la app durante la
transición. Cuando ya no quede nada en Monday se retira `projProcess` y `monday-cols.ts`.

---

## 6. Importación desde Monday

Fuente: la copia que ya existe en Supabase (`monday_boards` / `monday_items`). Antes de importar,
la copia se completa con lo que falta:

- ids ligados de relaciones (para saber a qué persona apunta "Responsible")
- valor crudo de *people* (para ligar al directorio)
- bitácora (Updates) y archivos (descargados a Storage; los enlaces de Monday vencen)

Importar = un tablero de la app por cada board, con sus mismas columnas y grupos, más roles
asignados por un mapa por generación (revisable a mano antes de confirmar). Las 5 fórmulas en
uso se pasan al evaluador propio. Monday **no** queda de solo lectura al importar: sigue vivo
durante la convivencia (Fase 5, sección 8) y solo se congela en el corte (Fase 7).

---

## 7. Plan por fases

| Fase | Entrega | Cómo se valida |
|---|---|---|
| **0 · Base** ✓ | Registros, tablas, motor de permisos, `personas` importado del Directorio RH y ligado a usuarios. Página `/tableros` con pestañas Directorio, Permisos, Catálogo y Plan | tests del dominio + `TABLEROS_IT=1 npx vitest run src/features/tableros/datos/personas.integration.test.ts` (84 personas, 10 ligadas, 2ª corrida sin cambios) |
| **1 · Tablero** ✓ | Vista Tabla editable (pestaña Tableros): grupos, subitems, tipos básicos (texto, número, fecha, timeline, status, dropdown, persona, checkbox), crear/editar columnas y grupos, roles, historial (`tablero_historial`, función `tablero_cambiar_valor`). Todo cambio entra por el registro `datos/operaciones.ts`; los permisos por columna y "solo lo mío" ya se aplican en la puerta | `TABLEROS_IT=1 npx vitest run src/features/tableros/datos/tableros.integration.test.ts` (crea un tablero, lo usa y lo borra) |
| **2 · Plantillas + piloto** ✓ | Guardar como plantilla / crear desde plantilla (pestaña Plantillas); importar de Monday (`dominio/importar-monday.ts`, piloto PM-013: 31 elementos, 123 subelementos); adaptador de métricas y "Comparar con Monday" | `TABLEROS_IT=1 npx vitest run src/features/tableros/datos/piloto.integration.test.ts`: 0 diferencias en todos los ProjItem; EVM, salud y entregas idénticos |
| **3 · Completo** ✓ | Fórmulas (`dominio/formulas.ts`: parser propio, sintaxis de Monday + español; `dominio/calculos.ts` calcula fórmula/espejo/archivo y detecta ciclos; una fórmula puede tener rol si devuelve lo que el rol pide), espejo (dato del directorio o de un tablero ligado), relación entre tableros, bitácora (`elemento_comentarios`) y archivos (`elemento_archivos` + bucket privado `tableros`, subida directa con URL firmada). Importar trae fórmulas y espejos; "Traer bitácora y archivos" trae Updates y documentos de Monday (`datos/importar-extras.ts`) | piloto PM-013: 0 diferencias, fórmulas verificadas en 128 elementos, 68 actualizaciones y 9 archivos; prueba de punta a punta con un archivo real en Storage |
| **4 · Migración** ✓ | Pestaña Migración: Estrategia → Iniciativas → PML → 19 proyectos (orden por las relaciones); relaciones a tableros importados y espejos sobre ellas; tipos automáticos ID (autonumérico con prefijo, el "Item ID") y Creado (el "Creation log"); volver a importar conserva ids, permisos y lo que apunta al tablero; las columnas importadas conservan su id de Monday (Iniciativas y PML se procesan por id); personas fuera del directorio = aviso. Vista Gantt (registro `ui/vistas`) | `TABLEROS_IT=1 npx vitest run src/features/tableros/datos/portafolio.integration.test.ts`: 22 boards con 0 diferencias salvo una explicada (PM-018: Cost $ = esfuerzo × 9 + Costo adicional; la app de hoy ignora el adicional) |
| **5 · Convivencia** | Monday sigue vivo. Cada hora se trae todo de Monday a los tableros ya creados **sin rehacerlos** (sección 8): Monday manda en los datos, la app en el modelo. Bitácora, archivos, directorio y boards nuevos incluidos. Registro de corridas, «Sincronizar ahora» y paridad diaria en la pestaña Migración. Primero corre en local; en producción, con pg_cron + pg_net cuando se autorice subir. También se cierran huecos: adjuntos dentro de la bitácora, personas que faltan en el directorio | una semana de corridas sin errores; lo modelado en la app sobrevive a las sincronizaciones; la paridad diaria solo muestra las diferencias que se buscan a propósito al modelar |
| **6 · Conectar la app** (en curso, sección 10) | Interruptor `FUENTE_DATOS=monday\|tableros`: la app lee las métricas de los tableros (datos de hasta 1 h, o al momento con «Sincronizar ahora»). Mientras dure la convivencia, lo que la app escribe (status, actualizaciones) sigue yendo a Monday y dispara la sincronización de ese board. Menú y acciones en `ACTIONS`/roles (toca la estructura de la app: requiere el visto bueno) | comparación del dashboard completo con las dos fuentes (EVM, salud, Control Tower, Players, CKUs, Portafolio) |
| **7 · Corte** | Cuando el modelo esté listo: se detiene la sincronización, se desbloquean los valores ligados, las escrituras van a los tableros, Monday solo lectura → exportación final a Storage → se apagan la copia, el cron y la clave de Monday | paridad final 0; respaldo semanal de la base y de Storage |

---

## 8. Convivencia con Monday (Fase 5)

Decisión del 2026-11-11: Monday **no** se apaga todavía. Mientras se modela la data en la app, cada
hora se trae todo de Monday a la estructura ya creada. Cuando el modelo quede como se quiere, se
desconecta Monday (Fase 7). Regla general: **Monday es dueño de los datos; la app es dueña del modelo.**

"Volver a importar" (Fase 4) no sirve para esto: borra el tablero y lo rehace, así que perdería lo
modelado, la bitácora y los archivos. La sincronización **fusiona**:

| Lo trae de Monday (Monday manda) | No lo toca (la app manda) |
|---|---|
| Elementos y subelementos, por id de Monday: los nuevos se crean; nombre, grupo y padre se actualizan; los borrados o archivados en Monday se **archivan** (no se borran) | Columnas creadas en la app, y las fórmulas, espejos y relaciones (aunque vengan de Monday, vale la expresión que se deje en la app) |
| Valores de las columnas ligadas (las que tienen id de Monday), convertidos por el **tipo que tenga la columna en la app** (si un Texto se cambia a Persona, el valor de Monday se convierte a Persona) | Título, rol, tipo, orden y configuración de cada columna; nombres y orden de los grupos; categoría, permisos y plantillas |
| Etiquetas nuevas de status/dropdown (se agregan; las ya modeladas no cambian) | Columnas ligadas que se archiven en la app: no vuelven |
| Columnas nuevas en Monday: se agregan al final, sin rol (la corrida las lista en Migración para decidir qué hacer con ellas) | Elementos creados en la app (sin id de Monday) |
| Bitácora y archivos nuevos (solo lo que falta; una actualización editada en Monday se actualiza) | Comentarios y archivos agregados en la app |
| Directorio RH → `personas` (sin deshacer los ligados a mano) | |
| Boards nuevos en Monday (p. ej. PM-020): se importan solos y aparecen en Migración | |

- **Sin conflictos:** mientras dure la convivencia (`tableros.sincroniza_monday`), lo que viene de
  Monday es de solo lectura en la app: valores de las columnas ligadas (marca **M** en el encabezado),
  nombre, grupo y archivado de sus elementos, sus archivos y actualizaciones, y archivar un grupo con
  elementos de Monday. Lo decide `esDatoDeMonday` (dominio/tablero.ts): la UI lo usa para no ofrecer
  la edición y `datos/operaciones.ts` lo exige (409). Las columnas propias de la app y los elementos
  creados aquí sí se editan. Lo que entra de Monday queda en el historial como «Monday
  (sincronización)», solo cuando el valor cambió.
- **Cómo funciona:** `dominio/sincronizar.ts` (puro, con tests en `fase5.test.ts`) compara lo que hay
  hoy en la copia `monday_*` (pasado a definición por `importar-monday.ts`, igual que al importar)
  con el tablero, CON lo archivado, y devuelve un plan; `datos/sincronizar.ts` lo aplica. Los grupos
  se reconocen por su clave de Monday (`tablero_grupos.monday_group_id` = su título allá), así que
  renombrarlos aquí no los duplica; las etiquetas de Status/Lista van por id (renombrarlas aquí se
  respeta). Los valores se comparan en forma canónica (jsonb reordena las llaves), así que una
  corrida sin cambios en Monday no escribe nada.
- **La corrida** (`correrSincronizacion`): copia de Monday completa (`sincronizarTodo`, ~25 s) →
  directorio → cada board en orden (Estrategia → Iniciativas → PML → Proyectos; los nuevos se
  importan) → bitácora y archivos (solo lo nuevo, más el texto de las actualizaciones editadas) →
  comparación con el procesador real. Un board que falla no frena a los demás. La comparación es un
  reporte: al modelar, las diferencias buscadas a propósito son esperadas.
- **Registro:** tabla `tablero_sincronizaciones` (origen manual/programada, inicio, fin, estado y el
  resultado por board en `resumen`). Un índice único parcial deja **una sola corrida en curso**; una
  que se cortó hace más de 2 h se marca como fallida. La pestaña Migración muestra la última corrida
  (y su avance mientras corre), las anteriores, el resultado por board y «Sincronizar ahora».
  «Rehacer desde cero» (la reimportación de la Fase 4) queda por board, con confirmación, porque
  borra lo modelado.
- **Dónde corre (decisión 2026-11-11: solo local):** `npm run tableros:sincronizar`
  (`scripts/tableros-sincronizar.mjs`, carga el TypeScript con jiti; no necesita el servidor de
  desarrollo) y el Programador de tareas de Windows lo corre cada hora con
  `scripts/tableros-sincronizar.cmd` (bitácora en `%TEMP%\pmo-tableros-sync.log`); solo con la PC
  encendida. «Sincronizar ahora» (POST `/api/tableros/sincronizar`) la corre en el servidor local y
  en Vercel se rechaza. Si algún día se lleva a producción: pg_cron + pg_net cada hora hacia una ruta
  con `CRON_SECRET` (el plan Hobby de Vercel solo permite crons diarios), por tandas para no pasar el
  límite de tiempo de la función.

### Bitácora: respuestas y adjuntos (decisión 2026-11-11)

- **Dónde viven los archivos:** todos en Supabase Storage, bucket privado `tableros`, ruta
  `{tablero}/{elemento}/{id único}/{nombre}`, con su fila en `elemento_archivos`. Esa fila dice si
  el archivo es de una **columna** (`columna_id`) o de un **comentario** de la bitácora
  (`comentario_id`; nunca de los dos, hay un check). Se bajan con un enlace firmado de 2 minutos,
  después de revisar que la persona puede ver el elemento.
- **Lo que trae de Monday:** las actualizaciones con sus adjuntos (también las que solo tienen
  archivos, con texto vacío), y las **respuestas** (`elemento_comentarios.respuesta_a`; Monday solo
  anida un nivel). El tipo `Reply` de Monday no tiene `assets`: los adjuntos de una respuesta salen
  del `data-asset_id` de las imágenes de su HTML y se piden con `assets(ids:)`. Cada archivo se
  reconoce por su id de Monday (`monday_asset_id`), así que cada corrida solo baja lo nuevo.
  Simulacro del 2026-11-11: 1530 actualizaciones, 4 respuestas, 1067 adjuntos (248 MB).
- **Lo que se sube en la app:** un comentario puede ir solo con archivos; se responde a una
  actualización (no a otra respuesta); hasta 10 archivos de 50 MB por comentario, subidos directo
  del navegador a Storage con URL firmada. Solo quien escribió el comentario le adjunta archivos.
  Quedan solo en la app: la sincronización va de Monday hacia la app, no al revés.
- **Borrar:** un adjunto lo borra quien lo subió o un Admin; borrar un comentario se lleva sus
  respuestas y los archivos de todos (también de Storage). Lo que vino de Monday no se borra
  mientras el tablero se sincroniza.
- **Después del corte** hay que respaldar Storage aparte: los respaldos de la base no lo incluyen.

### Diferencias decididas con Monday

`dominio/paridad.ts::DIFERENCIAS_EXPLICADAS` lista las diferencias que ya se decidieron; la
comparación las aparta con su motivo y no las cuenta. Hoy una: **PM-018** — el costo es
`Effort Spent × 9 + Costo adicional $`. Monday no entrega el resultado de las fórmulas y la
app de hoy usa un respaldo que ignora el adicional; el tablero aplica la fórmula completa, **como
se ve en Monday** (decisión del 2026-11-11). Cuando Control Tower lea los tableros (Fase 6), el
EVM de PM-018 bajará a lo que Monday muestra.

## 9. Preparación de la Fase 6: el dashboard leído de Supabase

La app arma TODO desde un solo objeto: `fetchDashboardRaw()` (Monday) → `buildDashboardData()` →
Control Tower, Players, Portafolio, Proyectos… Por eso basta con dar el mismo `DashboardRaw` desde
Supabase:

- `datos/fuente-dashboard.ts::dashboardRawDesdeTableros()` arma el `DashboardRaw` con los
  tableros (Estrategia, Iniciativas, PML y los de categoría Proyecto, vía
  `tableroAMondayItems`) y el directorio (`dominio/dashboard.ts::personasAHrItems`: `personas`
  con los mismos ids de columna del board Directorio RH). Lo que no viene de Monday (bases del
  EVM, atribuciones, On Hold, Clase, NPS) se lee igual que hoy. La app lo usa con el interruptor
  `FUENTE_DATOS` (sección 10).
- `compararDashboardCompleto()` arma el `DashboardData` con la copia de Monday y con los tableros
  y los compara (`dominio/dashboard.ts::compararDashboard`): Iniciativas, PML, Proyectos (elementos
  y tableros), Estrategia, Directorio, y los indicadores del Control Tower (EVM, Calidad,
  Cumplimiento, NPS, los mismos del histórico semanal). Las diferencias decididas (PM-018) y las
  personas fuera del directorio no cuentan. Botón «Comparar dashboard» en Migración y
  `TABLEROS_IT=1 npx vitest run src/features/tableros/datos/dashboard.integration.test.ts`.
- Resultado del 2026-11-11: **sale igual**. EVM 85, Calidad 42, Cumplimiento 64 y NPS 41 con las
  dos fuentes; 1744 elementos de proyecto, 44 iniciativas, 31 PML, 23 estrategias y 80 personas
  del directorio idénticos. Avisos: «JC Rodas», «Rafael Toruño» y «Deleted outdated pending user».
  «Tablero Prueba con Plantilla» (categoría Proyecto, nacido en la app) no llega a la app mientras
  dure la convivencia (sección 10).
- No entran el calendario, la hoja ni el ROI (Apps Script y Sheets): no dependen de la fuente.

## 10. Fase 6: la app lee de los tableros (en curso desde el 2026-11-11, solo en local)

- **Interruptor:** `FUENTE_DATOS=monday|tableros` (`lib/fuenteDatos.ts`; sin definir = Monday). En
  local está en `tableros` (`.env.local`); en Vercel no está definida, así que producción y el cron
  semanal siguen leyendo de Monday. Volver atrás = `FUENTE_DATOS=monday` (el servidor de
  desarrollo recarga `.env.local` solo). La pestaña Migración dice qué fuente usa el servidor.
- **Qué cambia de fuente** (todo en `lib/monday.ts`, las páginas no se tocan):
  - `fetchDashboardRaw` → `fuenteMondayDesdeTableros()`: Iniciativas, PML, Proyectos, Estrategia y
    el directorio salen de los tableros; calendario, hoja y recordatorios siguen de Apps Script.
    `fetchedAt` («Actualizado:» del Topbar) es cuándo empezó la última sincronización: de
    cuándo son los datos de Monday. Tarda ~6 s (Monday: ~47 s).
  - `fetchProjBoardConContexto` (refresh de un board, `/api/dashboard/board/[id]`) →
    `proyectoDesdeTableros()`: solo ese tablero, Iniciativas y el directorio.
  - `fetchHrItems` (rol de quien responde una encuesta) → el directorio de la app.
- **Escrituras durante la convivencia:** ya no hay. El status y la bitácora de los proyectos se
  escriben en su tablero; la página /proyectos (que escribía en Monday) se quitó el 2026-12-22 con
  el grupo «Portafolios». Un proyecto que sigue sincronizado con Monday se edita en Monday. `completarDatosDeEscritura` (correo de cada item y board **oculto** de cada
  hito, sacados de la copia) sigue en el armado del dashboard, pero ya nadie escribe con esos datos.
- **Lo que no llega a las páginas:** ningún tablero nacido en la app, de ninguna categoría (p. ej.
  «Tablero Prueba con Plantilla», o un segundo tablero de Iniciativas o PML): las páginas leen solo
  los que vienen de Monday, así se puede modelar en tableros nuevos sin que los usuarios lo vean.
- **Orden de los proyectos:** el de la carpeta de Monday (`monday_boards.orden`, lo llena la copia
  en cada corrida), como hoy; los que no tienen, al final por nombre. En la Fase 7 hay que pasarlo
  a los tableros.
- **Verificación del 2026-11-11** (`fetchDashboardRaw` con las dos fuentes, Monday en vivo):
  EVM 85, Calidad 42, Cumplimiento 64 y NPS 41 iguales; 1743 elementos, 44 iniciativas, 31 PML,
  23 estrategias, 21 proyectos y 80 personas iguales, en el mismo orden; correo, board oculto y
  columna de status iguales en los 1743 items/hitos. Solo difieren los avisos de personas fuera
  del directorio y la diferencia decidida de PM-018. `TABLEROS_IT=1 npx vitest run
  src/features/tableros/datos/dashboard.integration.test.ts` cubre el camino de la app y el
  refresh de un board.
- **Falta:** producción (sección 11) y menú/roles cuando se autorice.

## 11. Camino a producción: sincronización en la nube y respaldo (2026-11-12)

Para que en producción los usuarios lean de Supabase mientras se modela en tableros nuevos, la
sincronización tiene que correr fuera de esta PC (de noche se apaga: no hubo corridas de 18:00 a
08:00) y la app no puede quedarse con datos viejos si la sincronización falla.

**Sincronización por pasos (fase A).** Una corrida completa tarda ~4 min de trabajo y en Vercel una
función se corta a los 60 s. La corrida se parte en pasos (`dominio/sincronizar-pasos.ts`): buscar
los boards de Monday → copiarlos de a 3 → cerrar la copia → directorio → por cada board, en orden:
traerlo, su bitácora y archivos, su comparación. La cola de pasos que faltan vive en la corrida
(`tablero_sincronizaciones.pasos`, migración `20261112120000_tableros_sincronizacion_por_pasos`).

- `/api/cron/tableros-sync` (protegida con `CRON_SECRET`): la llama `pg_cron` **cada minuto**.
  Si hay una corrida a medias, la avanza ~35 s (ningún paso tarda más de ~20 s); si no, abre una
  nueva cuando la última empezó hace 60 min o más; si no toca, responde al momento. Una corrida
  queda lista en 6–7 llamadas.
- **Candado** (`trabajando_hasta`, 3 min, se renueva en cada paso): solo una llamada avanza la
  corrida; otra a la vez responde «ocupada». Si la función se corta a medio paso, el paso queda
  intentado y la siguiente llamada lo retoma cuando vence el candado; un paso que se corta 3 veces
  se abandona (queda como error de ese board; si es de la copia o del directorio, la corrida falla).
  Una corrida abierta hace más de 2 h se da por cortada.
- Todo usa el mismo motor: el botón «Sincronizar ahora» (en local la corre entera; en Vercel avanza
  ~35 s y el cron la termina), el script de esta PC (`npm run tableros:sincronizar`, retoma una corrida
  a medias) y la ruta. `sincronizarTodo` (copia de Monday, `/api/cron/monday-sync`) quedó armada con
  las mismas piezas (`abrirCopia`, `copiarBoards`, `cerrarCopia`).
- Origen de cada corrida: «a mano», «programada en esta PC» o «programada en la nube» (`nube`).

**Respaldo automático (fase B).** Con `FUENTE_DATOS=tableros`, la app lee de los tableros solo si la
última sincronización correcta (ok o con errores) empezó hace 2 h o menos (`decidirFuente` en
`lib/fuenteDatos.ts`, `fuenteEfectiva` en `lib/monday.ts`). Si es más vieja, si no se puede consultar
o si leer los tableros falla, lee de Monday y lo deja en el log; vuelve a los tableros sola con la
siguiente sincronización correcta. La pestaña Migración muestra «Respaldo activo» con el motivo.

> **Quitado el 2026-12-22 (salida de Monday, paso 1).** Con todo cortado (0 tableros sincronizados), el respaldo ya no protegía
> nada: solo hacía que, sin sincronización por más de 2 h, la app volviera a pedirle a Monday una copia congelada. Ahora la app lee
> **solo de los tableros** (`fetchDashboardRaw`, `fetchProjBoardConContexto` y `fetchHrItems` en `lib/monday.ts`); se borraron
> `lib/fuenteDatos.ts` (`FUENTE_DATOS`, `decidirFuente`, `conLosDeLaApp`), `fuenteEfectiva`, `cortadosDesdeTableros` y
> `proyectosDeIniciativas`. `fetchedAt` («Actualizado:» del Topbar, «datos al» de Portafolio, el corte de Prioridades) es el momento
> de la lectura, ya no el inicio de la última sincronización. Verificado sin la llave de Monday en el proceso: dashboard completo,
> refresh de PM-013 y directorio, 0 llamadas a Monday; ningún KPI cambia. Pasos siguientes: apagar `tableros-sync` en pg_cron (cuando
> esto esté en producción), borrar el código que solo servía a Monday y quitar las variables `MONDAY_*` de Vercel.
>
> **Paso 2 (2026-12-22, ~16:03 UTC):** `tableros-sync` apagado en pg_cron con `cron.alter_job(1, active := false)` (desactivado,
> no borrado). Última corrida: #972. La tarea de Windows «PMO Tableros - sincronizar Monday» ya estaba deshabilitada. Ese mismo
> día, con el código del paso 3 en producción, el job se borró (`cron.unschedule('tableros-sync')`; queda solo
> `limpiar-historial-cron`) y también el secreto `cron_secret` del Vault, que solo usaba ese job. La variable `CRON_SECRET` de
> Vercel sigue: la usa el cron semanal.
>
> **Paso 3 (2026-12-22): se borró el código de Monday.** Rutas `/api/cron/monday-sync`, `/api/cron/tableros-sync`,
> `/api/tableros/{sincronizar,importar,paridad-dashboard}`, `/api/tableros/tableros/[id]/{comparar,traer-de-monday}`; la copia
> (`lib/mondayMirror*.ts`), la sincronización (`datos/sincronizar.ts`, `dominio/sincronizar*.ts`), la importación
> (`datos/importar*.ts`, `dominio/importar-monday.ts`), la comparación (`dominio/paridad.ts`, `compararDashboard`), los datos para
> escribir en Monday (`completarDatosDeEscritura`), la importación del Directorio RH, las pestañas Migración y Plan de /tableros,
> «Comparar con Monday» y «Traer bitácora y archivos» del tablero, la línea roja/verde de la lista, `mondayFetch` y el script
> `tableros:sincronizar`. Las variables `MONDAY_*` ya no se leen: el tablero de Iniciativas y el de PML se eligen por categoría y el
> Directorio se edita siempre en la app. **Se quedan:** las tablas `monday_*` y `tablero_sincronizaciones` como archivo (la app
> todavía lee de `monday_boards` el orden de los proyectos y los títulos de columna del Directorio), las columnas
> `monday_board_id`/`monday_item_id` (llave de bases, atribuciones, On Hold, Clase y NPS) y la columna `tableros.sincroniza_monday`
> (false en todos).
>
> **Sin `sincroniza_monday` (2026-12-22).** Se quitaron todas las condiciones que la revisaban: `esDatoDeMonday` y los bloqueos de
> «este dato viene de Monday» (operaciones, tablero, bitácora, iniciativas), la marca **M** de las columnas, el aviso «Este tablero se
> sincroniza con Monday», `soloLoDeMonday` (filtro de la convivencia) y las de Actualizar a la plantilla, IDs de elemento y New Limit
> Date. `tableros_usuario` ya no filtra por ella (migración `20261222120000_tableros_usuario_sin_sincroniza_monday.sql`; mismo
> resultado para los 10 usuarios). La app ya no la lee ni la escribe. Con ese código en producción, la columna se borró de la base
> (migración `20261222130000_tableros_sin_sincroniza_monday.sql`; los 47 tableros la tenían en `false`). Lo que este documento
> dice más abajo sobre `sincroniza_monday` es historia del corte.
>
> **Sin lecturas de `monday_boards` (2026-12-22).** Lo último que la app leía de la copia de Monday: el orden de los proyectos
> (pasó a `tableros.orden`, migración `20261222140000_tableros_orden.sql`, con los mismos números; sin orden = al final por
> nombre, como antes) y los títulos de columna del Directorio RH (constante `COLUMNAS_RH` en `dominio/dashboard.ts`, con los
> mismos ids que leen los procesadores). Comparado antes/después: orden de proyectos y directorio idénticos. Desde aquí las
> tablas `monday_boards`, `monday_items`, `monday_sync_runs` y `tablero_sincronizaciones` no las lee nadie.
>
> **Copia de Monday borrada (2026-12-22).** Con ese código en producción se borraron las cuatro tablas y las funciones
> `mirror_guardar_board` y `mirror_desactivar_boards` (migración `20261222150000_borrar_copia_monday.sql`). La última corrida de
> la sincronización fue el 2026-12-22 a las 15:37 UTC. Respaldo en JSON, fuera del repo: `PMO CT/respaldos/copia-monday-2026-12-22`
> (48 boards, 2361 items, 975 corridas, 972 registros de sincronización). Lo que este documento dice sobre esas tablas es historia.
>
> **Lo último de Monday (2026-12-22).** (1) **Qué cuenta en las métricas:** todos los tableros que no están archivados
> (`archivado_at`), de cualquier origen; ocultarlo de la lista (`oculto_at`) no lo saca. Antes, durante la convivencia, solo
> contaban los que tenían board de Monday y los proyectos nacidos de una Iniciativa (`paraLaApp`, quitado). Ese día no cambió
> nada: los dos únicos tableros sin board de Monday (PM-2707, PM-2708) ya venían de una Iniciativa. (2) **Sin `pg_net`:** solo
> lo usaba el job `tableros-sync`; se borró la extensión (migración `20261222160000_sin_pg_net.sql`). `pg_cron` se queda para
> `limpiar-historial-cron`. (3) **Recordatorios «Sin Valor Def»** (`apps-script/sin-valor-def-reminders.gs`): sin la rama que leía
> Monday; exige `APP_URL` y `APP_SECRET`.
>
> **Nombres internos sin Monday (2026-12-22).** `lib/monday.ts` → `lib/fuentes.ts`; `lib/monday-cols.ts` → `lib/board-cols.ts`;
> los tipos `MondayItem` / `MondaySubitem` / `MondayColumnValue` → `BoardItem` / `BoardSubitem` / `BoardColumnValue`;
> `tableroAMondayItems` → `tableroABoardItems`; `FuenteMonday` → `FuenteTableros`; `fuenteMondayDesdeTableros` →
> `fuenteDesdeTableros`. Lo que este documento cuenta con los nombres viejos es historia. **Se quedan con «monday»:** las columnas
> de la base `monday_board_id`, `monday_item_id`, `monday_column_id`, `monday_group_id`, `monday_asset_id` y `monday_update_id`
> (y sus espejos en el código: `mondayBoardId`, `mondayItemId`, `mondayColumnId`, `mondayGrupo`), porque guardan los ids reales
> de Monday y son la llave de bases, atribuciones, On Hold, Clase y NPS; `deMonday` de la bitácora (marca lo que vino de Monday);
> y `mondayOfWeek` (es el lunes de la semana, no Monday.com).

**Verificación del 2026-11-12 (local):** la ruta llamada como lo haría pg_cron terminó una corrida en
6 llamadas (la más larga, 41 s con 40 s de presupuesto; se bajó a 35 s): 24 boards, 0 errores,
0 diferencias con Monday. Dos llamadas a la vez → una «ocupada». Un proceso muerto a medio paso →
el paso queda intentado, la corrida bloqueada hasta que vence el candado, y luego otra llamada la
termina (24 boards, 0 errores, 0 diferencias).

**Lo que falta, en orden:**
1. **Subir el código** (cuando el usuario lo diga): commit, unir con `origin/main` (conflictos en
   `monday.ts` y `supabase.ts`), renombrar `20261111120000_tableros_sincronizacion.sql` (choca con
   `20261111120000_encuestas_cku_entregable.sql`), lint/typecheck/tests/build y push. Producción sigue
   leyendo de Monday (sin `FUENTE_DATOS` en Vercel).
2. **Programar en Supabase** (hecho el 2026-11-12, migración `20261112170000_tableros_sync_pg_cron`):
   `pg_cron` y `pg_net` activos; job `tableros-sync` cada minuto → `net.http_get` a
   `https://pmo-control-tower.vercel.app/api/cron/tableros-sync` con `Authorization: Bearer` + el secreto
   `cron_secret` del Vault (mismo valor que `CRON_SECRET` en Vercel; se guarda a mano desde el SQL Editor con
   `select vault.create_secret(…, cron_secret)`, nunca en un archivo). Sin ese secreto el job no manda
   nada. Job `limpiar-historial-cron` (diario) deja una semana de `cron.job_run_details`. Pausar:
   `select cron.unschedule(tableros-sync)`. Cuando las corridas «en la nube» salgan bien, se apaga la
   tarea del Programador de Windows y se observa 2–3 días en Migración (ok, 0 diferencias).
3. **Encender:** `FUENTE_DATOS=tableros` en Vercel (Production) y volver a desplegar. Para volver atrás:
   borrar la variable y desplegar.

## 12. Modelado de Iniciativas (desde el 2026-11-12)

Objetivo: un solo formato para todas las Iniciativas, creadas y llenadas en la app. Se modela sobre
el tablero **importado** «Iniciativas 💡» (no uno nuevo): ya tiene las 109 Iniciativas con su
«Ini ID» (que liga las reuniones del calendario), bitácora, archivos y relaciones; lo que se le
agrega sobrevive a la sincronización y, en el corte, basta con apagarla.

Decisiones del usuario:
- **Aprobación:** «PM Aprobado / REQ Aprobado» pasan a ser **PM "A" / PM "B" / PM "C"**
  (aprobada como Proyecto Clase A, B o C). Ya no hay «PML aprobado». (La regla de la app
  —`INI_APPROVED` en lib/ini.ts— está pendiente del visto bueno: hace que las 65 aprobadas vuelvan a
  contar; Calidad pasa de 42 a 58.)
- **PM, CKU y Sponsor salen del directorio** (columnas Persona). El **Sponsor** sale de la Estrategia
  (Espejo Iniciativa → Estrategia → Sponsor) y en Estrategia se elige del directorio (Persona). La
  columna **PM** es de **una sola persona** (cambiado el 2026-11-12; las 109 tenían una).
- **El directorio sigue siendo una tabla** (no un tablero), con sus campos del Directorio RH, pero
  admite **campos propios** (texto, número, fecha o lista) que se agregan y llenan en Tableros →
  Directorio y se muestran en un tablero con un **Espejo** sobre una Persona (clave `campo:<id>`).
  Tabla `directorio_campos` y `personas.extra` (migración `20261112190000_directorio_campos`); la
  sincronización con el Directorio RH no toca `extra`.
- **Costo por hora por rol** (2026-12-09, primer paso del costo calculado por horas trabajadas): tabla
  `directorio_costos_rol` (clave = texto del rol, `costo_hora` ≥ 0, 2 decimales; migración
  `20261209180000`). En el Directorio, el botón «Costo Hora» (junto a «+ Nueva persona») abre una ventana con
  todos los roles (los de las personas + los que ya tienen costo) donde se escribe el costo; se guarda al salir de la casilla y vacío lo quita. Es un dato
  sensible: GET/PUT `/api/tableros/personas/costos-rol` exigen `directorio_administrar`.
- **Costo por horas** (2026-12-10): tipo de columna calculado `costo_horas` = horas ingresadas a mano (columna con rol
  `esfuerzo_real`) × costo por hora del rol del Responsable (columna con rol `responsable`, mismo nivel). Con varios
  Responsables, el promedio de sus costos; si alguno no tiene rol o su rol no tiene costo, sin horas o sin Responsable, el
  costo queda **vacío** (no se inventa). Puede llevar el rol `costo`, así entra al EVM en lugar del respaldo «Esfuerzo real × 9»
  (`dominio/costo-horas.ts`, `calcularTablero`). `listarPersonasCorto` agrega `costoHora` a cada persona; a la vista de un
  tablero solo viaja si tiene una columna de este tipo. Sale con la unidad de la columna (config: decimales, unidad «$»). Las **Horas de un item con subelementos** (rol `esfuerzo_real`, tipo número, a nivel item, no importada de Monday) son la
  **suma** de las Horas de sus subelementos: se calculan en `calcularTablero` (`Calculados.derivadas`), la celda del item queda
  de solo lectura y el costo usa esa suma; el valor que el item tuviera guardado se ignora. Sin subelementos, o si ninguno tiene
  horas, vale el propio / queda vacía. Las plantillas Clase A, B y C llevan las columnas «Horas» (rol `esfuerzo_real`) y «Costo» (`costo_horas`, rol `costo`) a nivel item; los subelementos las heredan al crear el tablero (A v11, B v3, C v2).
- **Estrategia pasa a la app en el mismo corte** que Iniciativas.

Respuestas del usuario (2026-11-12 tarde):
- **Aprobación por clase:** hecho (commit 055a39d). `claseDeAprobacion()` en lib/ini.ts; las 65 aprobadas
  vuelven a contar (Calidad 42 → 58; EVM, Cumplimiento y NPS no cambian).
- **Quién crea y edita Iniciativas:** el Admin y los roles PM (cada PM solo las suyas por «solo lo mío»).
  Abrir /tableros al rol PM toca menú, roles y ACTIONS: se hace al final, con su visto bueno.
- **Corte de Iniciativas y Estrategia:** viernes 2026-11-20. Hasta entonces, solo pruebas; no se crean
  Iniciativas en los dos lados.
- **Recordatorios de «Sin Valor Def»:** el Apps Script sigue leyendo Monday hasta el corte y se migra a la app
  como parte del corte.
- **Clase aprobada → Clasificación:** como SUGERIDA (el Admin decide). Medición: de 17 proyectos con
  Iniciativa aprobada, 9 tendrían una clase distinta a la de hoy (los Lite PM-014 a PM-017 están en C a mano y
  su Iniciativa dice A; PM-004 y PM-009 son B en la tabla y A en la Iniciativa): por eso NO cambia sola la que
  hoy mide el EVM; la sugerencia se muestra para que el Admin la aplique. Ojo: con los «Project ID» repetidos
  la Iniciativa que se encuentra puede ser la equivocada.
  HECHO: la pestaña Clasificación muestra «Iniciativa: Clase X» y un botón «Usar» cuando la clase con la que se aprobó
  la Iniciativa (`ProjBoard.iniClase`, solo la Iniciativa PROPIA: PM-013 no hereda la de PM-003) difiere de la que tiene
  hoy. Con datos reales son 9 de 21 (todas «A»: PM-004, 005, 006, 009, 011, 014, 015, 016 y 017); no cambia el EVM.
- **Columnas calculadas por la app:** confirmadas Etapa, Plazo, Salud, Clase aprobada, Cumplimiento y Calidad
  (Reunión agendada y Recordatorios quedan para el corte).
- **«Project ID» repetidos:** se dejan por ahora (se arreglan después, en Monday).

### Columnas «Calculada por la app» (tipo `app`)

Tipo de columna nuevo, solo lectura, que muestra un dato calculado con las reglas de la app. Para una
Iniciativa el elemento pasa por el MISMO `iniProcess` de las métricas y sus campos salen de las mismas
funciones (`iniItemStatus`, `porDefinirStatus`, `iniEntregaVerdict`, `lateExcused`…): el tablero y el
Control Tower no pueden dar números distintos (verificado con las 109 reales: Salud, Cumplimiento y
Calidad coinciden con calcIniPMHealth, calcEntregaStats e iniUnidadesCalidad).
- Lógica pura en `dominio/calculadas-iniciativas.ts` (catálogo `CAMPOS_INICIATIVAS`: etapa, plazo, días hábiles,
  fecha límite, salud, clase aprobada, cumplimiento, calidad); tipo en `dominio/tipos-columna/app.ts`.
- El servidor las arma en `datos/calculadas-app.ts` (trae el calendario y las causas de atraso/reproceso solo si
  alguna columna las necesita) y el GET del tablero las manda en `valoresApp`.
- Sin calendario, «Salud» no afirma lo que no puede saber (queda vacía, salvo Atrasada = Off track).
- Creadas en «Iniciativas 💡»: Etapa, Plazo, Salud, Clase aprobada, Cumplimiento y Calidad. El código viejo de
  producción ignora una columna de tipo desconocido, así que no afecta lo que ven los usuarios.

### Corrección de la sincronización: posición de los elementos

La sincronización solo actualizaba el orden de un elemento cuando cambiaba de grupo o de padre; si en Monday
solo lo movían de lugar, la app lo dejaba donde estaba (la prueba de paridad lo marcó en PM-012 y PM-018).
Ahora Monday manda también en la POSICIÓN: se reparten, en el orden de Monday, los mismos lugares que esos
elementos ya ocupaban entre sus hermanos (lo creado en la app conserva el suyo; un item nuevo ocupa su lugar).
Aplicado a los 24 tableros: solo se movieron los 4 elementos que diferían.

Pendiente (las respuestas de arriba ya lo resuelven en parte): menú y roles para el rol PM,
recordatorios de «Sin Valor Def» (hoy un Apps Script que lee Monday), si la clase aprobada llena sola
la Clasificación, y la lista de columnas calculadas por la app (Etapa, plazos, salud, reunión
agendada, clase aprobada, cumplimiento, calidad, recordatorios). Limpiar los 7 «Project ID»
repetidos (PM-005 ×2, PM-006, PM-008, PM-009, PM-016, PM-017).

### Alta con formulario y filas compactas (2026-11-12, noche)

Decisión del usuario: crear una Iniciativa NO se hace en la tabla sino en un pop-up con un formulario; las filas
no deben ser tan largas (solo lo necesario, con un pop-up para ver todo el detalle); por defecto cae en «Nuevas
Iniciativas»; los grupos se mantienen.
- **Registro por categoría** (`dominio/categorias.ts · altaConFormulario`): hoy solo `iniciativas` (sustantivo
  «iniciativa», grupo «Nuevas Iniciativas», status inicial «New»). En esa categoría desaparece la fila «+ Agregar
  elemento» y salen el botón **+ Nueva iniciativa** (barra) y un **＋** en el encabezado de cada grupo (cae en ese grupo).
- **Formulario** (`ui/tablero/FormularioAlta.tsx`): nombre (obligatorio), grupo y los campos que se llenan a mano,
  ocultos incluidos (`dominio/formulario-alta.ts`). Texto, número y fecha con controles nativos; status, personas,
  relación y plan reutilizan las celdas de la tabla. Quedan fuera lo calculado (espejo, fórmula, calculada por la app,
  archivo) y lo que pone la app (Ini ID, Creation log).
- **Servidor:** `elemento.crear` acepta `valores` (cada uno validado y con el permiso de SU columna; rechaza columnas
  calculadas, automáticas o que ya no existen). Se corrigió un fallo que había: `responsables` (uuid[]) se armaba con
  TODOS los valores iniciales, así que crear un elemento en un tablero con «Ini ID»/«Creation log» fallaba; ahora sale
  solo de la columna con rol «responsable».
- **Filas compactas:** se usa `oculta` (ya existía). En «Iniciativas 💡» la fila lleva Ini ID · Status · PM · CKU ·
  Estrategia · Plazo · Salud; lo demás pasa al **detalle**. Menú **Columnas** (barra) para mostrar u ocultar cada una
  (`ColumnasMenu.tsx`). Las ocultas no se pierden: siguen en el modelo, en el detalle y en las métricas.
- **Detalle** (`ElementoPanel` · pestaña «Detalle», `DetalleCampos.tsx`): TODAS las columnas del elemento, cada una con su
  celda editable bajo las mismas reglas que en la tabla (Monday solo lectura, permisos por columna). Se abre con ↗.
- **Convivencia:** mientras un tablero se sincroniza con Monday, a las páginas solo llega lo que VIENE de Monday
  (`soloLoDeMonday`, `dominio/dashboard.ts`): una Iniciativa creada en la app no cuenta en ninguna métrica hasta el corte,
  cuando el tablero deja de sincronizarse. OJO: producción tiene el código anterior hasta el próximo push; hasta
  entonces lo que se cree en «Iniciativas 💡» SÍ cuenta allá (producción lee de los tableros).
- Un tablero creado desde plantilla no conserva los ids de columna de Monday, y el procesador de las métricas (`iniProcess`)
  lee por ellos: las Iniciativas se crean en «Iniciativas 💡», no en un tablero nuevo.
## 13. Rediseño de Iniciativas (reiniciado el 2026-11-16, solo local)

En /tableros → «Iniciativas 💡» hay dos pestañas: **Iniciativas** (abre por defecto; en rediseño desde cero, por ahora solo
tiene el botón «+ Nueva iniciativa») y **Tabla** (la de modelado). El Gantt no se ofrece en este tablero. Los datos no cambian.

- Sigue el cálculo de la reunión desde el calendario: columnas calculadas «Reunión agendada» y «Estado de la reunión»
  (solo **Agendada** o **Sin agendar**, por Ini ID en el calendario; ya no se distingue dentro/fuera del plazo ni «realizada»), ocultas de la fila. La flecha de la reunión en el timeline
  dice «agendada» (con su fecha y hora) o «sin agendar · fecha límite».
- El primer intento (lista con tarjetas-filtro, detalle por etapa, reloj del embudo, asistente «Cambiar etapa») se quitó de la app
  y quedó respaldado fuera del repo en `respaldos/rediseno-iniciativas-v1-2026-11-16/`.

### Pop-up «Nueva iniciativa» (2026-11-16)
- `ui/iniciativas/NuevaIniciativa.tsx` + `dominio/nueva-iniciativa.ts` (columnas por tipo y título). Pestaña **Datos**: Nombre, PM,
  CKU, Estrategia y Proceso; el Sponsor se ve solo (espejo de la Estrategia, calculado sobre el borrador). Pestaña **Bitácora**: se
  escribe y adjunta antes de crear y se publica al crear (`publicarComentario` / `CajaComentario` de Bitacora.tsx).
- Status New y grupo «Nuevas Iniciativas» los pone la categoría (no se muestran). Ini ID (IN-###) y Creation log los pone la app.
- Al crear, el pop-up sigue abierto: fecha de creación, **fecha límite de la Meeting 1** (5 días hábiles sin fines de semana ni
  asuetos; columna calculada oculta «Fecha límite») y si la reunión ya está agendada en el calendario (por Ini ID).
- Columna **Proceso** (lista desplegable, una sola opción; 20 opciones cargadas el 2026-11-16: Air&Sea, Escrito, UPS-GLD… Aduana) — obligatoria al crear.
  **CKU** y **Estrategia** también son de una sola opción.
- Ya creada: timeline de flechas arriba (Creado → Meeting 1; ver `TimelineIniciativa.tsx` y `pasosIniciativa`), Datos editables en su lugar
  (salvo lo que viene de Monday, con 🔒) y una tarjeta «Beneficio, presupuesto y KPI» (columnas Benefit, Presupuesto, KPI y Tipo de
  iniciativa: Legal / Normativo / Estratégico). Pestañas: **Datos · Bitácora** (solo comentarios y adjuntos; Ctrl+V pega imágenes) ·
  **Historial** (cambios de datos: quién, cuándo, antes → después; el mismo componente `Historial` del detalle genérico).
- **Aprobada → Clase en «Aprobadas»** (2026-12-09, pedido del usuario): al aprobar ya no se elige la Clase; el Status queda en la etiqueta **«Aprobada»** (agregada al Status del
  tablero de Iniciativas, id 8; `lib/ini.ts`: `esAprobadaSinClase` / `esStatusAprobada`; `estado` APROBADA sin `clase`). Calidad & Cumplimiento → pestaña **Aprobadas**
  (`AprobadasTab.tsx`, `lib/aprobadas.ts`) lista las aprobadas (por defecto «Por clasificar») y quien tiene la acción `edit_clasificacion` (Admin siempre) elige A/B/C:
  `POST /api/iniciativas/clase` {iniId, plantillaId} → operación `iniciativa.clasificar`, que pasa el Status a PM "A/B/C" (lo que ya entiende todo lo demás, incl. la «Clase sugerida» de
  Clasificación) y deja en el historial `accion` {accion: "Clasificar", clase, plantilla}. También corrige la Clase de una ya clasificada.
  **La Clase sale de una plantilla** (2026-12-09): `plantillas.clase` (A/B/C, null = sin Clase; migración `20261209120000_plantillas_clase`). Tableros → Plantillas → **Editar**
  (`PATCH /api/tableros/plantillas`, acción `plantillas_administrar`) cambia nombre, descripción y Clase; en Aprobadas el dropdown lista solo las plantillas con Clase
  (`GET /api/iniciativas/clase`). Guardar un tablero de nuevo con el mismo nombre conserva la Clase de la plantilla.
  **Editar la estructura de una plantilla** (2026-12-09): botón «Estructura» (`ui/EstructuraPlantilla.tsx`) = grupos (título, color, fase VALOR, orden, quitar) y columnas de
  elemento y de subelemento (reusa `ColumnaEditor`: tipo, rol, config; orden; quitar) sobre un borrador que se guarda de una vez
  (`PATCH /api/tableros/plantillas {id, definicion}`, versión +1; `GET ?id=` trae la definición). Lógica pura en `dominio/estructura-plantilla.ts`. Los elementos de la plantilla
  se conservan (quitar un grupo quita los suyos; quitar una columna quita sus valores y no se puede si una fórmula o espejo la usa). El servidor rechaza lo inválido (sin grupos,
  tipo desconocido, rol repetido) en vez de descartarlo. Los tableros ya creados no cambian.
  **La plantilla crea el proyecto** (2026-12-09): `iniciativa.clasificar` {iniId, plantillaId} toma la Clase de la plantilla y, si la iniciativa no tiene proyecto (ni «Project ID»),
  crea su tablero (`datos/proyecto-iniciativa.ts`): categoría `proyecto`, nombre = el de la iniciativa, código = el siguiente de la serie **PM-27XX** (2026-12-14; `siguienteCodigoPM`: el mayor PM-27XX de tableros, boards de
  Monday y Project ID de iniciativas + 1; arranca en PM-2701; los PM-001…PM-027 de antes no cuentan). El popup «Crear el proyecto» (`CrearProyectoModal`; antes de fecha de inicio, `InicioProyectoModal`) muestra el que toca
  (`GET /api/iniciativas/clase?codigo=1`) y SOLO un Admin (acción `manage_roles`) puede escribir otro libre (`validarCodigoPM`: PM- + 3 o 4 dígitos que no esté en uso; la operación lo revisa), fuera de Monday (`sincroniza_monday` false, `monday_board_id` null) y marcado con `tableros.desde_iniciativa` = Ini ID (único). Enlaza con la
  iniciativa escribiendo el código en su columna «Project ID» (la clave con que `resolverIniDeBoard` trae PM/CKU/Sponsor/Estrategia) y guarda su Clase en `clasificacion` (id = id del
  tablero). En una plantilla que no es Lite (grupos sin «V | »), a los elementos sin Responsable se les pone el PM de la iniciativa (`definicionDeProyecto`). Corregir la Clase con
  otra plantilla NO crea un segundo proyecto; una iniciativa que ya tiene Project ID (proyecto de Monday) solo cambia su Clase.
  **Entra a las métricas**: la convivencia con Monday excluía todo tablero nacido en la app; la excepción es `categoria='proyecto'` con `desde_iniciativa` (filtro en
  `leerFuenteTableros`, y `proyectosDeIniciativas()` los suma cuando la fuente es Monday: `fetchDashboardRawUncached` y el refresh de un board). Lo demás nacido en la app sigue sin contar.
  **«Datos faltantes»**: `dominio/revision-proyecto.ts` revisa lo que ven las métricas (proyecto
  procesado con `projProcess` y enlazado con `projEnrichBoards`): Clase, PM, CKU, Estrategia, Sponsor (requeridos) y Benefit Type (recomendado); columnas con rol, grupo Launch; elementos sin
  Responsable / fecha / costo, entregables de Launch sin actividades, actividades sin fecha o responsable. **Solo dentro del tablero del proyecto** (en el botón general de alertas, ver
  «Resumen de arriba»; solo si `desde_iniciativa` y quien puede editarlo completo): `GET /api/tableros/tableros/[id]/datos-faltantes` → `datos/revision-proyecto.ts`. Desde el 2026-12-23 ya
  NO se muestra en Aprobadas (se quitaron el botón, `GET /api/iniciativas/proyecto` y `DatosFaltantesModal`): al asignar la Clase el proyecto todavía está vacío; la advertencia es para el PM mientras lo llena.
  **Actualizar a la plantilla (opcional)**: un tablero creado desde una plantilla es una COPIA y no recibe lo que se cambie después en ella. Botón «Actualizar a la plantilla» en el encabezado del tablero (si tiene `plantilla_id`, no se sincroniza con Monday y se puede editar su estructura): ops `tablero.plantilla_revisar` (solo muestra) y `tablero.plantilla_actualizar` (aplica), `dominio/actualizar-desde-plantilla.ts` + `datos/actualizar-plantilla.ts`. Agrega lo que la plantilla tiene y el tablero no (grupos, columnas, elementos y subelementos), asigna el rol a una columna existente que no lo tenía si está libre, **iguala las etiquetas de un Status o una Lista a las de la plantilla** (cada etiqueta de la plantilla se empareja con una del tablero por su id —la copia conserva los ids con que nació— y luego por su texto; se renombran/recolorean las que cambiaron, se agregan las nuevas con un id libre, una repetida del mismo texto se junta con la que queda —sus elementos pasan a ella— y las que ya no están en la plantilla se quitan solo si ningún elemento las usa; si alguno las usa se conservan y se avisa) y **acomoda las columnas en el orden de la plantilla** (las que están en la plantilla ocupan los mismos lugares que hoy pero en su orden; las que el equipo agregó por su cuenta no se mueven). Nunca borra ni renombra, y lo que el equipo archivó no se vuelve a traer. Se empareja por nombre (sin tildes ni mayúsculas) porque al crear el tablero los ids son nuevos. Es idempotente. Límite: un cambio del nombre, del tipo o de la configuración de una columna que ya existe, aparte de sus etiquetas (fórmulas, por ejemplo), NO se traslada.

  **Actualizar todos los tableros de una plantilla (2026-12-28)**: en Tableros → Plantillas, botón «Actualizar tableros» en cada plantilla (quien tiene `plantillas_administrar`). Popup `ui/ActualizarTablerosModal.tsx`: toma de `GET /api/tableros/tableros` los tableros vigentes con ese `plantilla_id` (también los archivados de la lista), corre `tablero.plantilla_revisar` en cada uno (de a 4, sin guardar nada) y lista qué le traería a cada uno (resumen en una línea y detalle con ▸; los que están al día van plegados en una línea). Los que tienen cambios quedan marcados; se desmarcan los que no se quieran y al confirmar se aplica `tablero.plantilla_actualizar` a cada marcado, de uno en uno (la misma op del botón del tablero: exige editar su estructura y queda en su historial). No hay endpoint masivo: así cada tablero pasa por sus propios permisos y un corte a la mitad no deja nada a medias (la op es idempotente; volver a abrir el popup trae lo que faltó). Riesgo conocido: un elemento de la plantilla que el equipo BORRÓ (no archivó) vuelve a aparecer, por eso se revisa antes de aplicar.

  **Pasos de los entregables que ya existen (2026-12-30)**: los pasos de un entregable se copian de la lista de su paquete (desarrollo, innovación u otro) UNA vez, al marcar el item como «Entregable»; editar después esa lista en la plantilla no les llegaba (caso real: Clase A v50 puso «Alcance del requerimiento» antes de «Socializar la solución», ambos con Fase L, y E8 de PM-2704 se quedó como estaba). Ahora «Actualizar a la plantilla» (y por lo tanto «Actualizar tableros») los iguala: `planPasos` en `dominio/actualizar-desde-plantilla.ts`, sección «Pasos de los entregables» del popup. Decisiones del usuario: (1) **orden** — los pasos que conservan el nombre de un paso de la plantilla (sin tildes ni mayúsculas) quedan en el orden de la lista, en los mismos lugares que ocupan hoy; los que el equipo agregó o renombró no se mueven (como las columnas); (2) **Fase** — la de la plantilla solo donde el paso no tiene ninguna (la que eligió el equipo se respeta); (3) **todos los entregables vigentes**, también los que ya arrancaron. No agrega ni quita pasos (uno que el PM renombró volvería repetido) ni toca status, fechas, CPM ni responsables. Un entregable es un item vigente con Tipo «Entregable» hoy y con registro `entregable` en el historial (de ahí sale su paquete; sin registro no se adivina). El orden se escribe directo (`orden`); la Fase va por `tablero_cambiar_valor`, así queda en el historial de cada paso. Ojo con el orden de las listas: al 2026-12-30 la de desarrollo de Clase C tiene «Salida en vivo» ANTES de «UAT xCKU», y al actualizar quedaría así en sus tableros.

  **Columnas heredadas en los subelementos (2026-12-09)**: en un tablero creado desde plantilla (y en «Actualizar a la plantilla») los subelementos llevan las MISMAS columnas que su item padre, con su tipo y rol: `dominio/columnas-heredadas.ts` (`conColumnasDelPadre`) completa la definición con una copia a nivel `sub` de cada columna de item que no tenga una de igual nombre en subelementos. No copia el «ID automático» (la app lo crea por nivel), el rol solo pasa si el nivel sub lo tiene libre, y una fórmula/espejo solo se copia si lo que cita también se copia. No se aplica a lo importado de Monday ni cambia lo guardado en la plantilla. Una columna que se agregue DESPUÉS a los items de un tablero no se copia sola a los subelementos (se agrega a mano o, si está en la plantilla, con «Actualizar a la plantilla»).

  **Columna «Alertas» y selección de subelementos (2026-12-09)**: todo tablero creado desde plantilla lleva, además, una columna «Alertas» al final de items y de subelementos (`conColumnasPorDefecto` en `dominio/columnas-heredadas.ts`; «Actualizar a la plantilla» la agrega a los que no la tienen). Es un tipo de columna calculado (`tipos-columna/alertas.ts`, no se guarda ni se edita) cuyo valor es la lista de avisos que arma `dominio/alertas.ts` dentro de `calcularTablero`: (1) el CPM de un subelemento debe quedar dentro del CPM de su padre (si el padre no tiene CPM, avisa que no se puede comprobar); (2) fecha límite vencida (anterior a hoy; sin Fecha límite se usa el fin del CPM) con status «Working on it» / «En curso» / «Future Steps» (`STATUS_QUE_ALERTAN`, por nombre). La celda muestra ⚠ (con la cantidad si son varias) y al pulsarla abre un cuadro con los avisos; sin avisos queda vacía. Agregar una alerta = agregar una regla a `alertasDe`. Los subelementos tienen casilla para marcar varios (como los items): lo que se cambia en uno de los marcados se aplica a todos los marcados de su mismo nivel, y «Eliminar seleccionados» sirve para ambos. No aplica a lo importado de Monday. **Anchos de la tabla:** las tablas de elementos y de subelementos son de ancho fijo (`tablaPareja` en `TableroVista.tsx`): el nombre ocupa el 30 % del ancho, las demás columnas de datos miden lo mismo (se reparten el resto; mínimo 150 px cada una, con desplazamiento horizontal si no caben) y «Alertas» es angosta (44 px). El `ancho` guardado de una columna solo se respeta en «Alertas».
  **Entregable con pasos de desarrollo** (2026-12-09; 2026-12-11: ya no hay botón «+ Entregable»; solo en tableros con `plantilla_id`): al elegir el Tipo «Entregable» (columna con rol `tipo_elemento`, `eligioEntregable`) en un item SIN subelementos, desde la tabla, sale el popup `PasosEntregableModal`: **De desarrollo** u **Otro**; op `entregable.pasos` {elementoId} (rechaza si ya tiene subelementos, si es un subelemento o si el tablero no viene de plantilla). Si es de desarrollo, el item recibe los pasos como subelementos, en orden (`crearElemento`, la misma creación de siempre: ID automático, «solo lo mío»); si falla a medias se archivan los pasos creados. La lista vive en la plantilla (`definicion.pasosEntregable`, se edita en Plantillas → Estructura → «Pasos del entregable de desarrollo»; sin lista rige la base de `dominio/pasos-entregable.ts`: Requerimiento terminado · Análisis técnico (Fecha entrega Dev) · Desarrollo por iteraciones +QA (1) · UAT xCKU · Transición a Mesa de Ayuda · Salida en vivo; lista vacía = sin pasos). Se lee EN VIVO de la plantilla (`pasosDelTablero`): un cambio en la lista rige para los entregables nuevos de todos los tableros de esa plantilla; los ya creados no cambian. «Guardar como plantilla» con el mismo nombre conserva la lista. Cada entregable reordena sus pasos con ↑↓ (op `elemento.reordenar`, renumera los hermanos) y agrega otros con «Agregar subelemento».
- **✓ Completar la acción amarilla** (2026-11-16; la Meeting 1, la Meeting 2, el Plan Futuro y Sin Beneficio Definido): botón en la flecha → panel dentro del pop-up (`CompletarAccion.tsx`)
  con la fecha y hora que se anotan, la **siguiente acción** (tras la Meeting 1: Meeting 2 · Plan Futuro · Sin Beneficio Definido · Aprobada; tras la Meeting 2: las mismas sin la Meeting 2; **Aprobada ya no pide la Clase** (2026-12-09): solo se confirma «¿Quieres aprobar esta iniciativa?»)
  y confirmar. Operación `iniciativa.completar` {accion, siguiente} (dominio/acciones-iniciativa.ts): escribe **Meet 1** o **Meet 2** = hoy (día en Guatemala), mueve el **Status**
  a la etapa de la acción elegida (Meeting 2 → «Meeting 1» · Plan Futuro → «Plan Futuro» · Sin Beneficio Definido → «Sin Valor Def» · Aprobada →
  «Aprobada», sin Clase) y deja en el historial un cambio `accion` {accion, siguiente}: de ahí sale la hora exacta que muestra el timeline.
  **Sin «Tipo de iniciativa» no se aprueba** (2026-12-23): `faltaParaAprobar` (dominio/nueva-iniciativa.ts) lo pide para elegir Aprobada (también al volver a aprobar una
  regresada); el panel avisa y apaga el botón, y la operación responde 409. Si el tablero no tiene la columna (o no tiene opciones) no se exige.
  **Plan Futuro** también se completa (solo desde «Plan Futuro»): ofrece Sin Beneficio Definido o Aprobada y funcionan igual que desde las reuniones; no escribe fecha propia (la de «Plan Futuro» se conserva) y el timeline la muestra en verde con su hora. **Sin Beneficio Definido** (etapa «Sin Valor Def») tiene dos opciones: **Completar** (se cierra sin aprobar: el Status no cambia, se marca PKU para pausar los correos y queda en el historial
  `accion` {resultado: "sin-aprobar"}) o **Aprobada**. También se cierra SOLA: con los 4 recordatorios enviados y 5 días hábiles después del último, sin aprobarse, queda en verde
  con el mismo status. Cerrada (a mano o sola) ya no se espera ni se completa nada (columna calculada oculta «Cierre de espera», campo `espera_cierre`; el cierre sola depende del registro de
  envíos del Apps Script). La Meeting 1 solo se completa desde New y la Meeting 2 solo desde «Meeting 1» (la reunión pendiente). Plazos: la Meeting 2 usa los 10 días hábiles desde la creación (o desde Plan Futuro) y, si hay reunión M2 agendada en el calendario, su fecha reemplaza a la fecha límite. Lo de Monday (Status y Meet 1 de las iniciativas que vienen de Monday) no se completa aquí hasta el corte. Sin «deshacer» todavía.
  **Plan Futuro** pide la fecha en que se retoma (posterior a hoy; columna «Plan Futuro») y el timeline muestra debajo el **recordatorio a 5 días hábiles
  antes** (el mismo cálculo de la tabla Plan Futuro de /iniciativas; solo se muestra, no manda correo). **Sin Beneficio Definido** = «Sin Valor Def»: se anota
  «En Espera» = hoy y corren los mismos recordatorios (correo al CKU cada 10 días hábiles, máx. 4, PKU los pausa; el timeline muestra el 1.º).
  OJO: ese correo lo manda el Apps Script `sin-valor-def-reminders.gs`, que lee el board de Monday: las iniciativas nacidas en la app no lo reciben hasta
  apuntarlo a la app (trabajo del corte). Y `holidays.ts` solo trae los asuetos de 2026: los recordatorios de fechas de 2027 no descuentan sus asuetos.
  El timeline sigue la etapa: Meeting 1 ✓ → la acción elegida en amarillo (las acciones específicas de cada una se definen después).
- **Eliminar una iniciativa** (solo Admin): botón «🗑 Eliminar iniciativa» en el pie del pop-up (con confirmación). Operación `iniciativa.eliminar`: es el archivado de siempre, la iniciativa y sus
  subelementos dejan de verse en toda la app pero NO se borran de la base (bitácora, archivos e historial quedan; se recupera quitando `archivado_at`). El servidor exige Admin (también en el
  archivado genérico `elemento.archivar` de las iniciativas) y las que vienen de Monday no se eliminan aquí hasta el corte.
- **Status que se muestra** (lista y encabezado del pop-up): **On Track / Off Track**, derivado de la «Salud» que ya calcula la app
  (la del EVM del PM; `statusIni`: Off track → Off Track, On track y At risk → On Track, sin salud → «—»). La etapa real (New,
  Meeting 1, PM "A"…) sigue guardada en la columna Status y sigue mandando el timeline y las métricas; solo dejó de mostrarse. Fuera del embudo el Status
  que se muestra es lo que es, con el color de su etapa: **Plan Futuro**, **Sin Beneficio Definido** (la etapa «Sin Valor Def») y **Aprobada · Clase X** (PM "X"); las aprobadas
  tienen «Próxima Acción» vacía. Solo New / Meeting 1 / Meeting 2 muestran On/Off Track.
- **Próxima Acción** (columna calculada por la app, campo `proxima_accion`; en la Tabla y en la lista): la fecha de lo que sigue, la misma que va bajo la flecha amarilla.
  Meeting 1 y 2: la reunión agendada o, si no hay, la fecha límite · Plan Futuro: cuándo se retoma · Sin Valor Def: el próximo recordatorio (`esperaReminderInfo`, con el
  registro de envíos del Apps Script si `REMINDERS_WEBAPP_URL` está configurada; sin ella, el 1.º a 10 días hábiles de «En Espera») · Aprobadas y demás: vacío por ahora.
  En la lista sale en rojo si ya pasó y «hoy» si es hoy.

## 14. Iniciativas como parte de la app y corte de Monday (preparado el 2026-11-23, solo local)

**Qué quedó listo (antes del corte):**

- **Página «Gestión de Iniciativas»** (`/gestion-iniciativas`, entrada `gestion-iniciativas` en `registry.ts`): el tablero oficial de
  Iniciativas en modo página (`TableroVista pagina`): lista agrupada, «+ Nueva iniciativa» y el pop-up. Las métricas siguen en `/iniciativas`.
  El callback de Google vuelve a esta página.
- **Puerta** (`datos/puerta.ts::exigirAccesoTablero`): las rutas de un tablero (`/api/tableros/tableros/[id]`, `historial`, `bitacora`)
  dejan entrar a quien tiene Tableros completo **o** la página Gestión de Iniciativas, pero esta última solo a tableros de categoría
  Iniciativas. Adentro manda el motor de permisos de siempre. `GET /api/iniciativas/tablero` da el id del tablero oficial.
- **Mudanza a /tableros (2026-12-22, pedido del usuario):** la página pasó a ser la pestaña **Iniciativas** de `/tableros`
  (`ui/iniciativas/IniciativasTab.tsx`) y la pestaña **Aprobadas** de Calidad & Cumplimiento también se mudó ahí
  (`ui/AprobadasPestana.tsx`, con el número de las que esperan Clase). `/gestion-iniciativas` redirige a
  `/tableros?pestana=iniciativas` (`next.config.ts`, conserva `?google=`); el callback de Google y el bot ya apuntan ahí. Se quitó
  la página del registro y la puerta ya no la mira: Iniciativas y Aprobadas piden `tableros_ver`, que ya tenían quienes las veían
  (Admin y PM), así que nadie ganó ni perdió acceso. La clave `gestion-iniciativas` que quedó en los permisos del rol PM ya no
  se lee.
- **Permisos del PM** (datos, tabla `tablero_permisos`): rol PM → «Iniciativas 💡» `editar_valores` + **solo lo mío**; «Estrategia 🔝» `ver`
  (para ver Estrategia y Sponsor). La columna **PM** quedó con rol `responsable` (antes sin rol: `responsables` vacío en las 112) y se
  recalculó: Luis 54, Daniela 44, David 13. El dashboard no cambia (Iniciativas lee el PM por id de columna; comparación: 0 diferencias).
  Eliminar sigue siendo solo de Admin. Otros roles: sin regla = no ven el tablero aunque tengan la página.
- **Respaldo sin regresar a Monday** (`fuente-dashboard.ts::cortadosDesdeTableros` + `monday.ts::cortesDeTableros`): un tablero de
  Iniciativas o Estrategia traído de Monday con `sincroniza_monday = false` (= cortado) se lee SIEMPRE de la app, también cuando el
  dashboard va por Monday (FUENTE_DATOS=monday o el respaldo de las 2 h). Antes del corte no cambia nada (no hay cortados).
- **Recordatorios «Sin Valor Def»**: `GET /api/iniciativas/recordatorios` (Bearer `RECORDATORIOS_SECRET`; sin la variable, 503) da lo que
  el Apps Script necesita, del tablero. El `.gs` lee de la app si tiene `APP_URL` + `APP_SECRET`; sin `APP_URL`, de Monday como antes.
  Verificado contra la copia de Monday: 36 en Sin Valor Def, 35 con En Espera, 12 con PKU, 28 con correo de CKU (iguales). El id de cada
  iniciativa traída de Monday es el mismo → el registro de envíos (hoja Envios) sigue contando.
- **Estrategia** se queda en `/tableros` (solo Admin) para editarla.

**Pendiente antes del corte:** la iniciativa de prueba «Test» (IN-161) tiene una reunión M1 vigente en Google (25-nov): cancelarla desde
el pop-up y luego «🗑 Eliminar iniciativa». Las diferencias de solo ORDEN en PML (30) de la comparación del dashboard no son de esto.

**El día del corte (en orden):**

1. Avisar al equipo: desde la hora X no se toca Iniciativas ni Estrategia en Monday.
2. Correr una sincronización y la comparación del dashboard (Migración → «Comparar dashboard»): Iniciativas y Estrategia con 0 diferencias.
3. Cortar: `update tableros set sincroniza_monday = false where id in ('57734daa-e622-4134-99b2-705588bc2086', 'c8af54ca-818a-4cc7-abf2-86e1615e4d5f');`
   (todos los campos quedan editables y lo creado en la app empieza a contar en las métricas).
4. Vercel: `RECORDATORIOS_SECRET` (y las 4 de Google si se enciende Agendar). Push a `main`.
5. Apps Script de recordatorios: Script Properties `APP_URL` y `APP_SECRET`; correr `revisarYEnviarRecordatorios` con `DRY_RUN = true`.
6. `/roles`: dar la página «Gestión de Iniciativas» al rol PM (y `schedule_meetings` si se agenda con Google).
7. Monday: los boards de Iniciativas y Estrategia en **solo lectura** (o archivados; no borrarlos).
8. Revisar producción: mismos números en Control Tower; crear una iniciativa real y completar una acción.

**Volver atrás:** `sincroniza_monday = true` en los dos tableros (Monday vuelve a mandar y la sincronización sobrescribe lo editado en
la app después del corte), borrar `APP_URL` del Apps Script y quitar la página al rol PM.

**Iniciativas de Monday al formato de la app (decidido el 2026-11-23):** aprobadas (PM "X"), en espera (Sin Valor Def) y las 3 de
«Cambio estrategia» se quedan como vinieron. Etapa heredada «Meeting 2» (IN-146): la Meeting 2 queda amarilla y se completa con el botón
(el PM elige la siguiente acción; se conserva su fecha Meet 2 — `ETAPA_MEETING2_HECHA`, `estaPendiente`). Datos obligatorios (PM, CKU,
Estrategia, Proceso) que falten: aviso «⚠ Faltan datos» en la lista y en el pop-up, solo para el embudo y Plan Futuro
(`pideDatosCompletos`); los llena cada PM. Proceso es columna propia de la app (se puede llenar ya); CKU y Estrategia de IN-157, tras el corte.

**CORTE HECHO el 2026-11-23 (~17:17 UTC):** tras la corrida #280 (ok), comparación con 0 diferencias en Iniciativas (112) y Estrategia (23);
`sincroniza_monday = false` en los dos tableros. Después del corte, la lectura normal y el respaldo dan lo mismo (113 iniciativas, 23 de
Estrategia). IN-161 «Test»: reunión cancelada y archivada. Rol PM con la página Gestión de Iniciativas. Pendiente: Monday en solo lectura y
el Apps Script de recordatorios (`.gs` nuevo + `APP_URL` / `APP_SECRET`).

## 15. Directorio como parte de la app y corte del Directorio RH de Monday (2026-11-23)

- **Página «Directorio»** (`/directorio`, `registry.ts`): la pestaña Directorio fuera de `/tableros` (2026-12-10: se quitó del registro de pestañas; el Directorio solo se cambia en la página). Verla: la página (o Tableros);
  cambiarla: `directorio_administrar` (Admin). Puerta `exigirVerDirectorio`.
- **Corte** = `monday_boards.cortado_at` del board RH (migración `20261123170000_monday_boards_corte`). Cortado: la sincronización se salta
  el paso «directorio», «Importar del Directorio RH» responde 409, y el Admin edita en la app nombre, correo, grupo, rol, TLD, horas al mes
  y activo (`editarCampoPersona`) y da de alta personas (`crearPersona`; si el correo es de un usuario de la app, se liga sola). Las
  personas no se borran: se dejan inactivas.
- **Lecturas**: con el corte, `hrItems` sale de `personas` también cuando el dashboard va por Monday (`cortadosDesdeTableros`,
  `fetchIniAndHrRaw`) y en `fetchHrItems` (encuestas). La forma (columnas Role, Email, TLD, Hrs Mes, Status) la da `monday_boards.columnas` del RH.
- **Volver atrás**: `update monday_boards set cortado_at = null where tipo = 'rh'` (Monday vuelve a mandar y pisa lo editado en la app).

### Hacia un PMIS: columnas de control y presupuesto (2026-12-10)

PM-024 («Test Plantilla Clase A») es el tablero piloto para convertir la plantilla Clase A en un PMIS (ver `PMIS_ARCHITECTURE_PLAN.md`).

- **Columnas de control** (item y subelemento; Clase A v12): **Código EDT** (tipo calculado `wbs`, rol `codigo_wbs`: fase.item.subelemento, p. ej. 3.2.1, según el orden; `codigosEdt` en `dominio/tipos-columna/wbs.ts`), **Tipo** (lista Hito / Entregable / Actividad, rol `tipo_elemento`), **Nueva fecha límite**, **Inicio real** (rol nuevo `inicio_real`), **Fin real**, **Horas plan** (`esfuerzo_plan`) y **Beneficio $** (`beneficio`; en el subelemento queda oculta). Se suman a Status, Responsable, CPM, Fecha límite, Horas y Costo.
- **Presupuesto y costo real** (migración `20261210120000_pmis_presupuesto.sql`): tablas `categorias_costo`, `presupuestos` (versionado: borrador → aprobado → reemplazado; un solo vigente y un solo borrador por tablero), `presupuesto_partidas` y `costos_reales`; RPC `pmis_guardar_presupuesto` y `pmis_aprobar_presupuesto` (atómicas). El proyecto es por ahora el tablero (`tablero_id`).
  - **Costo real = RH + costos directos validados.** RH = la columna «Costo» en el nivel más bajo (subelementos, e items sin subelementos; no se cuenta dos veces el item con subelementos). Directos = lo que NO son horas (D13: las categorías de RH se rechazan al capturar un costo directo). Los directos los registra el PM y los valida el PMO; los rechazados quedan a la vista (no se borran).
  - Alertas de consumo al 80, 90 y 100 % del presupuesto aprobado (`resumenPresupuesto`). Sin EV todavía: EAC/ETC/VAC quedan para el EVM v2.
  - Acciones nuevas (`dominio/acciones.ts`): `presupuesto_administrar` (ver, editar borrador, registrar costos) y `presupuesto_aprobar` (aprobar y validar). Hoy las tiene el Admin; se pueden dar a otros roles al pasar las acciones al catálogo.
  - API: `/api/tableros/tableros/[id]/presupuesto` (GET y POST con `op`); UI: botón «Presupuesto» en los tableros de categoría proyecto (`ui/tablero/PresupuestoModal.tsx`).
- **Horas plan también suman** (2026-12-10): igual que «Horas», la columna con rol `esfuerzo_plan` de un item con subelementos es la suma de las de sus subelementos (solo lectura; no aplica a columnas importadas de Monday). Regla en `calcularTablero` (`ROLES_SUMA`).

### Costo por cronograma (2026-12-10)

Pedido del usuario: el costo sale de los **días hábiles del CPM**. Lógica en `dominio/costo-cronograma.ts` (+ tests), conectada en `calcularTablero`.

- **Columnas** (Clase A v14 y PM-024; item y subelemento): **Horas por día** (manual, rol `horas_dia`), **Horas plan** (tipo calculado `horas_plan`, rol `esfuerzo_plan`), **Costo plan** (tipo `costo_cpm`, modo «plan», rol `costo_plan`), **Costo** (tipo `costo_cpm`, modo «real», rol `costo`) y **Fecha Done** (la columna «Fin real», rol `fin_real`, renombrada). Se quitó Beneficio del tablero.
- **Reglas:** Horas plan = horas por día × días hábiles del CPM (inicio y fin incluidos; lunes a viernes sin los asuetos de `lib/holidays.ts`, por ahora solo 2026). Costo plan = Horas plan × costo por hora del rol del Responsable (promedio si hay varios; falta uno → vacío). Costo = igual pero hasta la fecha que rige: **Fecha Done › Nueva fecha límite › fin del CPM**. Si el Costo pasa del Costo plan es **sobrecosto**: la celda sale en rojo (con el exceso en el título); si se cierra antes, el costo baja y no se pinta.
- **Decisiones del usuario (2026-12-10):** (1) lo que **sigue abierto** (sin Fecha Done y sin Status en etiqueta «hecho») y ya pasó su fin (Nueva fecha límite o fin del CPM) **sigue sumando costo hasta hoy** (`finDelCosto`, origen «abierto»; el ojito lo dice); (2) una Fecha Done o Nueva fecha límite **anterior al inicio del CPM** deja el costo en **$0 con aviso** (alerta «Datos para calcular el costo») y no sigue sumando; (3) los **costos de software** van en el Plan Cost **y** en el Final Cost.
- **Item con subelementos:** no lleva horas por día propias (celda derivada, vacía); sus Horas plan, Costo plan y Costo son la suma de los de sus subelementos (cada uno con su CPM, Responsable y fechas).
- **Fechas reales solas:** en un tablero con columna `costo_cpm`, al pasar el Status desde la pantalla a una etiqueta «en curso» (Working on it) se llena el Inicio real con hoy, y a «hecho» (Done) la Fecha Done, si estaban vacías (`dominio/fechas-automaticas.ts`); se pueden corregir a mano.
- **Presupuesto:** el RH **real** suma solo lo terminado (con Fecha Done); el **proyectado** suma todo. Los directos validados se suman a ambos.
- Las plantillas B y C siguen con el modelo anterior (Horas × costo por hora, tipo `costo_horas`).

### Resumen de arriba, ojito y alertas generales (2026-12-10)

- **Columnas ocultas** (PM-024 y Clase A v21): Hrs. Plan, Plan Cost $ y Final Cost $ (item y subelemento). Se siguen calculando y se ven en el ojito.
- **Resumen arriba del tablero** (`ui/tablero/ResumenTablero.tsx`, tableros con columna `costo_cpm`): **Plan Cost** = suma del costo plan de los ITEMS (el de un item con subelementos ya es la suma de ellos) + **costos de software**; **Final Cost** = suma del costo de los items con fechas reales + **costos de software** (desde el 2026-12-10 el software va en los dos), en rojo si pasa del Plan Cost. `dominio/totales-costo.ts` (+ tests). Las cifras se nombran con el título de las columnas de costo del tablero.
- **Costos de software** (migración `20261210200000_costos_software.sql`, tabla `costos_software`: descripción, monto, orden; quitar una línea la ARCHIVA): el ✎ del Plan Cost abre `CostosSoftwareModal` (varias líneas, «+ Agregar costo de software»); op `costos_software.guardar` {lineas} con la lista completa (`dominio/costos-software.ts` valida y decide insertar/actualizar/archivar; `datos/costos-software.ts` escribe; historial `costos_software` con antes/después). Los edita quien puede editar todo el tablero (`editar_valor` sin «solo lo mío»). El GET del tablero trae `costosSoftware`.
- **Se quitó el botón «Presupuesto»** (y `PresupuestoModal.tsx`). Las tablas, la API `/presupuesto` y las acciones `presupuesto_*` siguen en el código, sin pantalla (sin datos en la base).
- **Ojito** (columna fija al final de cada fila, item y subelemento, en todos los tableros): popup `DetalleFilaModal` de solo lectura con TODAS las columnas (también las ocultas), sus alertas, lo que le falta para el costo y hasta qué fecha se calculó su costo (Done / Nueva fecha límite / fin del CPM). «Editar y bitácora» abre el panel del elemento.
- **Botón general de alertas** (en lugar de la columna «Alertas» y del botón «Datos faltantes»; tableros con `plantilla_id` o `desde_iniciativa`): una luz roja con la cantidad cuando hay algo; gris y deshabilitado si todo está bien. Popup `AlertasModal` con (1) **Alertas** de cada elemento (`calc.alertas`, las mismas reglas de `dominio/alertas.ts`, ahora sin depender de la columna), (2) **Datos para calcular el costo** (`calc.faltanCosto` ← `faltantesDeCosto` en `costo-cronograma.ts`: sin CPM, sin horas por día, sin Responsable, rol sin Costo Hora, o Fecha Done / Nueva fecha límite anterior al inicio del CPM = costo 0; solo elementos que llevan su propio costo) y (3) **Datos para las métricas** (la revisión de `datos-faltantes`, solo lo pendiente; se pide al abrir el tablero y al abrir el popup). El nombre de cada elemento abre su ojito.
- **Ya no se agrega la columna «Alertas»** a los tableros nuevos ni con «Actualizar a la plantilla» (`conColumnasPorDefecto` = solo `conColumnasDelPadre`); el tipo `alertas` sigue existiendo para lo viejo pero no se ofrece al crear una columna, y la tabla, el detalle y el menú de columnas no lo muestran. Las de PM-024 quedaron archivadas.
- **Encabezado:** el código va pegado al nombre («PM-024 · Test Plantilla Clase A»); se quitó el dropdown de Categoría (se elige al crear el tablero).
- **«Step Project»:** en los tableros de categoría proyecto la columna del nombre de los items se titula «Step Project» (antes «Elemento»).
- **Barra del CPM** (toda columna Plan inicio–fin): píldora como la de Monday con el texto corto («dic 21 - 24»; con el año si no es el actual) en el **color de la etiqueta del Status** del elemento. El **progreso solo se ve en «Working On It»** (etiqueta de categoría `en_curso`): se pinta el tiempo transcurrido (días corridos, hoy cuenta) y el resto queda del mismo color, apagado; con cualquier otro Status va llena (Done con ✓); sin Status, gris. `dominio/barra-timeline.ts` (+ tests), `BarraTimeline` en `ui/celdas/basicas.tsx`, `--barra-*` en globals.css. El tinte azul/rojo de fin de semana/festivo de la celda se conserva alrededor.
- **«Actualizar a la plantilla» con grupos renombrados:** igual que las columnas (que se emparejan por rol), un grupo que la plantilla renombró se empareja por su **fase** (V, A, L, O, R) si es el único de esa fase en la plantilla y en el tablero hay un único grupo activo de esa fase sin pareja por título; el tablero lo **renombra** (`gruposRenombrados`, se ve en el popup y queda en el historial) en lugar de agregar un grupo nuevo con sus elementos repetidos. Un grupo archivado con el nombre nuevo (la repetida de una actualización anterior) no tapa al activo. Si hay varios grupos de esa fase no se adivina: entra como nuevo y se avisa. PM-024 (2026-12-10): se archivó el grupo repetido «R | Resultado | Beneficio (Clase A)» con sus 3 elementos vacíos; el original «(Clase C)» queda para que la actualización lo renombre.
- **Menú «Administrar»** (`ui/tablero/MenuAdministrar.tsx`, a la derecha del encabezado, SOLO Admin): + Grupo, + Columna, Actualizar a la plantilla, Comparar con Monday y Traer bitácora y archivos (tableros de Monday), Guardar como plantilla y Archivar tablero (separado, en rojo). Antes eran botones sueltos. Los «＋» chicos del encabezado de la tabla (agregar columna de item / de subelemento) siguen con el permiso de estructura.
- **Botón «Iniciativa IN-xxx»** (al lado de Alertas; solo proyectos con `desde_iniciativa`): popup `IniciativaModal` de SOLO LECTURA con todo lo de la iniciativa de origen como en Gestión de Iniciativas: Status y etapa (grupo) arriba; pestañas Datos (todas sus columnas, también las ocultas, con espejos y columnas «Calculada por la app»), Bitácora e Historial. `GET /api/tableros/tableros/[id]/iniciativa` → `datos/iniciativa-del-proyecto.ts` (busca por Ini ID en el tablero oficial de Iniciativas; calcula `valoresApp` y extras solo de ella). Permisos: poder ver el proyecto Y ver esa iniciativa con el acceso propio al tablero de Iniciativas (403 «No tienes acceso a la iniciativa» si existe pero no la ve); la bitácora y el historial usan las rutas de siempre del tablero de Iniciativas.
- **Burbujita 💬** (antes «↗», junto al nombre de cada fila; con el número de actualizaciones si tiene): abre `ElementoPanel` SOLO con **Bitácora** e **Historial de cambios**. Se quitaron su pestaña «Detalle» (lo muestra el ojito), el dropdown de **Grupo** y el botón Archivar (la fila tiene 🗑). Ya no hay pantalla para mover un elemento de grupo (la op `elemento.mover` sigue en el servidor). El botón del ojito ahora dice «💬 Bitácora e historial». Las columnas ocultas que quedan fuera de Iniciativas son todas calculadas, así que no se perdió ninguna edición.
- **Número de la burbujita:** cuántos mensajes tiene la bitácora (actualizaciones + respuestas, también las que llegaron por correo) en un globito sobre la burbuja, como Monday («99+» desde 100); sin mensajes, la burbuja gris sola. Se refresca al publicar desde el panel; lo que llega por correo, al recargar el tablero.
- **Correo a la bitácora de cada entregable y actividad** (como ya tenían las iniciativas, ver `bitacora-correo` y `apps-script/bitacora-correo-README.md`): la dirección lleva el **ID del elemento** en su proyecto: `gazelia+pm-024-007.<etiqueta>@c807.com` (items y subelementos; el Ini ID sigue para Iniciativas). Se muestra en la bitácora de la burbujita con «Copiar». Mismas reglas: solo remitentes @c807.com, sin historial citado, adjuntos, sin duplicar por Message-ID. Al recibir, `datos/correo-bitacora.ts` busca el ID en el tablero oficial de Iniciativas (Ini ID, solo items) y en los proyectos vigentes cuyo código es el inicio del ID (columnas con rol `id_elemento`), y la etiqueta firmada decide. El Apps Script NO cambió (manda todo lo que llega a `gazelia+…`). Solo tableros de categoría proyecto con ID; PML y Estrategia no tienen dirección.
- **ID en los proyectos creados desde una plantilla:** antes solo la sincronización con Monday numeraba (PM-003-027), así que los proyectos nacidos en la app (PM-024, los de Aprobadas) no tenían columna «ID». Ahora `datos/ids-elemento.ts` (`asegurarIdsElementos`, mismas reglas de `dominio/id-elemento.ts`: un contador para los dos niveles, en el orden del tablero, los archivados no se numeran) corre al crear el tablero (`crearDesdeDefinicion`; no toca los que vienen de Monday) y al final de «Actualizar a la plantilla»; lo que se crea a mano ya recibía su número (autonumero). «Guardar como plantilla» ya **no copia** la columna «ID» (lleva el código de ESE proyecto). PM-024 se numeró el 2026-12-10 (PM-024-001…009).
- **«Vaciar»** en toda celda de lista (dropdown, p. ej. Type) y de persona (p. ej. Responsible), como ya tenía el Status: deja la celda en blanco. **Hrs. Day** (rol `horas_dia`) se muestra centrado; los demás números, a la derecha.
- **Resumen en la fila de la barra:** Plan Cost, Final Cost (cifras compactas; el desglose va en el tooltip) y el botón de alertas (más pequeño) van a la derecha de la misma fila que Tabla/Gantt, + Grupo, + Columna, Columnas y Buscar.
- **Tipo por fase:** «Entregable» solo en la fase Launch (grupo con fase L); en las demás fases la lista Tipo ofrece solo Hito y Actividad (un subelemento usa la fase del grupo de su elemento; un grupo sin fase no se restringe). En la pantalla, `columnaTipoSegunFase` (`dominio/pasos-entregable.ts`) quita la opción (salvo que el elemento ya la tenga); el servidor lo rechaza en `escribirValor` (400).

### Plantilla Clase A: grupos V, A y «Entregables»; las fases L/O/R van en la columna «Fase» de los subitems (2026-12-10)

- **Estructura** (plantilla «Clase A: Estratégico», v23): solo tres grupos: **V | Valuación**, **A | Aprobación** y **Entregables** (el antiguo L | Launch renombrado; conserva la fase de grupo L para que «Entregable» siga valiendo en Tipo y el emparejamiento de grupos). Ahí se agregan los items (cada entregable); sus subitems llevan la columna **«Fase»** (Lista de una opción, solo nivel subelemento, sin rol todavía): L · Launch, O · Operación (Implementación) o R · Resultado | Beneficio. De ahí se empezará a medir por fase. Los grupos O y R desaparecen: sus elementos estándar (Capacitación, HyperCare, Traslado, Lecciones, Beneficio, Reporte, Cierre OP) quedan como subitems de «Entregable 1» con Fase O/R; «Entregable 2» queda vacío.
- **PM-024** se acomodó con un script único (respaldos en el scratchpad de la sesión): el grupo L se reactivó y se renombró «Entregables»; «E1: Desarrollo» es el item y de él cuelgan sus 6 pasos (Fase L) y los 7 elementos que estaban en O y R (Fase O/R, valores pasados a columnas de subelemento). Se **archivaron** (nada se borró): los grupos O y R, el subitem «E1: Desarrollo» que colgaba de Capacitación (un subelemento no puede tener subelementos) y los marcadores «Entregable 1/2» y «HITO Traslado…» que «Actualizar a la plantilla» agregó como subitems.
- **Pendiente:** las métricas que miran los grupos L/O/R o los subitems de la Fase 3 no leen aún esta estructura (próxima etapa); las plantillas B y C no cambiaron; la columna «Fase» aún sin rol.

### Paquete «Innovación» y nueva lista de desarrollo (2026-12-28)

Pedido del usuario. El popup del Tipo «Entregable» ofrece ahora **tres paquetes**: «De desarrollo», **«Innovación»** y «Otro» (`PAQUETES_ENTREGABLE`;
la op `entregable.pasos` recibe `paquete: "desarrollo" | "innovacion" | "otro"` y sigue aceptando `desarrollo: false` = «Otro»; el historial guarda
`{ desarrollo, paquete, … }`).
- **Desarrollo** (lista de la imagen del usuario, 11 pasos): Requerimiento terminado → **Envío a desarrollo** (nuevo, L) → Análisis técnico → Desarrollo
  por iteraciones +QA → UAT xCKU → Salida en vivo → Capacitación → HyperCare → Traslado del soporte → Lecciones aprendidas → Cierre del entregable.
  `PASOS_ENTREGABLE_BASE` igual; sale «Transición a Mesa de Ayuda» (las plantillas A/B/C ya no la traían). En la base, las 3 plantillas ya la tienen.
- **Innovación**: nace con los 3 pasos del prototipo AL INICIO (**Presentación Prototipo, Fixes al Prototipo, Visto bueno del prototipo**, fase L, sin
  responsable; `PASOS_PROTOTIPO`) y luego los de desarrollo (`PASOS_INNOVACION_BASE`, 14). Es una **lista independiente** (decisión del usuario): editar la
  de desarrollo no la toca. Vive en la plantilla (`definicion.pasosEntregableInnovacion`; las 3 plantillas A/B/C ya la tienen guardada) y se edita en
  Plantillas → Estructura (tarjeta nueva). Como desarrollo, agrega su subelemento en los items de beneficio del Cierre (`midePorCierre`). Ninguna métrica
  lee el paquete.

### Pasos del entregable «Otro» (2026-12-10)

Al elegir el Tipo «Entregable» el popup sigue preguntando «De desarrollo» u «Otro». **Otro** ya no queda vacío: recibe su propia lista de pasos, por defecto solo **«Lecciones aprendidas con el equipo»** (`PASOS_OTRO_BASE`). Igual que la de desarrollo, vive en la plantilla (`definicion.pasosEntregableOtro`, sin la clave rige la base; lista vacía = sin pasos) y se edita por clase en Plantillas → Estructura (segunda tarjeta de pasos). La op `entregable.pasos` recibe `desarrollo: false` para usarla; `guardarComoPlantilla` conserva ambas listas. Las plantillas A, B y C no tienen lista propia: las tres usan la base.

## Pasos de desarrollo con fase: Launch + Operación + Resultado (2026-12-11)

Al elegir «De desarrollo» en el popup del Tipo «Entregable», el entregable recibe **13 subelementos** por defecto (antes 6): los 6 pasos de Launch y las 7 actividades estándar de Operación y Resultado
(Capacitación a Mesa de Ayuda, HyperCare, Traslado del soporte, Lecciones aprendidas; Beneficio confirmado mes 1, Reporte de beneficio, Cierre del entregable).

- Cada paso es `{ nombre, fase? }` (`PasoEntregable`, `dominio/pasos-entregable.ts`). Al crearse, la op `entregable.pasos` llena la columna «Fase» del subelemento
  (lista sin rol llamada «Fase» en el nivel sub, con opciones L/O/R) con la fase del paso; si el tablero no tiene esa columna, el subelemento nace sin fase.
  Los 6 de Launch nacen con **L** (decisión propuesta; antes no se llenaba); los 4 de Operación con **O**; los 3 de Resultado con **R**.
- Las listas guardadas antes como texto solo (`["Paso 1", …]`) se siguen leyendo: `limpiarPasos` acepta texto o `{ nombre, fase }`; esos pasos nacen sin fase.
- Se editan por plantilla en Tableros → Plantillas → Estructura: cada paso tiene su selector de fase. «Restaurar los de origen» devuelve los 13 (o el único de «Otro», con fase O).
- «Otro» sigue con «Lecciones aprendidas con el equipo» (ahora con fase O).

### Beneficio y Reporte pasan al grupo «Cierre» (2026-12-11, pedido del usuario)

«Beneficio confirmado mes 1 (real vs BC)» y «Reporte de beneficio a GG / Sponsor» **ya no son pasos del entregable de desarrollo** (la lista base quedó en **11**: 6 de Launch y 5 de Operación/Resultado).
Son **items del grupo «Cierre»** de la plantilla Clase A (v28, migración `20261211220000_items_cierre_beneficio.sql`; también se quitaron de los subitems de «Entregable 1»). Al crear un entregable
**de desarrollo** (op `entregable.pasos`), la app agrega un **subitem con el nombre del entregable** bajo cada uno de esos items, para medir el beneficio de cada entregable como subitems de esa fase.

- Los items se buscan **por nombre** (sin tildes ni mayúsculas) entre los items del tablero (`ITEMS_CIERRE_ENTREGABLE`, `dominio/pasos-entregable.ts`); un tablero que no los tiene (otras plantillas, o uno viejo sin «Actualizar a la plantilla») no recibe nada. «Otro» no los usa.
- Responsable del subitem: el de «Beneficio» = César Vásquez; el de «Reporte» = rol PM (igual que antes). El item «Reporte» de la plantilla lleva el rol PM; «Beneficio» sin responsable en el item.
- Los items nuevos no traen **Days**: el subitem tampoco, así que salen en las alertas «Sin “Days”» y el CPM de Cierre espera esos días.
- Los entregables que ya existían **no** se migran solos: conservan sus 13 pasos viejos.

### Selector «Fase» del encabezado de cada grupo: quitado (2026-12-11, pedido del usuario)

El dropdown «Fase L ▾» junto al nombre de cada grupo en el tablero, y el «Fase VALOR» de Plantillas → Estructura → Grupos, **se quitaron de la pantalla** (las fases se manejan ahora de otra forma).
El dato `grupo.fase` **sigue guardado** y la regla «Entregable solo en Launch» lo sigue leyendo; solo ya no se ve ni se cambia desde la pantalla (la op `grupo.editar` aún acepta `fase`).

**La columna «Fase» de los SUBITEMS (L · O · R) sigue.** El mismo día se quitó por un malentendido (migración `20261211230000_quitar_columna_fase.sql`) y se restauró (`20261211240000_restaurar_columna_fase.sql`): las columnas archivadas de PM-024 y PM-025 se desarchivaron y las plantillas (Clase A v30 y la de prueba) la recuperaron, con los valores de fase de los subitems de «Entregable 1». El selector de fase de cada paso en Plantillas → Estructura también sigue.

## Plantilla Clase A: grupo «Cierre» (2026-12-11)

La plantilla «Clase A: Estratégico» (v25) tiene un cuarto y último grupo, **Cierre**, en verde (`#00c875`), con un item: **«Cierre OP del proyecto»**. El grupo no lleva fase VALOR (decisión propuesta: no se inventó una medición para él);
por eso la regla «Entregable solo en Launch» no lo restringe (un grupo sin fase no se limita). PM-024 lo recibió con «Actualizar a la plantilla». Respaldo de la versión anterior de la plantilla (v24) en el scratchpad de la sesión.

## Responsable por rol: PM / CKU (2026-12-11)

Un elemento (item o subelemento) de un **proyecto** puede tener como responsable a «quien tenga el rol PM o CKU» en vez de una persona fija.

- **Marca:** `elementos.responsable_rol` (`'pm' | 'cku'`, null = persona normal; migración `20261211120000_elementos_responsable_rol.sql`). La columna Responsable sigue guardando a la persona
  (así sale su nombre y «solo lo mío» funciona igual); la marca solo dice de qué rol viene. Lógica pura en `dominio/roles-proyecto.ts`.
- **Cómo se marca:** en un proyecto, junto a la celda Responsable aparece un botón (⚑, o «PM»/«CKU» si ya tiene rol). Elegir un rol lo marca y, si el proyecto nació de una iniciativa,
  pone de una vez a esa persona (op `elemento.rol_responsable`). Elegir a una persona a mano en la celda lo saca del rol (así «Reasignar roles» no le pisa lo elegido).
- **En la plantilla:** la marca viaja en la definición (`ElementoDef.responsableRol`): «Guardar como plantilla» (con elementos) la conserva; «Actualizar a la plantilla» la copia a los elementos nuevos.
  Al crear el proyecto desde una iniciativa (Calidad y Cumplimiento → Aprobadas), el Responsable de cada elemento marcado es el PM o el CKU de la iniciativa. Un rol sin persona (p. ej. iniciativa sin CKU)
  deja el Responsable vacío: no se le pone el PM en su lugar.
- **Si cambia el PM o el CKU:** Administrar → **Reasignar roles** (op `proyecto.roles`, solo proyectos nacidos de una iniciativa). Muestra quién es cada rol HOY en la iniciativa, cuántos elementos
  cambian y, al confirmar, los reasigna (queda en el historial de cada elemento). Lo marcado con un rol que ya tiene a la persona correcta no se toca.
- **Sponsor no es un rol de este tipo:** en Iniciativas es un espejo (dato del directorio del CKU), no una persona elegida. PKU es una casilla.
- **La banderita** no cambia de texto (el nombre de un rol se confundiría con el de una persona): con rol se pinta de color y el menú marca con ✓ cuál está elegido.
- **Responsable de cada paso del entregable (2026-12-11):** un paso (`PasoEntregable`) puede traer `rol` («pm» | «cku») o `persona` (nombre en el Directorio, sin importar tildes; si ya no existe, el paso nace sin responsable).
  Con `rol`, el subelemento nace marcado como responsable por rol y con la persona de ese rol si el proyecto nació de una iniciativa; con `persona`, con esa persona. En la lista base:
  «Beneficio confirmado mes 1 (real vs BC)» → César Vásquez; son del PM del proyecto «Capacitación a Mesa de Ayuda / RtB (Plan de Capacitación)», «Traslado del soporte a Mesa de Ayuda / RtB» (antes llevaba «HITO» en el nombre), «Lecciones aprendidas con el equipo» (también en «Otro»), «Reporte de beneficio a GG / Sponsor» y «Cierre del entregable». Se editan por paso en Plantillas → Estructura (selector «Sin responsable / Rol: PM / Rol: CKU / persona»).

### Responsable principal y secundarios, anchos y «Days» (2026-12-11; la columna se llamó «Días para completar» hasta ese mismo día)

- **Responsable con secundarios** (`dominio/responsables.ts`, + tests): la columna Responsable (rol `responsable`, tipo persona con «Permitir varias personas») guarda una **lista ordenada**: la primera persona es el **principal** y las demás son **secundarias**. No hay campo nuevo ni migración. En la celda se ve **solo el principal** (el texto flotante lista a los secundarios); al hacer clic, el popup tiene la sección **Principal** (una persona; elegir otra la reemplaza y la saca de los secundarios) y **Secundarios** (casillas; solo sale cuando hay principal). «Vaciar» del Principal deja la celda en blanco. Si la columna no permite varias personas, se comporta como antes (una sola). Clase A v26 y PM-024 ya traen el Responsible (item y subelemento) con varias personas.
- **Costo con varias personas** (regla propuesta, 2026-12-11): cada persona, principal o secundaria, trabaja las mismas horas por día y **cobra su costo por hora**: el costo es horas × la SUMA de los costos por hora de todas (antes era el promedio). Si a alguna le falta el costo por hora de su rol, el costo queda vacío (como antes). Aplica a Plan Cost, Final Cost y al «Costo por horas» de B y C (`costoPorHoras`).
- **Responsable por rol**: el rol (PM / CKU) solo llena al **principal**; los secundarios se conservan al asignar y al «Reasignar roles» (`conRol`, `planReasignar`). Elegir a mano otro **principal** saca al elemento del rol; cambiar solo los secundarios no.
- **Anchos sin scroll horizontal** (`anchoDe` en `TableroVista.tsx`; ajustado el mismo día): cada columna de datos tiene el ancho justo para leerse, por rol (Responsable 160 px, Horas por día 72, Days 96) o por tipo (fecha 92, Status 96, CPM 118…); el nombre ocupa el 23 % (17 % hasta el 2026-12-14) y lo que sobre se reparte entre todas en la misma proporción. El ancho mínimo de la tabla es la suma de esos anchos (≈1300 px con las columnas de Clase A): solo una pantalla más angosta desplaza. Los títulos se parten en varias líneas si no caben. Un `ancho` guardado en la columna manda sobre esto.
- **«Days»** (antes «Días para completar»; el nombre cambió el 2026-12-11 por pedido del usuario, en la etiqueta del rol, los textos y los títulos de las columnas y plantillas ya creadas: migración `20261211210000_columna_days.sql`; la lógica sigue leyendo el rol `dias_plan`, no el título) (rol `dias_plan`, tipo **número** que se captura; el mismo día fue un tipo calculado `dias_plan` que ya no existe: la migración pasó sus columnas a número): los días hábiles (lunes a viernes sin asuetos, `diasHabiles`) que dura el elemento. Va justo después del CPM, a nivel item y subelemento. Un **item con subelementos** no lleva días propios: muestra los días hábiles de **su** CPM (celda derivada, de solo lectura). Los tableros viejos la reciben con «Actualizar a la plantilla».

### CPM automático desde la fecha de inicio (2026-12-11) — RETIRADO el 2026-12-21

> **Ya no rige (pedido del usuario, 2026-12-21).** Las fechas CPM de los entregables **ya no se calculan solas**: se editan a mano en la
> columna CPM (con el bloqueo por plantilla de «Fechas CPM editables», si aplica). **«Days» ya no se captura**: muestra los días hábiles
> que lleva cada elemento según **su propio** CPM (inicio y fin incluidos, sin fines de semana ni asuetos; `diasHabiles`), en items,
> items con subelementos y subelementos; sin CPM queda vacío y no hay aviso «Sin Days». El servidor rechaza escribir «Days» (400).
> La **fecha de inicio se quitó** (decisión del usuario): ya no se pide en Aprobadas (el popup quedó como «Crear el proyecto», con el
> código: `CrearProyectoModal`), ni hay ✎ «Inicio del proyecto» en el tablero (se quitó la op `tablero.fecha_inicio`).
> `tableros.fecha_inicio` queda en la base con lo que tenían PM-2707 y PM-2708, sin uso. Los CPM que ya se habían calculado se
> conservan como fechas normales, editables. Código: `dominio/cpm.ts` (antes `cronograma-auto.ts`), `diasDelCpm` en `dominio/calculos.ts`.
> Lo de abajo queda como historia.
>
> **2026-12-28 — la fecha de inicio vuelve, solo como DATO** (pedido del usuario: «tiene que ir por default independientemente su clase»).
> Cifra «Inicio del proyecto» arriba a la derecha de **todo tablero de proyecto** (`categoria = proyecto`: los de plantilla A/B/C y los que
> vinieron de Monday; antes salía solo donde había columna Days). Se cambia con su ✎ (`FechaInicioModal`, op `tablero.fecha_inicio`,
> `fechaInicioValida` en `dominio/cpm.ts`, 2020–2040; «Quitar la fecha» la deja en null). La cambia **quien puede editar todo el tablero**
> (Admin; el PM en su proyecto), como los costos de software, no quien solo ve «lo suyo». Deja historial. **No mueve el CPM** ni nada más.
> Aprobadas → «Crear el proyecto» sigue sin pedirla.

Pedido del usuario: el CPM de la Fase 1, la Fase 2 y Launch se calcula solo, en cadena, a partir de una **fecha de inicio** del proyecto y de los **Days** de cada elemento. Lógica pura en `dominio/cronograma-auto.ts` (+ tests); la guarda `datos/cronograma-auto.ts` (`recalcularCronograma`).

- **Fecha de inicio** (`tableros.fecha_inicio`, migración `20261211150000_cpm_automatico.sql`): se **pide al asignar la Clase** en Calidad y Cumplimiento → Aprobadas (popup `InicioProyectoModal`; `POST /api/iniciativas/clase` recibe `fechaInicio`, obligatoria si se va a **crear** el proyecto; si el proyecto ya existe solo se corrige la Clase y no se pregunta). Después se cambia con el ✎ de «Inicio del proyecto» (arriba a la derecha del tablero; op `tablero.fecha_inicio`, **solo un Admin** desde 2026-12-11: el ✎ no aparece para los demás y el servidor responde 403). «Quitar la fecha» devuelve el CPM a manual y conserva las fechas. Un tablero sin fecha de inicio (todos los demás) no cambia en nada.
- **La cadena**: las **hojas** son los items sin subelementos y, en un item con subelementos, cada subelemento. Van en UNA sola línea en el orden del tablero (grupos, items, subelementos): la primera arranca en la fecha de inicio (o el primer día hábil después si cae en fin de semana o asueto); cada una siguiente arranca el **día hábil siguiente** al fin de la anterior; el fin = inicio + sus Days, **inicio y fin incluidos** (1 día = empieza y termina el mismo día; es el mismo conteo de `diasHabiles`). Incluye los grupos V, A, Entregables y Cierre; el Entregable 2 arranca tras el 1 y el Cierre tras el último (decisión del usuario: en secuencia, no en paralelo).
- **Item con subelementos** (Launch): su CPM es el **mínimo de los inicios y el máximo de los fines** de sus subelementos; los Días se capturan en los subelementos.
- **Sin Days** (vacío, 0, negativo o decimal): esa hoja **no tiene CPM** (se limpia), sale en las **alertas** del tablero («Sin “Days”…») y la cadena **sigue desde el último fin calculado** (decisión del usuario).
- **CPM de solo lectura** donde hay cálculo (el tablero tiene fecha de inicio y la columna Días en ese nivel): la celda no se edita y el servidor lo rechaza (409). Para moverlo se cambian los Días, el orden o la fecha de inicio (decisión del usuario).
- **Se guarda, no se calcula al leer**: `recalcularCronograma` escribe los CPM en `elementos.valores` (RPC `tablero_fijar_valores`: toca solo esa llave del jsonb y no deja historial), así el Gantt, el costo y las métricas leen el CPM de siempre. Se recalcula tras cambiar los Días y tras las ops que lo pueden mover (alta, baja, mover y reordenar elementos, mover o archivar grupos, columnas, pasos del entregable, «Actualizar a la plantilla», fecha de inicio) y al crear el proyecto. Solo escribe lo que cambió. Cambiar de posición un subelemento recalcula su fecha con base en el anterior.
- **No mira fechas reales**: Done Date / New Limit Date no mueven la cadena (es el plan); sí cambian el Final Cost como siempre.
- **PM-024** sigue sin fecha de inicio (su CPM es el manual de antes); se le sembraron los Días del Kick Off. Con el ✎ se le pone fecha y se recalcula. Prueba: `datos/cronograma-auto.integration.test.ts` (`TABLEROS_IT=1`).

#### Fechas CPM bloqueadas por la plantilla (2026-12-14)

Casilla **«Fechas CPM editables»** en Tableros → Plantillas → Editar (`plantillas.definicion.cpmBloqueado`, sin migración y sin versión nueva). Apagada, en los tableros nacidos de esa plantilla **solo un Admin escribe a mano las fechas CPM** (columna con rol `plan`); los demás la ven de solo lectura y el servidor lo rechaza (403). Se lee de la plantilla en cada momento: aplica también a los tableros que ya existen. Solo gobierna el modo MANUAL (sin fecha de inicio): el CPM automático se calcula solo y nadie lo escribe a mano (decisión del usuario). Código: `puedeEditarCpm` (dominio/cronograma-auto.ts), `cpmBloqueadoDelTablero` (datos/plantillas.ts), guardia en `escribirValor`.

### New Limit Date con aprobación del Sponsor (2026-12-11)

Pedido del usuario: llenar la «New Limit Date» pide una **razón** y un **responsable**, y la fecha solo entra en vigor si el **Sponsor** la aprueba (de preferencia por Google Chat). Lógica pura en `dominio/nueva-fecha.ts` (+ tests); servidor en `datos/nueva-fecha.ts`; Chat en `features/google-chat/flujos/nueva-fecha/` (ver `docs/google-chat.md`). Tablas `tablero_solicitudes_fecha` y `google_chat_contactos` (migración `20261211180000_solicitudes_nueva_fecha.sql`).

- **Dónde aplica:** la columna con rol `nueva_fecha_limite` de los tableros «proyecto» que **viven en la app** (`sincroniza_monday = false`; hoy PM-024 y los que nazcan de Aprobadas). Los proyectos que se sincronizan con Monday siguen igual (la fecha se escribe en Monday).
- **La celda no se edita:** muestra la New Limit Date vigente (la aprobada) con ⏳ si hay una pendiente o ✖ si lo último se rechazó. Al hacer clic abre el popup: pedir una fecha (fecha + **razón**, mínimo 15 caracteres + **responsable del atraso**), ver la pendiente (a quién le llegó por Chat), cancelarla, aprobar o rechazar si quien mira es aprobador o Admin, y el historial. Escribirla directo (`valor.cambiar` o en el alta) da 409.
- **Responsable del atraso = un ROL** (cambio del 2026-12-11, decisiones del usuario): el PM elige **PM, CKU o Sponsor** (`ROLES_ATRASO`) y el popup muestra de una vez el rol con su nombre («CKU · Ana López»: quién lo tiene hoy en la iniciativa; PM y CKU salen de la iniciativa, el Sponsor de su Estrategia; varios nombres se unen con «y»). La solicitud guarda el rol (`responsable_rol`, migración `20261211250000_solicitud_fecha_responsable_rol.sql`) y el nombre de ese momento (`responsable_nombre`); un rol sin persona se acepta y queda solo el rol. Las solicitudes de antes (persona) siguen mostrando esa persona. **La aprobación del Sponsor incluye al responsable elegido.** Chat y /aprobaciones muestran «Responsable: CKU · Ana López».
- **«Desarrollador»** (2026-12-17, decisiones del usuario): cuarta opción del responsable del atraso = **otro desarrollo afectó a este**. Al elegirla se habilita un campo de texto obligatorio, «¿Qué otro desarrollo afectó a este?» (5–300 caracteres, en una línea; `leerDetalle`). No es una persona del proyecto: la solicitud guarda el texto en `responsable_detalle` y la aprobación lo copia al elemento (`elementos.atraso_detalle`; migración `20261217100000_responsable_atraso_desarrollador.sql`). Chat, /aprobaciones, el aviso push y el historial muestran «Desarrollador · Lo afectó: PM-031 Integración con SAP». También se elige en el ojito (sin New Limit Date): ahí se escribe el texto y se guarda con «Guardar». **Su atraso no le cuenta a nadie** (igual que Sponsor); en el detalle de Cumplimiento y Calidad sale como «Desarrollo».
- **Efecto en las métricas (construido, 2026-12-11):** el responsable por rol **le cuenta a ese rol** (al CKU en /players, al PM en el suyo). Al aprobarse, la aprobación también escribe ese rol en el elemento (`elementos.atraso_rol`); ver «Medición por item» abajo.
- **Pendiente no cuenta** (decisión del usuario): mientras espera, métricas, costo y Calidad siguen con la fecha anterior. **Rechazada** (motivo obligatorio): se descarta, el PM recibe el motivo por Chat y puede pedir otra. **Aprobada**: se escribe en la celda con historial a nombre de quien aprobó. Pedir otra mientras hay una pendiente **cancela** la anterior (propuesta mía).
- **Quién aprueba:** los **Sponsors del proyecto** = la columna Sponsor de la Estrategia ligada a la iniciativa de la que nació (el espejo «Sponsor» del tablero de Iniciativas); si son varios, basta uno (propuesta mía). **Un Admin puede aprobar o rechazar en su lugar**; un proyecto **sin Sponsor** le manda la solicitud a los Admins (decisión del usuario). Si dos tocan a la vez, gana el primero.
- **Cómo se aprueba:** tarjeta de Google Chat en el mensaje directo del Sponsor (Aprobar / Rechazar con motivo / Abrir en la app) y, de respaldo, la página **`/aprobaciones`** (no está en el menú ni en /roles: cualquier cuenta con rol entra y ve solo lo suyo; un Admin, todo) o el popup de la celda. Recordatorio diario por Chat (L–V 9:00) de lo que lleva más de un día pendiente.
- **Límite de Chat:** el bot solo le puede escribir a quien ya le escribió alguna vez (o a quien el admin de Workspace se lo instaló). Para llegarle a todos los Sponsors hace falta publicar el bot como privado en el Marketplace e instalarlo para la organización.
- Prueba: `datos/nueva-fecha.integration.test.ts` (`TABLEROS_IT=1`, con Chat apagado).

### Medición por item de Calidad y Cumplimiento en proyectos de plantilla nueva (reglas del usuario, 2026-12-11; CONSTRUIDA)

Para los proyectos **de la app creados desde una iniciativa** (`seMidePorItem`: categoría proyecto, sin board de Monday, con `desde_iniciativa`; hoy PM-024), Cumplimiento y Calidad se miden **por item** (items y subitems, todos cuentan: respuesta del usuario). Los de Monday siguen con la medición de siempre; estos proyectos **ya no entran** en la medición por Fase 3 (`entregablesPm`, `proyectosFase3Nueva`, `calidadUnits`) para no contarse doble.

- **Cumplimiento:** el item es **tarde** si su Done Date es mayor que la Limit Date y **no** hay New Limit Date; si hay New Limit Date (aprobada) y el Done Date es mayor que esa New Limit Date, también es tarde.
- **Calidad:** si hay atraso contra la **Limit Date** (Done Date > Limit Date) la calidad del item es **0**; la New Limit Date ya no se mira. Si no, 100.
- **Sin veredicto (propuesta mía, confirmada por el usuario):** un item que no está Done, no tiene Done Date o no tiene Limit Date **no cuenta todavía** (ni suma ni resta); un item vencido sin Done Date tampoco.
- **Responsable del atraso:** por **rol** (PM, CKU o Sponsor), lo escoge el PM. Con New Limit Date lo aprueba el Sponsor junto con la fecha y la aprobación lo escribe en el item. Sin New Limit Date lo elige el PM directamente, **sin aprobación** (decisión del usuario), en **el detalle de la fila (el ojito) → «Responsable del atraso»** (op `elemento.atraso_rol`; con una New Limit Date en el elemento da 409: ya lo fijó la aprobación). Se guarda en `elementos.atraso_rol` (migración `20261211260000_elementos_atraso_rol.sql`; null = sin elegir).
- **A quién le cuenta (`lib/medicionItem.ts`, lógica pura con pruebas):**
  - un **atraso** (Cumplimiento tarde o Calidad 0) le cuenta al **rol elegido**; **sin elegir → PM** y **Sponsor → a nadie** (propuestas mías, confirmadas por el usuario 2026-12-11: el Sponsor no tiene nota propia); **Desarrollador → a nadie** (decisión del usuario 2026-12-17: lo afectó otro desarrollo);
  - lo que **sale bien** le suma al **PM siempre** y al **CKU solo si el item es suyo** (propuesta mía, igual que ya funcionan el PM y el CKU: dueño = el rol de su Responsable por rol, o la persona si es la CKU del proyecto);
  - el CKU de un proyecto = el de la iniciativa (`rolesDelProyecto`).
- **Cómo viaja:** el adaptador de tableros emite en cada item/subitem una columna «Medición» (JSON `{d: dueño, a: rol del atraso, k: CKUs}`, solo en estos proyectos); `projProcess` la lee a `ProjItem.medicion` / `ProjSubitem.medicion`, y su sola presencia marca al proyecto como medido por item. Así llega a todas las páginas sin tocar el DataContext.
- **Dónde se ve:** **Control Tower** (tarjetas y nota del PM: `calcEntregaStats*` / `calcReprocesoStats*`, y la tarjeta principal sin excusas `*Raw`, que usa también el histórico semanal); **/players** (nota del CKU y su detalle: `ckuDetalle.ts`, cada item/subitem como actividad de un proyecto más); **/proyectos** (pestaña «Calidad y Cumplimiento» del reporte: «por item y subitem»; lo cargado al CKU o al Sponsor se lista como «no cuenta»); **Calidad y Cumplimiento** (filas por item con «Atraso de PM/CKU/Sponsor» en vez del dropdown de responsable; el responsable se elige en el tablero).
- Pruebas: `lib/medicionItem.test.ts`, `dominio/medicion-item.test.ts` y, contra la base, `datos/nueva-fecha.integration.test.ts` (el rol que fija la aprobación y el que elige el PM).
- **Pendiente de decidir:** hoy los items ya existentes de un tablero (PM-024) no tienen rol elegido (cuentan al PM) hasta que alguien lo elija; un item sin Days/Limit Date no tiene veredicto.

## Corte de proyectos de Monday, uno por uno (2026-12-21)

Un proyecto traído de Monday deja de depender de Monday cuando su tablero pasa a `sincroniza_monday = false`. Desde ahí la app es su
única fuente: la sincronización lo salta, todos sus campos se editan en la app y su board de Monday queda como copia congelada.

**Qué hace la app con un proyecto cortado:**

- **Métricas:** con `FUENTE_DATOS=tableros` ya se leía de la app. En el respaldo por Monday (FUENTE_DATOS=monday, o sincronización
  con más de 2 h de atraso) `fuente-dashboard.ts::proyectosDeIniciativas` lo trae de la app con el id de su board de Monday y
  `fuenteDatos.ts::conLosDeLaApp` lo cambia EN SU LUGAR por la copia congelada (sin duplicar el board).
- **/proyectos:** el dropdown de status (`/api/proj-status`) y la bitácora (`/api/proj-updates/[itemId]`) escriben y leen en la app si
  el item es de un proyecto cortado (`datos/proyecto-en-la-app.ts`). El status se traduce del texto de Monday a la etiqueta del tablero
  (`dominio/metricas.ts::etiquetaPorTexto`). Los demás proyectos siguen escribiendo en Monday como siempre.
- **El PM edita su proyecto:** `tableros_usuario` (migración `20261221110000`) reconoce como PM, además del de la iniciativa de origen,
  al de la iniciativa cuyo «Project ID» es el código del proyecto y a la persona del primer item (columna Resp / PM / Responsible), la
  misma regla que usa el dashboard. Solo para tableros cortados que vienen de Monday.
- **New Limit Date:** en un tablero que no sincroniza se pide con aprobación (`nuevaFechaConAprobacion`). Sin Sponsor, aprueban los
  Admins (`aprobadoresDelProyecto`).

**Pasos para cortar un proyecto:**

1. Avisar al equipo (PM del proyecto) de que desde ese momento no se edita en Monday.
2. Correr una sincronización y revisar que el proyecto quede con 0 diferencias (resumen de la corrida o «Comparar con Monday» del
   tablero) y que la comparación del dashboard no muestre diferencias en Proyectos.
3. `update tableros set sincroniza_monday = false where id = '<id>' and codigo = '<PM-0XX>';`
4. Verificar: línea verde en /tableros, mismos números en Control Tower, el PM puede editar y /proyectos escribe en la app.
5. Monday: el board en solo lectura o archivado (no borrarlo).

**Volver atrás:** `sincroniza_monday = true`. Monday vuelve a mandar y la siguiente sincronización sobrescribe lo que se editó en la app.

**Proyectos cortados:**

- **PM-023 PreSalida WMS🚛** (tablero `7c7672da-5b46-4b39-b7eb-e727bd153b4e`, board Monday `18442220184`): cortado el 2026-12-21
  (~17:40 UTC) después de la corrida #944, con 0 diferencias. PM: Daniela Alvarez. Las dos rutas del dashboard dan lo mismo.
- **PM-021 Tablero OPL CNC 📶** (tablero `b613f58a-e98c-442d-815b-0dd936f02de6`, board Monday `18439518197`) y **PM-017 Impala 2.0☄️**
  (tablero `f63f4030-67fb-4aac-aa14-0ff320866bf4`, board Monday `18438165885`): cortados el 2026-12-21 (~17:50 UTC) después de la
  corrida #945, con 0 diferencias. PM de los dos: Daniela Alvarez. Las dos rutas del dashboard dan lo mismo.
- **PM-007 VOLT 🏬** (tablero `28232f88-7bc7-4657-a809-58c3ce0dcf4e`, board Monday `18415279873`, 170 elementos): cortado el
  2026-12-21 (~18:05 UTC) después de la corrida #946, con 0 diferencias. PM: Daniela Alvarez. Las dos rutas del dashboard dan lo mismo.
- **PM-004 Migracion MOPA 🙍‍♂️** (tablero `efe745cd-a307-487a-8058-f43724d7f7f1`, board Monday `18415117947`, 129 elementos): cortado
  el 2026-12-21 (~20:15 UTC) después de la corrida #949, con 0 diferencias. PM: Luis Aguilar. Las dos rutas del dashboard dan lo mismo.
  El «1 adjunto sin traer» de sus corridas es un archivo que Monday ya no entrega (salía igual en todas las corridas): no se pierde nada.
- **PM-001 Tablero JD 📶, PM-002 Activos Fijos 💰, PM-010 AIR & SEA ✈️🚢, PM-016 CEDIS LOURDES SV - P1 💢 y PM-022 Legacy - Prov 💦**
  (este último sin código propio: el «PM-022» va en el nombre, como en Monday): cortados el 2026-12-21 (~21:15 UTC) después de la
  corrida #950, con 0 diferencias. PM de los cinco: Daniela Alvarez. Las dos rutas del dashboard dan lo mismo.
  - PM-016: el «Resp» de «Costo de VOLT (insumo del BC)» es JC Rodas en Monday, que no está en el Directorio; en la app esa celda ya
    estaba vacía (y así la medían las métricas). Se asigna en la app si hace falta.
  - **Project ID duplicado:** dos iniciativas tienen «Project ID» = PM-016 (CEDIs LOURDES - SV, de Daniela, y Producto Mar-AER, de Luis).
    El dashboard usa una («la última encontrada»), pero `tableros_usuario` da «PM del proyecto» a los PM de TODAS las que lo tienen:
    hoy Luis también puede editar PM-016. Lo mismo pasaría al cortar PM-005, PM-006, PM-008 y PM-009 (también duplicados, con PM
    distintos). Decisión del usuario (2026-12-21): se dejan como están (solo sirven de histórico); no se corrige el dato ni
    la regla.
- **PM-011 ROAD🚛** (tablero `f17e55f0-4d36-4b9f-8685-8006ba429c35`, board Monday `18427419145`): cortado el 2026-12-21
  (~21:40 UTC) después de la corrida #951, con 0 diferencias. PM: Luis Aguilar. Las dos rutas del dashboard dan lo mismo.
- **PM-014 CFDI-FEL C807 MX 📳, PM-018 COEX SV-GT 💫, PM-019 PROGRAMA ICN ⭐ y PM-020 ODF por régimen - Fee CR**: cortados el
  2026-12-21 (~22:00 UTC) después de la corrida #952, con 0 diferencias. PM de los cuatro: Luis Aguilar. Las dos rutas del
  dashboard dan lo mismo.
- **PM-003 DUCAfast 2.0 GT** (tablero `6e4738fc-ff51-45f2-9819-51cd95170c35`, board Monday `18414514766`): cortado el 2026-12-21
  (~22:10 UTC) después de la corrida #953, con 0 diferencias. PM: Luis Aguilar. Las dos rutas del dashboard dan lo mismo.
- **PM-005 System Overhaul ⚠️, PM-006 Lift & Shift 🚧, PM-008 DUCAfast SV, PM-009 OCR Enhance 🔝, PM-012 DUCAfast Reg⚡ y PM-015
  Gacela 100% SV 💯**: cortados el 2026-12-21 (~22:20 UTC) después de la corrida #954, con 0 diferencias. PM de los seis: David
  Guzmán. Las dos rutas del dashboard dan lo mismo. Por el Project ID duplicado (ver arriba), Daniela también puede editar PM-005,
  PM-006, PM-008 y PM-009 (aceptado).
- **PM-013 TDP ADU 💡** (tablero `175da713-d27c-4c6d-a605-deddf727bf1f`, board Monday `18428984446`, 161 items): se había quedado en
  Monday; cortado el 2026-12-22 (~15:45 UTC) tras sincronizar solo ese board, con 0 diferencias y sin cambios pendientes. PM: Luis
  Aguilar. Las dos rutas del dashboard dan lo mismo. **Con él ya no queda ningún tablero sincronizado con Monday** (0 de 26).
- **Tablero PML «PM - V A L O R Lite 🩹»** (tablero `c0545797-d932-42bf-8907-b4aa290cc875`, board Monday `18413204916`, 31 filas):
  cortado el 2026-12-21 (~22:45 UTC) después de la corrida #955, con 0 diferencias en el tablero (la única del PML, el benefitType de
  «Facturación varios consignee», viene de Iniciativas, que ya es de la app). Decisión del usuario: **cada PM edita SUS filas** (el PM
  de la columna «PM»), viendo todo el PML. Cómo:
  - `tableros_usuario` devuelve además `pm_filas`: las filas de los tableros PML que ya no se sincronizan donde la persona está en la
    columna «PM» (migración `20261221120000_tableros_pm_filas_pml.sql`). Hoy: Daniela 16, Luis 13, David 2.
  - `evaluar` (dominio/permisos.ts): en un tablero `pml`, `editar_valor` sobre una de sus filas da «Editar valores» (todas las columnas)
    si su regla da menos. Sin fila no da nada: no crea filas ni cambia la estructura (eso, un Admin).
  - El respaldo a Monday (`cortadosDesdeTableros`) lee también el PML de la app (`reqItems`).

## Backup de PM y archivar tableros de la lista (2026-12-21)

**Backup de PM.** Decisiones del usuario: por PM (no por iniciativa), y el backup **ve y edita** todas las iniciativas del PM, como si
fuera él (lo cubre en vacaciones o ausencias). No cambia quién es el PM ni a quién se le miden.
- Tabla `pm_backups` (pm_persona_id → backup_persona_id, personas del directorio; un PM puede tener varios). Migración
  `20261221130000_pm_backups_y_tableros_ocultos.sql`.
- `tableros_usuario` devuelve además `cubre_a` (los PM a quienes cubre) → `UsuarioTableros.cubreA`. En `evaluar` (dominio/permisos.ts),
  «solo lo mío» cuenta como suyo lo que tiene de responsable un PM que cubre, **solo en el tablero de Iniciativas**.
- Se elige en Gestión de Iniciativas (botón «🤝 Backup: …» arriba a la derecha; muestra también «Cubres a: …»). Un PM elige solo los
  suyos; un Admin, los de cualquier PM. Candidatos: personas ligadas a un usuario con el rol «PM». API `/api/iniciativas/backups`.

**Cambio 2026-12-23: el backup es por proyecto o por iniciativa, ya no general.** Pedido del usuario: cada proyecto y cada iniciativa
tiene su botón «🤝 Backup»; al PM elegido le aparece y lo ve marcado para reconocerlo como backup.
- Misma tabla `pm_backups` (sigue avisando en vivo), ahora con `tablero_id` (un proyecto) **o** `elemento_id` (una iniciativa) y
  **un** backup por cada uno (índices únicos parciales). Se borró `pm_persona_id` y los backups generales que había. Migración
  `20261223120000_backups_por_tablero_o_iniciativa.sql`.
- `tableros_usuario` devuelve `backup_tableros` y `backup_elementos` (ya no `cubre_a`) → `UsuarioTableros.backupTableros` /
  `backupElementos`. En un proyecto del que es backup tiene lo mismo que el PM (al menos «Editar valores», `porSerBackup`); en Iniciativas,
  «solo lo mío» cuenta como suya la iniciativa de la que es backup.
- Quién lo elige: el PM de eso (proyecto: `pmDe`; iniciativa: su responsable) o un Admin (`dominio/backups-pm.ts`). El backup no puede
  ser el PM mismo ni elegir otro backup. API `/api/backups` (GET el mapa; PUT `{ tableroId | elementoId, backup }`).
- Dónde: tarjetas de proyecto en /tableros, encabezado del tablero y columna «Backup» de la lista de Iniciativas
  (`ui/BackupPm.tsx`). A quien es backup, la tarjeta / fila le sale en azul (`var(--info)`) con «🤝 Eres backup de …».
- La **Status Card** del proyecto también la edita el backup (Alcance, responsable y motivo de cada atraso): `puedeEditarStatusCard`
  usa la misma regla del tablero. No da lo demás que va fuera de Tableros por ser el PM (/proyectos, avisos, métricas).

**Archivar de la lista.** Decisiones del usuario: solo un Admin; el tablero **sigue contando** en el dashboard y las métricas.
- `tableros.oculto_at` (no es `archivado_at`, que lo saca de todo). Operación `tablero.ocultar { oculto }`, solo Admin, con historial.
- /tableros: los archivados no salen; el botón «🗄 Archivados (N)» muestra solo esos. Un Admin archiva o desarchiva desde la tarjeta
  o desde el menú «Administrar» del tablero. El «Archivar tablero» de antes se llama ahora **«Eliminar tablero»** (lo saca también del
  dashboard y de las métricas; no borra datos).

## Descargar en Excel (2026-12-28)

Botón **«⬇ Excel»** arriba, en todo tablero (también Iniciativas y PML, en su vista Tabla). Al hacer click pregunta qué descargar:
- **Todo el tablero**: hoja «Elementos» (Grupo · Elemento · columnas de elemento) y hoja «Subelementos» (Grupo · Elemento · Subelemento · columnas de subelemento).
- **Solo un entregable** (elementos con Tipo «Entregable»; si el tablero no tiene, cualquier elemento): una hoja con sus datos (Campo · Valor) y la tabla de sus subelementos.

Decisiones propuestas por Claude (el usuario pidió solo el botón y las dos opciones): los valores son los de la pantalla (`valorDeCelda`: fórmulas, espejos y «Calculada por la app» ya calculadas); fechas y números salen
como fecha y número de Excel y el CPM en dos columnas (desde / hasta); van todas las columnas, también las ocultas, menos Alertas; solo lo que el usuario ve («Solo lo mío»
ya viene recortado). Se arma en el navegador, sin pasar por el servidor. El .xlsx lo genera `src/lib/xlsx.ts` (sin dependencias: se descartó `exceljs` porque trae
`unzipper` y `uuid` con avisos de seguridad). Reglas: `dominio/exportar-excel.ts`; popup: `ui/tablero/ExportarExcelModal.tsx`.

## Arrastrar para reordenar items y subitems (2026-12-28)

Pedido del usuario: las flechas ↑↓ eran tediosas; se cambian por **arrastrar** y las flechas se quitan de la pantalla. Diseño (propuesto por Claude como «experto en UX»):
- Se agarra por el **asa «⠿»** a la izquierda de la fila (solo el asa arrastra: la fila se sigue editando normal; en el teléfono la página se desplaza salvo con el dedo en el asa).
- Mientras se arrastra: la fila se atenúa, una **línea** de color marca dónde caerá y una etiqueta con el nombre sigue al puntero; cerca del borde la página se desplaza sola; **Esc** cancela; un click sin mover (menos de 4 px) no hace nada.
- Al soltar, el nuevo orden se ve al instante (optimista) y se guarda en segundo plano. Teclado: con el asa enfocada, **↑ / ↓** mueven un lugar.
- Solo dentro de su lista (los items de su grupo, los subelementos de su item); pasar a otro grupo sigue siendo «Mover a». No con el buscador ni con «Solo lo mío» (la lista en pantalla no es la completa).
- Eventos de puntero (mouse, dedo, lápiz), no el drag & drop de HTML, que no funciona con el dedo (APK). Op nueva `elemento.colocar { elementoId, posicion }`; `elemento.reordenar` (±1) se queda para compatibilidad.
- Código: `dominio/reordenar.ts` (dónde cae, línea, desplazamiento), `ui/tablero/arrastrar.tsx` (el gesto), `TableroVista.tsx`.

## Tipo de beneficio por Clase (2026-12-29)

Regla del usuario: **Clase A = HardSaving; Clase B y C = SoftSaving.**

- **Métricas:** un proyecto NACIDO EN LA APP (tablero sin `monday_board_id`, marcado `deApp` en `projBoards`) toma su `benefitType` de su Clase (tabla `clasificacion`), no de la Iniciativa: `projEnrichBoards(…, clases)` con `beneficioDeClase` ([src/lib/claseProyecto.ts](../../src/lib/claseProyecto.ts)). Sin Clase, queda vacío. Los proyectos que vienen de Monday (PM-001…023) siguen con el Benefit Type de su Iniciativa. Lo usan el KPI de Beneficio HardSaving, la Status Card y «Datos faltantes».
- **Columna en los tableros:** las plantillas A, B y C llevan en los elementos la columna «Benefit Type», una **fórmula de texto fijo** (`"HardSaving"` en A, `"SoftSaving"` en B y C): se llena sola en cada elemento y no se edita. Llega a los tableros existentes con «Actualizar tableros». Es informativa: si a un proyecto se le cambia la Clase en Clasificación, las métricas siguen a la Clase nueva, pero la fórmula de su tablero sigue diciendo lo de la plantilla con la que nació.
