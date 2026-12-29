"use client";

// Piezas visuales del Tablero de Prioridades GG (/prioridades): réplica del HTML que la PMO usa en la reunión de los lunes
// (Tablero_Prioridades_GG_2027), con sus estilos en tablero.module.css. Aquí no se calcula nada: la página arma los datos
// (salud, hitos, CPM, lo ligado) y estas piezas solo los pintan, para que el mismo diseño sirva después para el PDF. Los
// acuerdos se registran y cierran desde aquí, pero quien los guarda es la página (onAgregar / onCerrar).

import { useState, type FormEvent, type ReactNode } from "react";
import { healthStatusFromIndex, type HealthStatus } from "@/lib/health";
import { avanceDeMeta, pctDeMeta, type AvanceVsPlan, type EstadoHito, type HitoPrioridad, type MetaKpi, type MetasKpi } from "@/lib/prioridades";
import { spiTone, TONE, type Tone } from "@/lib/reportTheme";
import {
  codigoRiesgo, criticidad, mitigacionVencida, nivelCriticidad, TOPE_RIESGOS_PRIORIDAD, type NivelCriticidad, type RiesgoPrioridad,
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
/** El SPI con los umbrales del Status Card (spiTone: < 0.8 rojo, < 0.9 amarillo). */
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

const Pill = ({ k, txt, status }: { k: Semaforo; txt?: string; status?: boolean }) => (
  <span className={`${s.pill} ${CLASE_SEM[k]}`} style={status ? { color: TONE[TONO_DE[k]].fg } : undefined}><Icono k={k} />{txt ?? TXT[k]}</span>
);

// Colores del Status Card (lib/reportTheme.ts: verde / ámbar / rojo, fondo tenue y barra de 4 px arriba) para el EVM y el
// Avance vs Plan (2026-12-29, pedido del usuario). Es la paleta del reporte, igual en tema claro y oscuro.
const TONO_DE: Record<Semaforo, Tone> = { verde: "good", amarillo: "warn", rojo: "crit", nd: "neutral" };
const estiloTarjeta = (k: Semaforo) => ({ background: TONE[TONO_DE[k]].bg, borderTop: `4px solid ${TONE[TONO_DE[k]].fg}` });

// ── Fechas y números ────────────────────────────────────────────────────

const dos = (n: number) => String(n).padStart(2, "0");
const ddmm = (d: Date | null) => (d ? `${dos(d.getDate())}/${dos(d.getMonth() + 1)}` : "—");
const porcentaje = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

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
        <div className={s.kicker}>PMO C807 · PRIORIDADES C807 {anio} · REUNIÓN DE LOS LUNES</div>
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
        ? "Aquí ves las prioridades donde eres el Sponsor, y todavía no tienes ninguna. Si te falta alguna, pídele a la PMO que te ponga de Sponsor en el tablero Estrategia."
        : `No hay prioridades para ${anio}: en el tablero Estrategia, pon el Año a los objetivos que la Gerencia General va a seguir.`}
    </p>
  </section>
);

// ── Vista de una prioridad ──────────────────────────────────────────────

