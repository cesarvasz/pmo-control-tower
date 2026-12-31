"use client";

// Piezas visuales del Tablero de Prioridades GG (/prioridades): réplica del HTML que la PMO usa en la reunión de los lunes
// (Tablero_Prioridades_GG_2027), con sus estilos en tablero.module.css. Aquí no se calcula nada: la página arma los datos
// (salud, hitos, CPM, lo ligado) y estas piezas solo los pintan; las usan /prioridades y la vista pública /prioridad/<nombre>.
// Los acuerdos se registran y cierran desde aquí, pero quien los guarda es la página (onAgregar / onCerrar).

import { useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/Modal";
import { healthStatusFromIndex, type HealthStatus } from "@/lib/health";
import {
  avanceDeMeta, pctDeMeta, type AvanceVsPlan, type EstadoHito, type HitoPrioridad, type MetaKpi, type MetasKpi, type ResumenSemana,
} from "@/lib/prioridades";
import { spiTone, TONE, type Tone } from "@/lib/reportTheme";
import {
  codigoRiesgo, criticidad, mitigacionVencida, nivelCriticidad, type EstadoRiesgo, type NivelCriticidad,
  type RiesgoPrioridad,
} from "@/features/tableros/dominio/riesgos";
import {
  acuerdoCerrado, CIERRES_ACUERDO, contarAcuerdos, estadoAcuerdo, GERENCIA_GENERAL, LIMITE_ACUERDO, RESPONSABLE_GG,
  type Acuerdo, type CierreAcuerdo, type DatosAcuerdo, type EstadoAcuerdo, type ResponsableAcuerdo,
} from "@/features/tableros/dominio/acuerdos";
import s from "./tablero.module.css";

// ── Semáforo ────────────────────────────────────────────────────────────

type Semaforo = "verde" | "amarillo" | "rojo" | "nd";
const TXT: Record<Semaforo, string> = { verde: "En curso", amarillo: "En riesgo", rojo: "Atrasado", nd: "Sin dato" };
const CLASE_SEM: Record<Semaforo, string> = { verde: s.sVerde, amarillo: s.sAmarillo, rojo: s.sRojo, nd: s.sNd };
/** La salud usa los umbrales de toda la app (95 / 90, lib/health.ts), no los 95 / 85 del HTML de ejemplo. */
const DE_SALUD: Record<HealthStatus, Semaforo> = { "on-track": "verde", "in-risk": "amarillo", "off-track": "rojo" };
const EST_HITO: Record<EstadoHito, Semaforo> = { Completado: "verde", "En curso": "verde", Pendiente: "nd", Atrasado: "rojo" };
const semaforoDe = (indice: number | null): Semaforo => { const h = healthStatusFromIndex(indice); return h ? DE_SALUD[h] : "nd"; };
/** El color del Avance real / Plan: el SPI (real ÷ plan) con los umbrales del Status Card (spiTone: < 0.8 rojo, < 0.9 amarillo).
 *  Desde el 2026-12-30 el SPI ya no se escribe en la tarjeta (pedido del usuario): solo los dos %. */
const DE_SPI = { good: "verde", warn: "amarillo", crit: "rojo", neutral: "nd" } as const satisfies Record<string, Semaforo>;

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

// Colores FUERTES del Status Card para el EVM y el Avance vs Plan (2026-12-29, y desde el 2026-12-30 sólidos, pedido del
// usuario): la tarjeta entera del color del semáforo (lib/reportTheme.ts: verde / ámbar / rojo) con el texto en blanco, como las
// tarjetas sólidas del Status Card. Sin dato, el gris del tablero. Es la paleta del reporte, igual en tema claro y oscuro.
const TONO_DE: Record<Semaforo, Tone> = { verde: "good", amarillo: "warn", rojo: "crit", nd: "neutral" };
const SIN_DATO = "#8A948E";
const estiloSolido = (k: Semaforo) => {
  const color = k === "nd" ? SIN_DATO : TONE[TONO_DE[k]].fg;
  return { background: color, borderColor: color };
};

// ── Fechas y números ────────────────────────────────────────────────────

const dos = (n: number) => String(n).padStart(2, "0");
const ddmm = (d: Date | null) => (d ? `${dos(d.getDate())}/${dos(d.getMonth() + 1)}` : "—");
const porcentaje = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

/** Trimestre de la meta: el actual si el tablero es de este año; Q1 si es de un año que aún no empieza; Q4 si ya pasó. */
export function trimestreDeMeta(anio: number, hoy: Date): number {
  const anioHoy = hoy.getFullYear();
  return anio > anioHoy ? 1 : anio < anioHoy ? 4 : Math.floor(hoy.getMonth() / 3) + 1;
}

// ── Marco: banda, pestañas y pie ────────────────────────────────────────

export function Marco({ anio, titulo, pestanas, elegida, onElegir, anios, onAnio, children }: {
  anio: number; titulo: string;
  pestanas: { id: string; corto: string; nombre: string }[]; elegida: string | null; onElegir: (id: string) => void;
  anios: number[]; onAnio: (anio: number) => void; children: ReactNode;
}) {
  return (
    <div className={s.tablero}>
      <header className={s.banda}>
        <div className={s.lima} /><div className={s.panel} />
        {/* eslint-disable-next-line @next/next/no-img-element -- logo fijo del tablero, igual que en el HTML */}
        <img className={s.logo} src="/pmo-logo-blanco.png" alt="PMO by C807" />
        <div className={s.kicker}>PMO C807 · PRIORIDADES C807 {anio}</div>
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
      </footer>
    </div>
  );
}

export const SinPrioridades = ({ anio, soloSponsor }: { anio: number; soloSponsor: boolean }) => (
  <section className={s.card}>
    <p className={s.vacio}>
      {soloSponsor
        ? "Aquí ves las prioridades donde eres el Sponsor y que tienen algún proyecto Clase A, y todavía no tienes ninguna. Si te falta alguna, pídele a la PMO que te ponga de Sponsor en el tablero Estrategia."
        : `No hay prioridades para ${anio} con proyectos Clase A: en el tablero Estrategia, pon el Año a los objetivos que la Gerencia General va a seguir y liga sus proyectos.`}
    </p>
  </section>
);

// ── Vista de una prioridad ──────────────────────────────────────────────

export function VistaTablero({
  sponsor, pms, pmDeLoLigado, salud, avance, resumen, metas, anio, trimestre, hitos, riesgos, hoyIso, acuerdos, cpm,
}: {
  sponsor: string[]; pms: string[]; pmDeLoLigado: boolean; salud: number | null;
  /** El «Avance vs Plan» del Status Card de los proyectos ligados (null = ninguno tiene actividades). */
  avance: AvanceVsPlan | null;
  /** El «Resumen de la semana»: solo números (lib/prioridades.ts: cerradosEnTiempoSemana y riesgosSemana). */
  resumen: ResumenSemana;
  /** Metas KPI de la prioridad (null = todavía no tiene; por ahora datos fijos, ver lib/prioridades.ts). */
  metas: MetasKpi | null;
  anio: number; trimestre: number;
  hitos: HitoPrioridad[];
  /** Los riesgos de los proyectos ligados, en todos sus estados (null mientras cargan); `hoyIso` (AAAA-MM-DD) para marcar los
   *  vencidos. La tabla muestra los abiertos; los filtros abren el resto en una ventana. */
  riesgos: RiesgoPrioridad[] | null; hoyIso: string;
  /** El bloque «Acuerdos» (<Acuerdos />, con lo que la página cargó). */
  acuerdos: ReactNode;
  cpm: ReactNode;
}) {
  return (
    <div>
      <section className={`${s.grid} ${s.g5}`}>
        <div className={s.card} title={sponsor.length ? undefined : "Sin Sponsor en el tablero Estrategia"}>
          <div className={s.lbl}>Sponsor</div><div className={s.val}>{sponsor.join(", ") || "—"}</div>
        </div>
        <div className={s.card} title={pmDeLoLigado ? "Sin PM en el tablero Estrategia: se muestran los PM de lo ligado" : undefined}>
          <div className={s.lbl}>PM</div><div className={s.val}>{pms.join(", ") || "—"}</div>
        </div>
        <div className={`${s.card} ${s.solida}`} style={estiloSolido(semaforoDe(salud))} title={`EVM por Clase de lo ligado, como el EVM · PMO del Control Tower: verde ≥ 95 %, amarillo 90–94 %, rojo < 90 %. Hoy: ${TXT[semaforoDe(salud)]}`}>
          <div className={s.lbl}>Salud (EVM)</div>
          {/* Sin la etiqueta «En curso / En riesgo / Atrasado» (2026-12-30, pedido del usuario): el color de la tarjeta ya lo dice. */}
          <div className={s.evm}><span className={s.pct}>{porcentaje(salud)}</span></div>
        </div>
        <div className={`${s.card} ${s.solida}`} style={estiloSolido(avance ? DE_SPI[spiTone(avance.spi)] : "nd")} title="El Avance vs Plan del CPM: avance real y avance planificado a hoy (promedio de los proyectos ligados). El color sale de real ÷ plan: menos de 0.8 rojo, menos de 0.9 amarillo">
          <div className={s.lbl}>Avance real / Plan</div>
          {avance
            ? <div className={s.evm}><span className={s.pct} style={{ fontSize: 22 }}>{avance.real}% / {avance.plan}%</span></div>
            : <div className={s.val}>—</div>}
        </div>
        <ResumenSemanaCard m={resumen} />
      </section>

      <section className={`${s.card} ${s.mt}`}>
        <h2>Metas: año, trimestre y beneficio</h2>
        {/* Con una segunda meta anual (Air & Sea) van cuatro tarjetas. */}
        <div className={`${s.grid} ${metas?.anual2 ? s.g4 : s.g3}`}>
          <MetaCard nivel={`Meta anual ${anio}`} m={metas?.anual ?? null} />
          {metas?.anual2 && <MetaCard nivel={`Meta anual ${anio}`} m={metas.anual2} />}
          <MetaCard nivel={`Meta Q${trimestre}`} m={metas?.trimestres[trimestre] ?? null} />
          <MetaCard nivel="Beneficio $" m={metas?.beneficio ?? null} pendiente="Por definir" />
        </div>
      </section>

      <section className={`${s.grid} ${s.g2} ${s.mt}`}>
        <div className={s.card}><h2>Hitos de la próxima semana</h2><TablaHitos hitos={hitos} /></div>
        <div className={s.card}><h2>Riesgos</h2><TablaRiesgos riesgos={riesgos} hoy={hoyIso} /></div>
      </section>

      <section className={`${s.grid} ${s.g2} ${s.mt}`}>
        {acuerdos}
        <div className={s.card}>
          <h2>Línea de tiempo (CPM)</h2>
          <div className={s.lbl} style={{ margin: "-6px 0 8px" }}>Fases VALOR y entregables</div>
          {cpm}
        </div>
      </section>

    </div>
  );
}

/** Tarjeta de meta: un KPI de la prioridad, su % y su meta (la barra = actual ÷ meta, tope 100 %). Meta en %: el % es el valor
 *  actual. Meta en cantidad (100 DUCAs): el % es cuánto se lleva y abajo «N de 100 DUCAs». KPI sin meta todavía: el actual y
 *  «Meta por definir», barra vacía. Sin KPI: «KPI por definir» (o el texto de `pendiente`). */
function MetaCard({ nivel, m, pendiente = "KPI por definir" }: { nivel: string; m: MetaKpi | null; pendiente?: string }) {
  // Un monto (Beneficio $): grande, con el indicador en pequeño debajo (CM1); sin meta ni barra.
  if (m?.medida === "monto") {
    return (
      <div className={s.meta} title={`${nivel}: ${m.metaTexto}${m.indicador ? ` (${m.indicador})` : ""}`}>
        <div className={s.lbl}>{nivel}</div>
        <div className={s.nums} style={{ marginTop: 6 }}><span className={s.pct}>{m.metaTexto}</span></div>
        {m.indicador && <div className={s.nota} style={{ marginTop: 4 }}>{m.indicador}</div>}
      </div>
    );
  }
  const pct = m ? pctDeMeta(m) : null;
  const avance = m ? avanceDeMeta(m) : 0;
  const cuenta = m?.medida === "cantidad" && m.actual !== null && m.meta !== null
    ? `${m.actual.toLocaleString("es")} de ${m.meta.toLocaleString("es")}${m.unidad ? ` ${m.unidad}` : ""}` : null;
  // Un «numero» (NPS cliente) se muestra tal cual, sin %.
  const grande = !m ? "—" : m.medida === "numero" ? (m.actual === null ? "—" : m.actual.toLocaleString("es")) : porcentaje(pct);
  const lectura = m ? (cuenta ? `${grande}: ${cuenta}` : `actual ${grande} · meta ${m.metaTexto}`) : "";
  return (
    <div className={s.meta} title={m ? `${m.indicador}: ${lectura}` : undefined}>
      <div className={s.lbl}>{nivel}</div>
      <div className={s.val} style={{ fontSize: 14 }}>{m ? m.indicador : <span className={s.vacio}>{pendiente}</span>}</div>
      <div className={s.nums}>
        <span className={s.pct}>{grande}</span>
        {m && <span>Meta {m.metaTexto}</span>}
      </div>
      <div className={s.bar} role="img" aria-label={m ? `${lectura} (meta ${m.metaTexto})` : "Sin meta"}>
        <span style={{ width: `${Math.round(avance * 100)}%` }} />
      </div>
      {cuenta && <div className={s.nota} style={{ marginTop: 6 }}>{cuenta}</div>}
    </div>
  );
}

/** «Resumen de la semana» (2026-12-30, pedido del usuario): solo un número por renglón, de los últimos 7 días. Ese mismo día fue
 *  primero la «Meta de la semana» del bloque de Metas, cuyo lugar ocupa ahora Beneficio $. «…» mientras cargan los riesgos. */
function ResumenSemanaCard({ m }: { m: ResumenSemana }) {
  const r = m.riesgos;
  const filas = [
    { clave: "cerrados", n: m.cerradosEnTiempo, texto: m.cerradosEnTiempo === 1 ? "actividad o hito cerrado en tiempo" : "actividades e hitos cerrados en tiempo" },
    { clave: "vencidos", n: r?.vencidos ?? null, texto: r?.vencidos === 1 ? "riesgo vencido" : "riesgos vencidos", alerta: !!r?.vencidos },
    { clave: "riesgos", n: r?.cerradosEnTiempo ?? null, texto: r?.cerradosEnTiempo === 1 ? "riesgo cerrado en tiempo" : "riesgos cerrados en tiempo" },
  ];
  return (
    <div
      className={s.card}
      title={"Últimos 7 días. Actividades e hitos: items y subitems en Done con su fecha de cierre a más tardar en su Limit Date. "
        + "Riesgos vencidos: abiertos con la fecha planificada de mitigación ya pasada y sin fecha real (hoy). "
        + "Riesgos cerrados en tiempo: Mitigados o Cerrados con su fecha real en la semana, a más tardar en la planificada."}
    >
      <div className={s.lbl}>Resumen de la semana</div>
      <ul className={`${s.numeros} ${s.numerosResumen}`}>
        {filas.map((f) => (
          <li key={f.clave}>
            <span className={s.pct} style={f.alerta ? { color: "var(--critico)" } : undefined}>{f.n ?? "…"}</span>
            <span>{f.texto}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TablaHitos({ hitos }: { hitos: HitoPrioridad[] }) {
  if (!hitos.length) return <p className={s.vacio}>Sin hitos en la próxima semana.</p>;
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
/** El estado de un riesgo en la ventana de un filtro: pendiente ámbar, resuelto verde, materializado (el riesgo pasó) rojo. */
const SEM_ESTADO: Record<EstadoRiesgo, Semaforo> = {
  Identificado: "amarillo", "En mitigación": "amarillo", Mitigado: "verde", Cerrado: "verde", Materializado: "rojo",
};
const SIN_RESPONSABLE = "Sin responsable";
const CLAMP_2 = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } as const;

/** Filas de riesgos: las de la tabla del bloque (los abiertos más críticos) y las de la ventana de un filtro (`completo`: el
 *  plan entero, la fecha real y una columna con el estado). */
function TablaDeRiesgos({ riesgos, hoy, completo = false }: { riesgos: RiesgoPrioridad[]; hoy: string; completo?: boolean }) {
  return (
    <table>
      <thead><tr><th>Riesgo</th><th>Criticidad</th><th>Mitigación</th><th>Responsable</th>{completo && <th>Estado</th>}</tr></thead>
      <tbody>
        {riesgos.map((r) => {
          const valor = criticidad(r);
          const nivel = nivelCriticidad(valor);
          const vencida = mitigacionVencida(r, hoy);
          const detalle = [
            r.estrategia,
            r.fechaPlan ? `plan ${ddmmIso(r.fechaPlan)}${vencida ? " ⚠ vencida" : ""}` : null,
            completo && r.fechaReal ? `real ${ddmmIso(r.fechaReal)}` : null,
          ];
          return (
            <tr key={r.id}>
              <td>
                {r.nombre}
                <div className={s.nota}>{r.proyecto} · {codigoRiesgo(r.numero)}{completo ? "" : ` · ${r.estado}`}</div>
              </td>
              <td><Pill k={SEM_NIVEL[nivel]} txt={`${valor} · ${nivel}`} /></td>
              <td>
                {r.plan
                  ? <div style={completo ? { whiteSpace: "pre-wrap" } : CLAMP_2} title={completo ? undefined : r.plan}>{r.plan}</div>
                  : <span className={s.vacio}>Sin plan</span>}
                <div className={s.nota} style={vencida ? { color: "var(--critico)", fontWeight: 700 } : undefined}
                  title={vencida ? "Vencida: pasó la fecha planificada y no hay fecha real" : "Fechas de mitigación: planificada y real"}>
                  {detalle.filter(Boolean).join(" · ") || "—"}
                </div>
              </td>
              <td>{r.responsable || "—"}</td>
              {completo && <td><Pill k={SEM_ESTADO[r.estado]} txt={r.estado} /></td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

type FiltroRiesgos = { tipo: "resueltos" } | { tipo: "responsable"; nombre: string };

/** Un riesgo resuelto: Mitigado o Cerrado (2026-12-30, decisión del usuario para el filtro «Resueltos»). */
const riesgoResuelto = (e: EstadoRiesgo) => e === "Mitigado" || e === "Cerrado";

/** Los riesgos de los proyectos ligados (pestaña «Riesgos» de cada tablero). Solo los botones-filtro (desde el 2026-12-30,
 *  pedido del usuario: ya no va la tabla con los abiertos más críticos); cada uno abre una ventana. Desde el 2026-12-31 (pedido
 *  del usuario) ya no hay «Pendientes»: va uno por responsable con sus riesgos SIN resolver y «Resueltos» con los Mitigados y
 *  Cerrados (solo si hay alguno); un riesgo resuelto sale del botón de su responsable y pasa a «Resueltos». El número del botón =
 *  las filas de su ventana. */
function TablaRiesgos({ riesgos, hoy }: { riesgos: RiesgoPrioridad[] | null; hoy: string }) {
  const [filtro, setFiltro] = useState<FiltroRiesgos | null>(null);
  if (!riesgos) return <p className={s.vacio}>Cargando riesgos…</p>;
  const cerrados = riesgos.filter((r) => riesgoResuelto(r.estado));

  // Por responsable, sus riesgos sin resolver, en el orden en que llegan (abiertos primero, del más crítico al menos).
  const porPersona = new Map<string, RiesgoPrioridad[]>();
  for (const r of riesgos) {
    if (riesgoResuelto(r.estado)) continue;
    const quien = r.responsable?.trim() || SIN_RESPONSABLE;
    porPersona.set(quien, [...(porPersona.get(quien) ?? []), r]);
  }
  const personas = [...porPersona.keys()]
    .sort((a, b) => (a === SIN_RESPONSABLE ? 1 : b === SIN_RESPONSABLE ? -1 : a.localeCompare(b, "es")));

  const enVentana = !filtro ? []
    : filtro.tipo === "resueltos" ? cerrados
    : porPersona.get(filtro.nombre) ?? [];
  const titulo = !filtro ? ""
    : filtro.tipo === "resueltos" ? "Riesgos resueltos"
    : `Riesgos de ${filtro.nombre}`;
  const explica = filtro?.tipo === "resueltos" ? "Los ya resueltos: Mitigados o Cerrados."
    : "Sus riesgos sin resolver en los proyectos ligados, del más crítico al menos (los resueltos están en «Resueltos»).";
  const cerrar = () => setFiltro(null);

  return (
    <>
      {riesgos.length === 0 && <p className={s.vacio}>Sin riesgos en los proyectos ligados.</p>}
      {riesgos.length > 0 && (
        <div className={s.chips} role="group" aria-label="Filtrar riesgos">
          {personas.map((p) => (
            <button key={p} type="button" aria-haspopup="dialog" title={`Ver los riesgos de ${p}`} onClick={() => setFiltro({ tipo: "responsable", nombre: p })}>
              {p} · {porPersona.get(p)!.length}
            </button>
          ))}
          {cerrados.length > 0 && (
            <button type="button" aria-haspopup="dialog" title="Ver los riesgos ya resueltos (Mitigados o Cerrados)" onClick={() => setFiltro({ tipo: "resueltos" })}>
              Resueltos · {cerrados.length}
            </button>
          )}
        </div>
      )}
      {/* La ventana va a document.body: dentro del tablero (container-type) un position: fixed no cubriría la pantalla. */}
      {filtro && createPortal(
        <Modal open onClose={cerrar} width={980} label={titulo}>
          <div className={`${s.tablero} ${s.ventana}`}>
            <div className={s.ventanaCab}>
              <div>
                <h2>{titulo} · {enVentana.length}</h2>
                <div className={s.nota}>{explica}</div>
              </div>
              <button type="button" className={s.cerrar} onClick={cerrar} aria-label="Cerrar">✕</button>
            </div>
            <div className={s.ventanaCuerpo}>
              {enVentana.length
                ? <TablaDeRiesgos riesgos={enVentana} hoy={hoy} completo />
                : <p className={s.vacio}>Sin riesgos.</p>}
            </div>
          </div>
        </Modal>,
        document.body,
      )}
    </>
  );
}

// ── Acuerdos ────────────────────────────────────────────────────────────

const ICON_EST: Record<EstadoAcuerdo, string> = { "en curso": "→", "en riesgo": "⚠", vencido: "!", cumplido: "✓", desestimado: "⊘" };
const CLASE_EST: Record<EstadoAcuerdo, string> = {
  "en curso": s.estEncurso, "en riesgo": s.estEnriesgo, vencido: s.estVencido, cumplido: s.estCumplido, desestimado: s.estDesestimado,
};
const ETQ_CIERRE: Record<CierreAcuerdo, string> = { cumplido: "Cumplido", desestimado: "Desestimado" };
const mensajeError = (e: unknown) => (e instanceof Error ? e.message : "No se pudo guardar");

/** Un proyecto ligado a la prioridad, a cuyo tablero también puede ir un acuerdo. */
export interface ProyectoDeAcuerdo { codigo: string; nombre: string }

/** Lo que le pasa al item del tablero al cerrar el acuerdo (2026-12-30). */
const CIERRE_EN_TABLERO: Record<CierreAcuerdo, string> = { cumplido: "pasa a Done", desestimado: "se archiva" };

/** Acuerdos de la prioridad, con el diseño y las reglas del HTML: estado automático por fecha (en curso, en riesgo a 2 días o
 *  menos, vencido) y cierre a mano (Cumplido / Desestimado, sin vuelta atrás). Registra y cierra quien tiene edit_acuerdos_gg.
 *  Desde el 2026-12-30 cada acuerdo también va al tablero de uno de los proyectos ligados, como un item «Acuerdo» al final de
 *  Lanzamiento (lo hace el servidor; aquí solo se elige el proyecto y se muestra la nota de lo que pasó). */
export function Acuerdos({ acuerdos, error, responsables, proyectos, puedeEditar, hoyIso, onAgregar, onCerrar }: {
  /** null mientras cargan. */
  acuerdos: Acuerdo[] | null; error: string | null;
  responsables: ResponsableAcuerdo[];
  /** Los proyectos ligados a la prioridad (no los PML: no tienen tablero de proyecto). */
  proyectos: ProyectoDeAcuerdo[];
  puedeEditar: boolean; hoyIso: string;
  /** Guardan y devuelven la nota de lo que pasó en el tablero del proyecto (null = nada que decir). */
  onAgregar: (d: DatosAcuerdo) => Promise<string | null>;
  onCerrar: (id: string, estado: CierreAcuerdo) => Promise<string | null>;
}) {
  // Los cumplidos y desestimados, en una ventana (2026-12-30, pedido del usuario: listados aquí agrandaban la vista).
  const [verCerrados, setVerCerrados] = useState(false);
  const [cerrando, setCerrando] = useState<string | null>(null);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [notaCierre, setNotaCierre] = useState<string | null>(null);
  const lista = acuerdos ?? [];
  const { abiertos, cerrados } = contarAcuerdos(lista);
  const visibles = lista.filter((a) => !acuerdoCerrado(a.estado));
  const yaCerrados = lista.filter((a) => acuerdoCerrado(a.estado));

  const cerrar = async (a: Acuerdo, estado: CierreAcuerdo) => {
    const aviso = `¿Marcar como ${estado}?\n\n"${a.acuerdo}"\n\nSi también es un item del tablero de un proyecto, ese item ${CIERRE_EN_TABLERO[estado]}.`
      + "\nEsta acción no se puede revertir.";
    if (!window.confirm(aviso)) return;
    setCerrando(a.id);
    setErrorCierre(null);
    setNotaCierre(null);
    try { setNotaCierre(await onCerrar(a.id, estado)); } catch (e) { setErrorCierre(mensajeError(e)); } finally { setCerrando(null); }
  };

  return (
    <div className={s.card}>
      <h2>Acuerdos</h2>
      {lista.length > 0 && (
        <div className={`${s.filtro} ${s.noPrint}`}>
          <span>{abiertos} en proceso{cerrados ? ` · ${cerrados} cerrados` : ""}</span>
          {cerrados > 0 && (
            <span className={s.chips}>
              <button type="button" aria-haspopup="dialog" title="Ver los acuerdos ya cerrados (cumplidos y desestimados)" onClick={() => setVerCerrados(true)}>
                Ver cumplidos y desestimados · {cerrados}
              </button>
            </span>
          )}
        </div>
      )}
      {acuerdos === null
        ? <p className={s.vacio}>{error ?? "Cargando acuerdos…"}</p>
        : !visibles.length
          ? <p className={s.vacio}>{lista.length ? "Sin acuerdos en proceso." : "Sin acuerdos registrados."}</p>
          : visibles.map((a) => filaAcuerdo(a))}
      {errorCierre && <p className={s.errorForm} role="alert">{errorCierre}</p>}
      {notaCierre && <p className={s.notaGuardado} role="status">{notaCierre}</p>}
      {puedeEditar && acuerdos !== null && <NuevoAcuerdo responsables={responsables} proyectos={proyectos} onAgregar={onAgregar} />}
      {/* La ventana va a document.body: dentro del tablero (container-type) un position: fixed no cubriría la pantalla. */}
      {verCerrados && createPortal(
        <Modal open onClose={() => setVerCerrados(false)} width={820} label="Acuerdos cumplidos y desestimados">
          <div className={`${s.tablero} ${s.ventana}`}>
            <div className={s.ventanaCab}>
              <div>
                <h2>Acuerdos cumplidos y desestimados · {yaCerrados.length}</h2>
                <div className={s.nota}>Los ya cerrados de esta prioridad (no se pueden reabrir).</div>
              </div>
              <button type="button" className={s.cerrar} onClick={() => setVerCerrados(false)} aria-label="Cerrar">✕</button>
            </div>
            <div className={s.ventanaCuerpo}>
              {yaCerrados.length ? yaCerrados.map((a) => filaAcuerdo(a)) : <p className={s.vacio}>Sin acuerdos cerrados.</p>}
            </div>
          </div>
        </Modal>,
        document.body,
      )}
    </div>
  );

  /** Una fila de acuerdo (en la lista y en la ventana de los cerrados, que no llevan botones de cierre). */
  function filaAcuerdo(a: Acuerdo) {
    const e = estadoAcuerdo(a, hoyIso);
    const cerrado = acuerdoCerrado(a.estado);
    const quien = [`Registrado por ${a.creadoNombre || "—"}`, a.cerradoNombre ? `marcado ${a.estado} por ${a.cerradoNombre}` : null]
      .filter(Boolean).join(" · ");
    return (
      <div key={a.id} className={`${s.acuerdo} ${a.estado === "desestimado" ? s.tachado : ""}`} title={quien}>
        <div className={s.cuerpo}>
          <div className={s.linea}>
            {a.acuerdo}<span className={s.sep}>·</span><span className={s.resp}>{a.responsable}</span>
            <span className={s.sep}>·</span><span className={s.fecha}>{ddmmIso(a.fecha)}</span>
          </div>
          <div className={s.pie}>
            <span className={`${s.est} ${CLASE_EST[e]}`}>{ICON_EST[e]} {e}</span>
            {puedeEditar && !cerrado && (
              <span className={`${s.flags} ${s.noPrint}`}>
                {CIERRES_ACUERDO.map((m) => (
                  <button key={m} type="button" className={s.flag} disabled={cerrando !== null}
                    title={`Marcar como ${m} (no se puede revertir)`} onClick={() => cerrar(a, m)}>
                    {ICON_EST[m]} {ETQ_CIERRE[m]}
                  </button>
                ))}
              </span>
            )}
          </div>
        </div>
      </div>
            );
  }
}

/** Formulario del HTML: acuerdo, responsable (Gerencia General primero, luego el directorio) y fecha. Desde el 2026-12-30 también
 *  el proyecto a cuyo tablero va: con uno solo ligado, ese; con varios, se elige; sin ninguno, queda solo aquí. */
function NuevoAcuerdo({ responsables, proyectos, onAgregar }: {
  responsables: ResponsableAcuerdo[]; proyectos: ProyectoDeAcuerdo[]; onAgregar: (d: DatosAcuerdo) => Promise<string | null>;
}) {
  const [acuerdo, setAcuerdo] = useState("");
  const [responsable, setResponsable] = useState("");
  const [fecha, setFecha] = useState("");
  const [elegido, setElegido] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const opciones = [...responsables].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const unico = proyectos.length === 1 ? proyectos[0] : null;
  // Si el proyecto elegido dejó de estar ligado (llegó en vivo), se vuelve a elegir.
  const proyecto = unico?.codigo ?? (proyectos.some((x) => x.codigo === elegido) ? elegido : "");

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    setNota(null);
    try {
      setNota(await onAgregar({ acuerdo, responsable, fecha, ...(proyecto ? { proyecto } : {}) }));
      setAcuerdo(""); setResponsable(""); setFecha("");
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className={s.nuevo} autoComplete="off" onSubmit={enviar}>
      <label className={s.full}>Acuerdo
        <textarea required maxLength={LIMITE_ACUERDO} value={acuerdo} onChange={(e) => setAcuerdo(e.target.value)}
          placeholder="Ej. Revisar tarifas MX con Pricing" />
      </label>
      <label>Responsable
        <select required value={responsable} onChange={(e) => setResponsable(e.target.value)}>
          <option value="" disabled>Selecciona…</option>
          <option value={RESPONSABLE_GG}>{GERENCIA_GENERAL}</option>
          {opciones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </label>
      <label>Fecha<input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
      {proyectos.length > 1 && (
        <label className={s.full}>Proyecto
          <select required value={proyecto} onChange={(e) => setElegido(e.target.value)}>
            <option value="" disabled>Selecciona el tablero al que va…</option>
            {proyectos.map((x) => <option key={x.codigo} value={x.codigo}>{x.codigo} · {x.nombre}</option>)}
          </select>
        </label>
      )}
      <div className={`${s.acciones} ${s.full}`}>
        <button className={s.btn} type="submit" disabled={guardando}>{guardando ? "Guardando…" : "+ Agregar acuerdo"}</button>
        {error && <span className={s.errorForm} role="alert">{error}</span>}
        {nota && <span className={s.notaGuardado} role="status">{nota}</span>}
      </div>
    </form>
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
