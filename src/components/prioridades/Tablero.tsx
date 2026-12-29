"use client";

// Piezas visuales del Tablero de Prioridades GG (/prioridades): réplica del HTML que la PMO usa en la reunión de los lunes
// (Tablero_Prioridades_GG_2027), con sus estilos en tablero.module.css. Aquí no se calcula nada: la página arma los datos
// (salud, hitos, CPM, lo ligado) y estas piezas solo los pintan, para que el mismo diseño sirva después para el PDF.

import type { ReactNode } from "react";
import Link from "next/link";
import { EnlaceStatusCard } from "@/components/StatusCardDesdeUrl";
import { healthStatusFromIndex, type HealthStatus } from "@/lib/health";
import type { ElementoPortafolio, TipoPortafolio } from "@/lib/portafolio";
import type { EstadoHito, HitoPrioridad, MetaPeriodo } from "@/lib/prioridades";
import type { IniciativaSinProyecto } from "@/features/tableros/dominio/prioridades";
import {
  codigoRiesgo, criticidad, mitigacionVencida, nivelCriticidad, TOPE_RIESGOS_PRIORIDAD, type NivelCriticidad, type RiesgoPrioridad,
} from "@/features/tableros/dominio/riesgos";
import s from "./tablero.module.css";

// ── Semáforo ────────────────────────────────────────────────────────────

type Semaforo = "verde" | "amarillo" | "rojo" | "nd";
const TXT: Record<Semaforo, string> = { verde: "En curso", amarillo: "En riesgo", rojo: "Atrasado", nd: "Sin dato" };
const CLASE_SEM: Record<Semaforo, string> = { verde: s.sVerde, amarillo: s.sAmarillo, rojo: s.sRojo, nd: s.sNd };
/** La salud usa los umbrales de toda la app (95 / 90, lib/health.ts), no los 95 / 85 del HTML de ejemplo. */
const DE_SALUD: Record<HealthStatus, Semaforo> = { "on-track": "verde", "in-risk": "amarillo", "off-track": "rojo" };
const EST_HITO: Record<EstadoHito, Semaforo> = { Completado: "verde", "En curso": "verde", Pendiente: "nd", Atrasado: "rojo" };
const semaforoDe = (indice: number | null): Semaforo => { const h = healthStatusFromIndex(indice); return h ? DE_SALUD[h] : "nd"; };

function Icono({ k }: { k: Semaforo }) {
  const trazo = { fill: "none", stroke: "currentColor", strokeWidth: 1.6 } as const;
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      {k === "verde" && <path d="M2 6.5l2.5 2.5L10 3.5" {...trazo} strokeWidth={2} />}
      {k === "amarillo" && <><path d="M6 1.5L11 10.5H1z" {...trazo} /><path d="M6 5v2.5M6 9v.1" {...trazo} /></>}
      {k === "rojo" && <><circle cx="6" cy="6" r="4.6" {...trazo} /><path d="M4 4l4 4M8 4l-4 4" {...trazo} /></>}
      {k === "nd" && <circle cx="6" cy="6" r="4.6" {...trazo} strokeDasharray="2 2" />}
    </svg>
  );
}

const Pill = ({ k, txt }: { k: Semaforo; txt?: string }) => (
  <span className={`${s.pill} ${CLASE_SEM[k]}`}><Icono k={k} />{txt ?? TXT[k]}</span>
);

// ── Fechas y números ────────────────────────────────────────────────────

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dos = (n: number) => String(n).padStart(2, "0");
const ddmm = (d: Date | null) => (d ? `${dos(d.getDate())}/${dos(d.getMonth() + 1)}` : "—");
const fechaCorte = (d: Date) => `${dos(d.getDate())}-${MESES[d.getMonth()]}-${d.getFullYear()}`;
const porcentaje = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Trimestre de la meta: el actual si el tablero es de este año; Q1 si es de un año que aún no empieza; Q4 si ya pasó. */
export function trimestreDeMeta(anio: number, hoy: Date): number {
  const anioHoy = hoy.getFullYear();
  return anio > anioHoy ? 1 : anio < anioHoy ? 4 : Math.floor(hoy.getMonth() / 3) + 1;
}