export function VistaTablero({ sponsor, pms, pmDeLoLigado, salud, avance, resumen, metas, anio, trimestre, hitos, riesgos, hoyIso, acuerdos, cpm }: {
  sponsor: string[]; pms: string[]; pmDeLoLigado: boolean; salud: number | null;
  /** El «Avance vs Plan» del Status Card de los proyectos ligados (null = ninguno tiene actividades). */
  avance: AvanceVsPlan | null;
  resumen: string | null;
  /** Metas KPI de la prioridad (null = todavía no tiene; por ahora datos fijos, ver lib/prioridades.ts). */
  metas: MetasKpi | null;
  anio: number; trimestre: number;
  hitos: HitoPrioridad[];
  /** Los riesgos abiertos de los proyectos ligados (null mientras cargan); `hoyIso` (AAAA-MM-DD) para marcar los vencidos. */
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
        <div className={s.card} style={estiloTarjeta(semaforoDe(salud))} title="EVM por Clase de lo ligado, como el EVM · PMO del Control Tower: En curso ≥ 95 %, En riesgo 90–94 %, Atrasado < 90 %">
          <div className={s.lbl}>Salud (EVM)</div>
          <div className={s.evm}><span className={s.pct}>{porcentaje(salud)}</span><Pill k={semaforoDe(salud)} status /></div>
        </div>
        <div className={s.card} style={estiloTarjeta(avance ? DE_SPI[spiTone(avance.spi)] : "nd")} title="El Avance vs Plan del Status Card: avance real y avance planificado a hoy (promedio de los proyectos ligados) y su SPI. SPI < 0.8 rojo, < 0.9 amarillo">
          <div className={s.lbl}>Avance real / Plan</div>
          {avance ? (
            <>
              <div className={s.evm}><span className={s.pct} style={{ fontSize: 22 }}>{avance.real}% / {avance.plan}%</span></div>
              <div className={s.evm}><Pill k={DE_SPI[spiTone(avance.spi)]} txt={avance.spi === null ? "SPI —" : `SPI ${avance.spi.toFixed(2)}`} status /></div>
            </>
          ) : <div className={s.val}>—</div>}
        </div>
        <div className={s.card} title="Actividades (items y subitems) cerradas en los últimos 7 días y «Avance real» (el del Status Card) promedio de los proyectos ligados">
          <div className={s.lbl}>Resumen de la semana</div>
          <div className={`${s.val} ${s.valTexto}`}>{resumen ?? <span className={s.vacio}>Sin resumen esta semana.</span>}</div>
        </div>
      </section>

      <section className={`${s.card} ${s.mt}`}>
        <h2>{metas?.anual2 ? "Metas: año y trimestre" : "Metas: año, trimestre y semana"}</h2>
        {/* Con una segunda meta anual (Air & Sea), esa ocupa el lugar de la de la semana. */}
        <div className={`${s.grid} ${s.g3}`}>
          <MetaCard nivel={`Meta anual ${anio}`} m={metas?.anual ?? null} />
          {metas?.anual2 && <MetaCard nivel={`Meta anual ${anio}`} m={metas.anual2} />}
          <MetaCard nivel={`Meta Q${trimestre}`} m={metas?.trimestres[trimestre] ?? null} />
          {!metas?.anual2 && <MetaCard nivel="Meta de la semana" m={null} pendiente="Pendiente" />}
        </div>
      </section>

      <section className={`${s.grid} ${s.g2} ${s.mt}`}>
        <div className={s.card}><h2>Hitos de las próximas 4 semanas</h2><TablaHitos hitos={hitos} /></div>
        <div className={s.card}><h2>Riesgos principales y mitigación</h2><TablaRiesgos riesgos={riesgos} hoy={hoyIso} /></div>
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
  const pct = m ? pctDeMeta(m) : null;
  const avance = m ? avanceDeMeta(m) : 0;
  const cuenta = m?.medida === "cantidad" && m.actual !== null && m.meta !== null
    ? `${m.actual.toLocaleString("es")} de ${m.meta.toLocaleString("es")}${m.unidad ? ` ${m.unidad}` : ""}` : null;
  const lectura = m ? (cuenta ? `${porcentaje(pct)}: ${cuenta}` : `actual ${porcentaje(pct)} · meta ${m.metaTexto}`) : "";
  return (
    <div className={s.meta} title={m ? `${m.indicador}: ${lectura}` : undefined}>
      <div className={s.lbl}>{nivel}</div>
      <div className={s.val} style={{ fontSize: 14 }}>{m ? m.indicador : <span className={s.vacio}>{pendiente}</span>}</div>
      <div className={s.nums}>
        <span className={s.pct}>{m ? porcentaje(pct) : "—"}</span>
        {m && <span>Meta {m.metaTexto}</span>}
      </div>
      <div className={s.bar} role="img" aria-label={m ? `${lectura} (meta ${m.metaTexto})` : "Sin meta"}>
        <span style={{ width: `${Math.round(avance * 100)}%` }} />
      </div>
      {cuenta && <div className={s.nota} style={{ marginTop: 6 }}>{cuenta}</div>}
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

// ── Acuerdos ────────────────────────────────────────────────────────────

const ICON_EST: Record<EstadoAcuerdo, string> = { "en curso": "→", "en riesgo": "⚠", vencido: "!", cumplido: "✓", desestimado: "⊘" };
const CLASE_EST: Record<EstadoAcuerdo, string> = {
  "en curso": s.estEncurso, "en riesgo": s.estEnriesgo, vencido: s.estVencido, cumplido: s.estCumplido, desestimado: s.estDesestimado,
};
const ETQ_CIERRE: Record<CierreAcuerdo, string> = { cumplido: "Cumplido", desestimado: "Desestimado" };
const mensajeError = (e: unknown) => (e instanceof Error ? e.message : "No se pudo guardar");

/** Acuerdos de la prioridad, con el diseño y las reglas del HTML: estado automático por fecha (en curso, en riesgo a 2 días o
 *  menos, vencido) y cierre a mano (Cumplido / Desestimado, sin vuelta atrás). Registra y cierra quien tiene edit_acuerdos_gg. */
export function Acuerdos({ acuerdos, error, responsables, puedeEditar, hoyIso, onAgregar, onCerrar }: {
  /** null mientras cargan. */
  acuerdos: Acuerdo[] | null; error: string | null;
  responsables: ResponsableAcuerdo[]; puedeEditar: boolean; hoyIso: string;
  onAgregar: (d: DatosAcuerdo) => Promise<void>;
  onCerrar: (id: string, estado: CierreAcuerdo) => Promise<void>;
}) {
  const [verCerrados, setVerCerrados] = useState(false);
  const [cerrando, setCerrando] = useState<string | null>(null);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const lista = acuerdos ?? [];
  const { abiertos, cerrados } = contarAcuerdos(lista);
  const visibles = lista.filter((a) => verCerrados || !acuerdoCerrado(a.estado));

  const cerrar = async (a: Acuerdo, estado: CierreAcuerdo) => {
    if (!window.confirm(`¿Marcar como ${estado}?\n\n"${a.acuerdo}"\n\nEsta acción no se puede revertir.`)) return;
    setCerrando(a.id);
    setErrorCierre(null);
    try { await onCerrar(a.id, estado); } catch (e) { setErrorCierre(mensajeError(e)); } finally { setCerrando(null); }
  };

  return (
    <div className={s.card}>
      <h2>Acuerdos</h2>
      {lista.length > 0 && (
        <div className={`${s.filtro} ${s.noPrint}`}>
          <span>{abiertos} en proceso{cerrados ? ` · ${cerrados} cerrados` : ""}</span>
          {cerrados > 0 && (
            <label><input type="checkbox" checked={verCerrados} onChange={(e) => setVerCerrados(e.target.checked)} /> Ver cumplidos y desestimados</label>
          )}
        </div>
      )}
      {acuerdos === null
        ? <p className={s.vacio}>{error ?? "Cargando acuerdos…"}</p>
        : !visibles.length
          ? <p className={s.vacio}>{lista.length ? "Sin acuerdos en proceso." : "Sin acuerdos registrados."}</p>
          : visibles.map((a) => {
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
          })}
      {errorCierre && <p className={s.errorForm} role="alert">{errorCierre}</p>}
      {puedeEditar && acuerdos !== null && <NuevoAcuerdo responsables={responsables} onAgregar={onAgregar} />}
    </div>
  );
}

/** Formulario del HTML: acuerdo, responsable (Gerencia General primero, luego el directorio) y fecha. */
function NuevoAcuerdo({ responsables, onAgregar }: { responsables: ResponsableAcuerdo[]; onAgregar: (d: DatosAcuerdo) => Promise<void> }) {
  const [acuerdo, setAcuerdo] = useState("");
  const [responsable, setResponsable] = useState("");
  const [fecha, setFecha] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opciones = [...responsables].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await onAgregar({ acuerdo, responsable, fecha });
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
      <div className={`${s.acciones} ${s.full}`}>
        <button className={s.btn} type="submit" disabled={guardando}>{guardando ? "Guardando…" : "+ Agregar acuerdo"}</button>
        {error && <span className={s.errorForm} role="alert">{error}</span>}
      </div>
      <div className={`${s.acciones} ${s.full}`}>
        <button className={`${s.btn} ${s.sec}`} type="button" disabled>Descargar tablero actualizado</button>
        <span className={s.nota}>Se activa en el paso de la foto semanal del tablero.</span>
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
