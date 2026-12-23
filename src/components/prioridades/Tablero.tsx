"use client";

// Piezas visuales del Tablero de Prioridades GG (/prioridades): réplica del HTML que la PMO usa en la reunión de los lunes
// (Tablero_Prioridades_GG_2027), con sus estilos en tablero.module.css. Aquí no se calcula nada: la página arma los datos
// (salud, hitos, CPM, lo ligado) y estas piezas solo los pintan, para que el mismo diseño sirva después para el PDF.

import type { ReactNode } from "react";
import Link from "next/link";
import { EnlaceStatusCard } from "@/components/StatusCardDesdeUrl";
import { healthStatusFromIndex, type HealthStatus } from "@/lib/health";
import type { ElementoPortafolio, TipoPortafolio } from "@/lib/portafolio";
import type { EstadoHito, HitoPrioridad } from "@/lib/prioridades";
import type { IniciativaSinProyecto } from "@/features/tableros/dominio/prioridades";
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

export function VistaTablero({ sponsor, pms, pmDeLoLigado, salud, anio, trimestre, hitos, cpm, detalle }: {
  sponsor: string[]; pms: string[]; pmDeLoLigado: boolean; salud: number | null; anio: number; trimestre: number;
  hitos: HitoPrioridad[]; cpm: ReactNode; detalle?: ReactNode;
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
        <div className={s.card}>
          <div className={s.lbl}>Resumen de la semana</div>
          <div className={`${s.val} ${s.valTexto}`}><span className={s.vacio}>Sin resumen esta semana.</span></div>
        </div>
      </section>

      <section className={`${s.card} ${s.mt}`}>
        <h2>Metas: año, trimestre y semana</h2>
        <div className={`${s.grid} ${s.g3}`}>
          {[`Meta anual ${anio}`, `Meta Q${trimestre}`, "Meta de la semana"].map((nivel) => <MetaCard key={nivel} nivel={nivel} />)}
        </div>
      </section>

      <section className={`${s.grid} ${s.g2} ${s.mt}`}>
        <div className={s.card}><h2>Hitos de las próximas 4 semanas</h2><TablaHitos hitos={hitos} /></div>
        <div className={s.card}><h2>Riesgos principales y mitigación</h2><p className={s.vacio}>Sin riesgos registrados.</p></div>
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

/** Tarjeta de meta. Todavía sin dato (las metas se guardan en el paso 4): se ve vacía, como la plantilla del HTML. */
function MetaCard({ nivel }: { nivel: string }) {
  return (
    <div className={s.meta}>
      <div className={s.lbl}>{nivel}</div>
      <div className={s.val} style={{ fontSize: 14 }}>Por definir</div>
      <div className={s.nums}><span className={s.pct}>—</span><span>Real — · Meta —</span></div>
      <div className={s.bar} role="img" aria-label="Avance sin dato"><span style={{ width: "0%" }} /></div>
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
            <tr key={`${h.tipo}:${h.codigo}:${h.id}`}>
              <td>
                {h.nombre}
                <div className={s.nota}>{h.tipo === "proyecto" ? `${h.codigo} · ${h.fase}` : `PML · ${h.elemento}`}</div>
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
        iniciativa trae su proyecto (PM-XXX) por su Project ID.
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