// ── Marco: banda, pestañas y pie ────────────────────────────────────────

export function Marco({ anio, titulo, pestanas, elegida, onElegir, anios, onAnio, corte, children }: {
  anio: number; titulo: string;
  pestanas: { id: string; corto: string; nombre: string }[]; elegida: string | null; onElegir: (id: string) => void;
  anios: number[]; onAnio: (anio: number) => void; corte: Date; children: ReactNode;
}) {
  return (
    <div className={s.tablero}>
      <header className={s.banda}>
        <div className={s.lima} /><div className={s.panel} />
        {/* eslint-disable-next-line @next/next/no-img-element -- logo fijo del tablero, igual que en el HTML */}
        <img className={s.logo} src="/pmo-logo-blanco.png" alt="PMO by C807" />
        <div className={s.kicker}>PMO C807 · PRIORIDADES GG {anio} · REUNIÓN DE LOS LUNES</div>
        <h1>{titulo}</h1>
      </header>

      <nav className={s.tabs} role="tablist" aria-label="Prioridades">
        {pestanas.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={elegida === p.id} title={p.nombre} onClick={() => onElegir(p.id)}>
            {p.corto || p.nombre}
          </button>
        ))}
        {anios.length > 1 && (
          <select className={`${s.anio} ${s.noPrint}`} value={anio} onChange={(e) => onAnio(Number(e.target.value))} aria-label="Año">
            {anios.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        )}
      </nav>

      {children}

      <footer className={s.piePagina}>
        <span>El negocio lidera; la PMO habilita. Tablero preparado por la PMO con el sponsor.</span>
        <span>Fecha de corte: {fechaCorte(corte)}</span>
      </footer>
    </div>
  );
}

export const SinPrioridades = ({ anio }: { anio: number }) => (
  <section className={s.card}>
    <p className={s.vacio}>
      No hay prioridades para {anio}: en el tablero Estrategia, pon el Año a los objetivos que la Gerencia General va a seguir.
    </p>
  </section>
);

// ── Vista de una prioridad ──────────────────────────────────────────────

export function VistaTablero({ sponsor, pms, pmDeLoLigado, salud, resumen, metas, anio, trimestre, hitos, riesgos, hoyIso, cpm, detalle }: {
  sponsor: string[]; pms: string[]; pmDeLoLigado: boolean; salud: number | null; resumen: string | null;
  metas: { anual: MetaPeriodo; trimestre: MetaPeriodo; semana: MetaPeriodo };
  anio: number; trimestre: number;
  hitos: HitoPrioridad[];
  /** Los riesgos abiertos de los proyectos ligados (null mientras cargan); `hoyIso` (AAAA-MM-DD) para marcar los vencidos. */
  riesgos: RiesgoPrioridad[] | null; hoyIso: string;
  cpm: ReactNode; detalle?: ReactNode;
}) {
  return (
    <div>
      <section className={`${s.grid} ${s.g4}`}>
        <div className={s.card} title={sponsor.length ? undefined : "Sin Sponsor en el tablero Estrategia"}>
          <div className={s.lbl}>Sponsor</div><div className={s.val}>{sponsor.join(", ") || "—"}</div>
        </div>
        <div className={s.card} title={pmDeLoLigado ? "Sin PM en el tablero Estrategia: se muestran los PM de lo ligado" : undefined}>
          <div className={s.lbl}>PM</div><div className={s.val}>{pms.join(", ") || "—"}</div>
        </div>
        <div className={s.card} title="EVM por Clase de lo ligado, como el EVM · PMO del Control Tower: En curso ≥ 95 %, En riesgo 90–94 %, Atrasado < 90 %">
          <div className={s.lbl}>Salud (EVM)</div>
          <div className={s.evm}><span className={s.pct}>{porcentaje(salud)}</span><Pill k={semaforoDe(salud)} /></div>
        </div>
        <div className={s.card} title="Actividades (items y subitems) cerradas en los últimos 7 días y «Avance real» (el del Status Card) promedio de los proyectos ligados">
          <div className={s.lbl}>Resumen de la semana</div>
          <div className={`${s.val} ${s.valTexto}`}>{resumen ?? <span className={s.vacio}>Sin resumen esta semana.</span>}</div>
        </div>
      </section>

      <section className={`${s.card} ${s.mt}`}>
        <h2>Metas: año, trimestre y semana</h2>
        <div className={`${s.grid} ${s.g3}`}>
          <MetaCard nivel={`Meta anual ${anio}`} m={metas.anual} periodo={`en ${anio}`} />
          <MetaCard nivel={`Meta Q${trimestre}`} m={metas.trimestre} periodo={`en Q${trimestre}`} />
          <MetaCard nivel="Meta de la semana" m={metas.semana} periodo="esta semana" />
        </div>
      </section>

      <section className={`${s.grid} ${s.g2} ${s.mt}`}>
        <div className={s.card}><h2>Hitos de las próximas 4 semanas</h2><TablaHitos hitos={hitos} /></div>
        <div className={s.card}><h2>Riesgos principales y mitigación</h2><TablaRiesgos riesgos={riesgos} hoy={hoyIso} /></div>
      </section>

      <section className={`${s.grid} ${s.g2} ${s.mt}`}>
        <Acuerdos />
        <div className={s.card}>
          <h2>Línea de tiempo (CPM)</h2>
          <div className={s.lbl} style={{ margin: "-6px 0 8px" }}>Fases VALOR y entregables</div>
          {cpm}
        </div>
      </section>

      {detalle}
    </div>
  );
}

/** Tarjeta de meta: lo planeado a la fecha vs lo cerrado, con items y subitems (lib/prioridades.ts, metaPeriodo). `periodo`
 *  completa «Arranca …» cuando a la fecha todavía no tocaba cerrar nada. */
function MetaCard({ nivel, m, periodo }: { nivel: string; m: MetaPeriodo; periodo: string }) {
  const pct = m.pct === null ? null : Math.round(m.pct * 100);
  const indicador = !m.planeados ? "Sin actividades planeadas"
    : m.meta ? "Actividades cerradas vs plan a la fecha"
    : `Arranca ${periodo} · ${cuantos(m.planeados, "actividad planeada", "actividades planeadas")}`;
  return (
    <div
      className={s.meta}
      title={`${m.real} de ${m.meta} actividades (items y subitems) que debían estar cerradas a hoy lo están (Limit Date original) · ${cuantos(m.planeados, "planeada", "planeadas")} en total`}
    >
      <div className={s.lbl}>{nivel}</div>
      <div className={s.val} style={{ fontSize: 14 }}>{indicador}</div>
      <div className={s.nums}><span className={s.pct}>{pct === null ? "—" : `${pct}%`}</span><span>Real {m.real} · Meta {m.meta}</span></div>
      <div className={s.bar} role="img" aria-label={pct === null ? "Avance sin dato" : `Avance ${pct} por ciento`}>
        <span style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
      </div>
    </div>
  );
}

function TablaHitos({ hitos }: { hitos: HitoPrioridad[] }) {
  if (!hitos.length) return <p className={s.vacio}>Sin hitos en las próximas 4 semanas.</p>;
  return (
    <table>
      <thead><tr><th>Hito</th><th>Fecha</th><th>Responsable</th><th>Estado</th></tr></thead>
      <tbody>
        {hitos.map((h) => {
          const cerrado = h.estado === "Completado";
          const fecha = cerrado ? h.fin : h.nuevaFecha ?? h.fecha;
          const titulo = cerrado ? "Fecha de cierre" : h.nuevaFecha ? `Limit Date ${ddmm(h.fecha)}, movida al ${ddmm(h.nuevaFecha)}` : "Limit Date";
          return (
            <tr key={`${h.codigo}:${h.id}`}>
              <td>
                {h.nombre}
                <div className={s.nota}>{h.codigo} · {h.entregable ?? h.fase}</div>
              </td>
              <td title={titulo} style={{ whiteSpace: "nowrap" }}>{ddmm(fecha)}</td>
              <td>{h.responsable || "—"}</td>
              <td><Pill k={EST_HITO[h.estado]} txt={h.estado} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const SEM_NIVEL: Record<NivelCriticidad, Semaforo> = { Alta: "rojo", Media: "amarillo", Baja: "verde" };
const ddmmIso = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");

/** Los riesgos abiertos de los proyectos ligados (pestaña «Riesgos» de cada tablero), los más críticos primero. */
function TablaRiesgos({ riesgos, hoy }: { riesgos: RiesgoPrioridad[] | null; hoy: string }) {
  if (!riesgos) return <p className={s.vacio}>Cargando riesgos…</p>;
  if (!riesgos.length) return <p className={s.vacio}>Sin riesgos abiertos en los proyectos ligados.</p>;
  const vistos = riesgos.slice(0, TOPE_RIESGOS_PRIORIDAD);
  const resto = riesgos.length - vistos.length;
  return (
    <>
      <table>
        <thead><tr><th>Riesgo</th><th>Criticidad</th><th>Mitigación</th><th>Responsable</th></tr></thead>
        <tbody>
          {vistos.map((r) => {
            const valor = criticidad(r);
            const nivel = nivelCriticidad(valor);
            const vencida = mitigacionVencida(r, hoy);
            return (
              <tr key={r.id}>
                <td>
                  {r.nombre}
                  <div className={s.nota}>{r.proyecto} · {codigoRiesgo(r.numero)} · {r.estado}</div>
                </td>
                <td><Pill k={SEM_NIVEL[nivel]} txt={`${valor} · ${nivel}`} /></td>
                <td>
                  {r.plan
                    ? <div style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }} title={r.plan}>{r.plan}</div>
                    : <span className={s.vacio}>Sin plan</span>}
                  <div className={s.nota} style={vencida ? { color: "var(--critico)", fontWeight: 700 } : undefined}
                    title={vencida ? "Vencida: pasó la fecha planificada y no hay fecha real" : "Fecha planificada de mitigación"}>
                    {[r.estrategia, r.fechaPlan ? `plan ${ddmmIso(r.fechaPlan)}${vencida ? " ⚠ vencida" : ""}` : null].filter(Boolean).join(" · ") || "—"}
                  </div>
                </td>
                <td>{r.responsable || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {resto > 0 && <p className={s.nota}>y {cuantos(resto, "riesgo abierto más", "riesgos abiertos más")} en los tableros de los proyectos.</p>}
    </>
  );
}

/** Acuerdos con el diseño del HTML. El formulario queda deshabilitado hasta el paso 3 (guardarlos en la app). */
function Acuerdos() {
  return (
    <div className={s.card}>
      <h2>Acuerdos</h2>
      <p className={s.vacio}>Sin acuerdos registrados esta semana.</p>
      <fieldset className={s.nuevo} disabled>
        <label className={s.full}>Acuerdo<textarea placeholder="Ej. Revisar tarifas MX con Pricing" /></label>
        <label>Responsable<select defaultValue=""><option value="" disabled>Selecciona…</option></select></label>
        <label>Fecha<input type="date" /></label>
        <div className={`${s.acciones} ${s.full}`}><button className={s.btn} type="button">+ Agregar acuerdo</button></div>
        <div className={`${s.acciones} ${s.full}`}>
          <button className={`${s.btn} ${s.sec}`} type="button">Descargar tablero actualizado</button>
          <span className={s.nota}>Se activan en los siguientes pasos: guardar acuerdos en la app y descargar el tablero.</span>
        </div>
      </fieldset>
    </div>
  );
}

// ── CPM: selector de proyecto ───────────────────────────────────────────

export function ChipsProyectos({ proyectos, elegido, onElegir }: {
  proyectos: { id: string; codigo: string; nombre: string }[]; elegido: string; onElegir: (id: string) => void;
}) {
  return (
    <div className={`${s.chips} ${s.noPrint}`}>
      {proyectos.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === elegido} title={x.nombre} onClick={() => onElegir(x.id)}>{x.codigo}</button>
      ))}
    </div>
  );
}

export const SinCronograma = () => <p className={s.vacio}>Sin cronograma cargado.</p>;

// ── Detalle de lo ligado (no está en el HTML; plegado salvo que no haya nada) ──

export function Detalle({ proyectos, pml, iniciativasSinProyecto, elementos, faltantes, enOnHold }: {
  proyectos: string[]; pml: string[]; iniciativasSinProyecto: IniciativaSinProyecto[];
  elementos: ElementoPortafolio[]; faltantes: { tipo: TipoPortafolio; id: string }[]; enOnHold: Set<string>;
}) {
  const nada = !proyectos.length && !pml.length && !iniciativasSinProyecto.length;
  return (
    <details className={`${s.card} ${s.detalle} ${s.mt} ${s.noPrint}`} open={nada}>
      <summary>
        Detalle de lo ligado
        <span className={s.resumenLigado}>
          · {cuantos(proyectos.length, "proyecto", "proyectos")} · {pml.length} PML · {cuantos(iniciativasSinProyecto.length, "iniciativa sin proyecto", "iniciativas sin proyecto")}
        </span>
      </summary>
      <p>
        {nada && "Esta prioridad todavía no tiene nada ligado, por eso no hay salud, hitos ni CPM. "}
        Lo ligado sale de las iniciativas y PML cuya «Estrategia» es esta prioridad, más lo que se elija a mano en sus
        columnas «Iniciativas ligadas» y «PML ligados» del tablero <Link href="/estrategia">Estrategia</Link>. Cada
        iniciativa trae su proyecto (PM-XXX) por su Project ID. Un proyecto que no nació de una iniciativa se liga desde su
        tablero, con el ✎ de «Prioridad GG».
      </p>
      {(elementos.length > 0 || faltantes.length > 0) && (
        <table>
          <thead><tr><th>Proyecto / PML</th><th>PM</th><th>Clase</th><th>Fase</th><th>Salud</th></tr></thead>
          <tbody>
            {elementos.map((e) => (
              <tr key={`${e.tipo}:${e.id}`}>
                <td>
                  {e.tipo === "proyecto" ? <EnlaceStatusCard boardId={e.id}>{e.codigo}</EnlaceStatusCard> : <strong>PML</strong>} {e.nombre}
                </td>
                <td>{e.pm || "—"}</td>
                <td>{e.clase}</td>
                <td>{e.fase}</td>
                <td><Pill k={semaforoDe(e.healthIndex)} txt={porcentaje(e.healthIndex)} /></td>
              </tr>
            ))}
            {faltantes.map((f) => (
              <tr key={`falta:${f.tipo}:${f.id}`}>
                <td><strong>{f.tipo === "proyecto" ? f.id : "PML"}</strong></td>
                <td colSpan={4} className={s.nota}>
                  {enOnHold.has(f.tipo === "proyecto" ? f.id.toUpperCase() : f.id)
                    ? "En On Hold: no cuenta en la salud ni en los hitos"
                    : f.tipo === "pml" ? "PML cerrado o fuera del portafolio (no cuenta)" : "Sin datos en la app (no cuenta)"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {iniciativasSinProyecto.length > 0 && (
        <>
          <h3>Iniciativas sin proyecto (todavía en Valuación o Aprobación)</h3>
          <table>
            <thead><tr><th>ID</th><th>Iniciativa</th><th>Etapa</th></tr></thead>
            <tbody>
              {iniciativasSinProyecto.map((i) => (
                <tr key={i.id}><td>{i.iniId || "—"}</td><td>{i.nombre}</td><td>{[i.grupo, i.status].filter(Boolean).join(" · ") || "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </details>
  );
}
