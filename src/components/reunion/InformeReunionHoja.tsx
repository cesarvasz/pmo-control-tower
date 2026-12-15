"use client";

// Hoja del informe de la Reunión Diaria PMO — el mismo formato del Excel/PDF de la reunión: Buenas noticias,
// Indicadores críticos, Necesidades de Ayuda y Atascos. Es una hoja "de papel": colores LITERALES (no del tema) para
// que en pantalla, impresa y en PDF se vea igual con tema claro u oscuro (como el Status Ejecutivo, ver
// lib/reportTheme.ts). Con `edicion` aparecen los controles para escribir (no se imprimen).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CRITICAL, GOOD, INK, INK_MUTED, INK_SEC, WARNING } from "@/lib/reportTheme";
import {
  ATASCO_SIN_MOTIVO, fmtDiaMesAnio, textoEstado,
  tendenciaDe, type AtascoFila, type ClaveIndicador, type EstadoIndicador, type IndicadorFila, type InformeReunion, type PrioridadFila, type Tendencia, type TipoItem,
} from "@/lib/reunionDiaria";
import { FUENTE_EVM_LABEL, HEALTH_CFG } from "@/lib/health";
import { parseYMD } from "@/lib/business";

const BARRA = "#1f2421";
const ENCABEZADO = "#cfe3c3";
const LINEA = "#c9cbc6";
const VERDE_SUAVE = "#eef7e8";
const AZUL = "#2a78d6";

const COLOR_ESTADO: Record<EstadoIndicador, string> = { "en-meta": GOOD, "en-riesgo": WARNING, "fuera-de-meta": CRITICAL };

/** Color del estado de una prioridad según su texto (los de salud del EVM y los manuales más comunes). */
function colorEstadoTexto(estado: string): string {
  const e = estado.toLowerCase();
  if (/on track|completad|cerrad|en meta|listo/.test(e)) return GOOD;
  if (/at risk|riesgo|en curso/.test(e)) return WARNING;
  if (/off track|atrasad|bloquead|fuera/.test(e)) return CRITICAL;
  return INK;
}

export interface EdicionInforme {
  /** «Quien lo informa» con su botón de backups (en pantalla; impreso va el texto). */
  informa: ReactNode;
  /** Editor de Buenas noticias (en pantalla; impreso va el texto). */
  buenasNoticias: ReactNode;
  onAgregar: (tipo: TipoItem) => void;
  onEditar: (tipo: TipoItem, id: string) => void;
  /** Sale de la lista desde hoy (los días anteriores la siguen mostrando). */
  onCompletar: (tipo: TipoItem, id: string) => void;
  /** La borra del todo (pide confirmación la página). */
  onEliminar: (tipo: TipoItem, id: string) => void;
  onMover: (id: string, direccion: -1 | 1) => void;
  /** Reescribir el Plan de Acción de un atasco automático (los manuales se editan completos con onEditar). */
  onEditarPlanAtasco: (id: string) => void;
  ocupado: boolean;
}

/** La reunión cerrada anterior: con qué se compara la Tendencia de cada indicador. */
export interface ReunionPrevia { fecha: string; valores: Partial<Record<ClaveIndicador, string>> }

export default function InformeReunionHoja({ informe, edicion, pie, previo }: {
  informe: InformeReunion; edicion?: EdicionInforme; pie?: string; previo?: ReunionPrevia | null;
}) {
  const fecha = parseYMD(informe.fecha);
  const generado = new Date(informe.generadoAt);
  return (
    <div
      className="reunion-hoja mx-auto max-w-[1180px] rounded-xl px-8 py-7 shadow-lg print:max-w-none print:rounded-none print:p-0 print:shadow-none"
      style={{ background: "#ffffff", color: INK, fontSize: 12.5, lineHeight: 1.35 }}
    >
      {/* Encabezado */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 0.3 }}>REUNIÓN DIARIA PMO</div>
          <div style={{ color: INK_SEC }}><b style={{ color: INK }}>Fecha:</b> {fmtDiaMesAnio(fecha)}</div>
        </div>
        <div className="flex items-center gap-2" style={{ color: INK_SEC }}>
          <b style={{ color: INK }}>Quien lo informa:</b>
          {edicion ? (
            <>
              <span className="print:hidden">{edicion.informa}</span>
              <span className="hidden print:inline"><InformaTexto informe={informe} /></span>
            </>
          ) : <span><InformaTexto informe={informe} /></span>}
        </div>
      </div>

      {/* Buenas noticias */}
      <Barra>Buenas noticias</Barra>
      <div className="mb-5 px-3 py-2.5" style={{ background: VERDE_SUAVE, border: `1px solid ${LINEA}`, borderTop: 0, minHeight: 56 }}>
        {edicion ? (
          <>
            <div className="print:hidden">{edicion.buenasNoticias}</div>
            <TextoLibre texto={informe.buenasNoticias} className="hidden print:block" />
          </>
        ) : <TextoLibre texto={informe.buenasNoticias} vacio="Sin buenas noticias registradas." />}
      </div>

      {/* Indicadores críticos */}
      <Tabla
        titulo="Indicadores críticos PMO"
        columnas={[
          { label: "Indicador", w: "22%" }, { label: "Tendencia", w: "8%", center: true }, { label: "Meta", w: "9%", right: true },
          { label: "Actual", w: "9%", right: true }, { label: "Estado", w: "13%" }, { label: "Detalle" },
        ]}
      >
        {informe.indicadores.map((f) => {
          const txt = textoEstado(f);
          return (
            <tr key={f.clave}>
              <Td>{f.nombre}</Td>
              <Td center><TendenciaMarca t={tendenciaDe(f, previo?.valores[f.clave])} f={f} previo={previo ?? null} /></Td>
              <Td right>{f.meta}</Td>
              <Td right><b>{f.actual}</b></Td>
              <Td nowrap>
                {f.estado && txt ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: COLOR_ESTADO[f.estado] }}>
                    <span aria-hidden style={{ fontSize: 13 }}>●</span>{txt}
                  </span>
                ) : <span style={{ color: INK_MUTED }}>—</span>}
              </Td>
              <Td muted>
                {f.detalle}
                {f.afectan && f.estado && <BurbujaEvm fila={f} />}
              </Td>
            </tr>
          );
        })}
      </Tabla>

      {/* Necesidades de Ayuda (internamente: prioridades) */}
      <Tabla
        titulo="Necesidades de Ayuda"
        columnas={[
          { label: "Proyecto / Necesidad", sub: "Entregables atrasados", w: "27%" }, { label: "PM", w: "12%" },
          { label: "Plan de Acción", sub: "Acción · Responsable · Fecha" }, { label: "% Avance", w: "8%", right: true }, { label: "Estado", w: "12%" },
        ]}
        conAcciones={!!edicion}
        onAgregar={edicion && (() => edicion.onAgregar("prioridad"))}
        textoAgregar="Agregar necesidad de ayuda"
        vacio={informe.prioridades.length === 0 ? "Sin necesidades de ayuda registradas." : null}
        ocupado={edicion?.ocupado}
      >
        {informe.prioridades.map((p, i) => (
          <tr key={p.id}>
            <Td>
              <b>{p.titulo}</b>
              {p.proyecto && <div title="Proyecto/PML enlazado" style={{ fontSize: 11.5, color: INK_SEC, marginTop: 1 }}>{p.proyecto}</div>}
              {p.enlaceRoto && <Marca color={CRITICAL} title="Sin Proyecto/PML enlazado, o ya no aparece (cerrado, On Hold o borrado): se muestran los datos guardados. Edítala para elegir el proyecto">sin enlace</Marca>}
              <EntregablesAtrasados lista={p.atrasados} />
            </Td>
            <Td title={p.automatica ? "PM del proyecto/PML enlazado" : undefined}>{p.owner}</Td>
            <Td><TextoLibre texto={p.detalle} /></Td>
            <Td right title={p.automatica ? (p.avanceAuto ? "% de avance del proyecto/PML enlazado" : "% escrito en el formulario") : undefined}>
              {p.avance === null ? "" : `${p.avance}%`}
            </Td>
            <Td><span className="font-semibold" style={{ color: colorEstadoTexto(p.estado) }}>{p.estado}</span></Td>
            {edicion && (
              <Acciones
                ocupado={edicion.ocupado}
                onSubir={i > 0 ? () => edicion.onMover(p.id, -1) : undefined}
                onBajar={i < informe.prioridades.length - 1 ? () => edicion.onMover(p.id, 1) : undefined}
                onEditar={() => edicion.onEditar("prioridad", p.id)}
                onCompletar={() => edicion.onCompletar("prioridad", p.id)}
                onEliminar={() => edicion.onEliminar("prioridad", p.id)}
              />
            )}
          </tr>
        ))}
      </Tabla>

      {/* Atascos */}
      <Tabla
        titulo="Atascos"
        columnas={[
          { label: "Proyecto", sub: "Entregable · ID del tablero", w: "28%" }, { label: "Días", w: "6%", right: true }, { label: "Atasco", w: "26%" },
          { label: "Plan de Acción", sub: "Acción · Responsable · Fecha" },
        ]}
        conAcciones={!!edicion}
        onAgregar={edicion && (() => edicion.onAgregar("atasco"))}
        textoAgregar="Agregar atasco"
        vacio={informe.atascos.length === 0 ? "Sin atascos." : null}
        ocupado={edicion?.ocupado}
      >
        {informe.atascos.map((a) => (
          <tr key={a.id}>
            <Td><ProyectoAtasco a={a} /></Td>
            <Td right><b style={{ color: a.dias === null ? undefined : a.dias > 10 ? CRITICAL : a.dias > 0 ? WARNING : undefined }}>{a.dias ?? ""}</b></Td>
            <Td>
              {a.atasco === ATASCO_SIN_MOTIVO ? <span style={{ color: INK_MUTED, fontStyle: "italic" }}>{a.atasco}</span>
                : <span style={{ whiteSpace: "pre-wrap" }}>{a.atasco}</span>}
              {a.origen === "auto" && <Marca title="Sale del Radar de Atascos (entregables de Fase 3 atrasados) y desaparece solo cuando el entregable se pone al día. El Atasco es el motivo escrito en Causas de atraso, en el Status Ejecutivo del proyecto">auto</Marca>}
            </Td>
            <Td title={a.origen === "auto" && a.accionAuto !== undefined && a.accion === a.accionAuto ? "La sugiere la app; con «Editar» se escribe el Plan de Acción" : undefined}>
              <TextoLibre texto={a.accion} />
            </Td>
            {edicion && (
              <Acciones
                ocupado={edicion.ocupado}
                onEditar={() => (a.origen === "manual" ? edicion.onEditar("atasco", a.id) : edicion.onEditarPlanAtasco(a.id))}
                tituloEditar={a.origen === "auto" ? "Escribir el Plan de Acción de este atasco" : undefined}
                onCompletar={a.origen === "manual" ? () => edicion.onCompletar("atasco", a.id) : undefined}
                onEliminar={a.origen === "manual" ? () => edicion.onEliminar("atasco", a.id) : undefined}
              />
            )}
          </tr>
        ))}
      </Tabla>

      <div className="mt-3" style={{ fontSize: 10.5, color: INK_MUTED, fontStyle: "italic" }}>
        Indicadores con los mismos números y colores del Control Tower. Informe al {fmtDiaMesAnio(generado)}{" "}
        {generado.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" })}.{pie ? ` ${pie}` : ""}
      </div>
    </div>
  );
}

/** Quien lo informa; si ese día lo cubre un backup, a quién cubre. */
function InformaTexto({ informe }: { informe: InformeReunion }) {
  return (
    <>
      {informe.informa || "—"}
      {informe.informaCubreA && <span style={{ color: INK_MUTED, fontSize: 11 }}> (backup de {informe.informaCubreA})</span>}
    </>
  );
}

/** Debajo del título de una necesidad de ayuda: los entregables atrasados de su proyecto, uno por renglón, con su ID del tablero. */
function EntregablesAtrasados({ lista }: { lista?: PrioridadFila["atrasados"] }) {
  if (!lista || lista.length === 0) return null;
  return (
    <div title="Entregables de Fase 3 atrasados del proyecto (los del Radar de Atascos), el de más días primero"
      style={{ fontSize: 11.5, color: INK_SEC, marginTop: 2 }}>
      {lista.map((e, i) => (
        <div key={`${e.codigo}-${i}`}>
          {e.codigo && <span style={{ fontWeight: 700, color: INK, whiteSpace: "nowrap" }}>{e.codigo} · </span>}
          {e.nombre}
        </div>
      ))}
    </div>
  );
}

/** Proyecto de un atasco: su código y, debajo, el entregable atascado con su ID del tablero (y cuántos más están atrasados). */
function ProyectoAtasco({ a }: { a: AtascoFila }) {
  const otros = a.otrosAtrasos ?? 0;
  return (
    <>
      <b>{a.proyecto}</b>
      {a.entregable && (
        <div style={{ fontSize: 11.5, color: INK_SEC }}>
          {a.entregableId && <span style={{ fontWeight: 700, color: INK, whiteSpace: "nowrap" }}>{a.entregableId} · </span>}
          {a.entregable}
          {otros > 0 && <span style={{ color: INK_MUTED, whiteSpace: "nowrap" }}> (+{otros} más)</span>}
        </div>
      )}
    </>
  );
}

/** Sentido del indicador como flecha gráfica: hacia arriba = mientras más, mejor; hacia abajo = mientras menos, mejor. */
/**
 * Tendencia del indicador contra la reunión cerrada anterior: flecha hacia arriba si subió, hacia abajo si bajó, círculo
 * amarillo si quedó igual. El color dice si el cambio es bueno: verde / rojo según el sentido del indicador (en las VPA
 * Actions atrasadas, bajar es bueno y sale verde). Sin reunión anterior o sin dato, un guion.
 */
function TendenciaMarca({ t, f, previo }: { t: Tendencia | null; f: Pick<IndicadorFila, "actual">; previo: ReunionPrevia | null }) {
  if (!t) {
    return <span style={{ color: INK_MUTED }} title={previo ? "Sin dato para comparar con la reunión anterior" : "Aún no hay una reunión cerrada anterior con la que comparar"}>—</span>;
  }
  const cuando = previo ? ` · reunión del ${fmtDiaMesAnio(parseYMD(previo.fecha))}` : "";
  if (t.dir === "igual") {
    return (
      <span title={`Igual que antes (${t.previo})${cuando}`} aria-label="Igual que la reunión anterior"
        className="inline-flex items-center justify-center align-middle" style={{ width: 22, height: 22 }}>
        <span aria-hidden style={{ width: 13, height: 13, borderRadius: "50%", background: "#f7cf3d", border: "1px solid #e0b420", boxSizing: "border-box", display: "block" }} />
      </span>
    );
  }
  const color = t.favorable ? GOOD : CRITICAL;
  const sube = t.dir === "sube";
  return (
    <span title={`${sube ? "Subió" : "Bajó"}: ${t.previo} → ${f.actual}${cuando}`} aria-label={sube ? "Subió" : "Bajó"}
      className="inline-flex items-center justify-center rounded-full align-middle"
      style={{ width: 22, height: 22, background: `${color}1f`, color, border: `1.5px solid ${color}` }}>
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden style={{ transform: sube ? undefined : "rotate(180deg)" }}>
        <path d="M8 2 13.5 8.5H9.7V14H6.3V8.5H2.5Z" fill="currentColor" />
      </svg>
    </span>
  );
}

const COLOR_SALUD = { "on-track": GOOD, "in-risk": WARNING, "off-track": CRITICAL } as const;
const pts = (n: number) => `−${n.toFixed(1)} pts`;

/** Burbuja del Detalle del EVM: al hacer clic muestra los Proyectos, PML e Iniciativas que no están On Track,
 *  con su PM, su nota y los puntos que le restan a la nota del equipo. No se imprime. */
function BurbujaEvm({ fila }: { fila: IndicadorFila }) {
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierta(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierta(false); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", esc); };
  }, [abierta]);
  const afectan = fila.afectan ?? [];
  const otros = fila.restanOtros ?? 0;
  return (
    <span ref={caja} className="relative ml-1.5 inline-block align-middle print:hidden">
      <button type="button" onClick={() => setAbierta((v) => !v)} aria-expanded={abierta}
        className="inline-flex items-center gap-1 rounded-full px-2 py-px font-semibold"
        style={{ fontSize: 10.5, color: afectan.length ? CRITICAL : GOOD, background: afectan.length ? "#fdecec" : "#e8f6ee", border: `1px solid ${afectan.length ? CRITICAL : GOOD}55` }}
        title="Qué Proyectos, PML e Iniciativas le bajan la nota">
        {afectan.length ? `${afectan.length} ${afectan.length === 1 ? "afecta" : "afectan"}` : "Todo On Track"} {abierta ? "▴" : "▾"}
      </button>
      {abierta && (
        <div className="absolute right-0 top-full z-30 mt-1 rounded-lg p-3 text-left shadow-xl"
          style={{ width: "min(560px, 86vw)", background: "#ffffff", color: INK, border: `1px solid ${LINEA}`, fontSize: 11.5 }}>
          <div className="mb-1.5 font-bold" style={{ fontSize: 12 }}>Lo que le baja la nota EVM</div>
          {afectan.length === 0 ? (
            <div style={{ color: INK_SEC }}>Todo está On Track (≥ 95 %).</div>
          ) : (
            <div className="max-h-[320px] overflow-y-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr style={{ color: INK_SEC, fontSize: 10.5 }}>
                    <th className="py-1 pr-2 text-left font-semibold">Proyecto / Iniciativa</th>
                    <th className="py-1 pr-2 text-left font-semibold">PM</th>
                    <th className="py-1 pr-2 text-right font-semibold">Nota</th>
                    <th className="py-1 text-right font-semibold" title="Puntos que le quita a la nota del equipo (sobre 100)">Resta</th>
                  </tr>
                </thead>
                <tbody>
                  {afectan.map((x) => (
                    <tr key={`${x.tipo}:${x.id}`} style={{ borderTop: `1px solid ${LINEA}` }}>
                      <td className="py-1 pr-2 align-top">
                        <div className="font-semibold">{x.nombre}</div>
                        <div style={{ color: INK_MUTED, fontSize: 10 }}>{x.tipo}{x.fuente !== "ini" ? ` · ${FUENTE_EVM_LABEL[x.fuente]}` : ""}</div>
                      </td>
                      <td className="py-1 pr-2 align-top">{x.pm || "—"}</td>
                      <td className="whitespace-nowrap py-1 pr-2 text-right align-top font-semibold" style={{ color: COLOR_SALUD[x.estado] }}
                        title={HEALTH_CFG[x.estado].label}>{x.nota}%</td>
                      <td className="whitespace-nowrap py-1 text-right align-top font-semibold">{pts(x.resta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {otros >= 0.05 && (
            <div className="mt-1.5" style={{ color: INK_MUTED, fontSize: 10.5 }}>
              Los demás (On Track, por debajo del 100 %) restan {pts(otros)} en total.
            </div>
          )}
        </div>
      )}
    </span>
  );
}

function Barra({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 py-1 text-center uppercase" style={{ background: BARRA, color: "#ffffff", fontWeight: 800, fontSize: 12, letterSpacing: 0.6 }}>
      {children}
    </div>
  );
}

interface Columna { label: string; w?: string; center?: boolean; right?: boolean; /** Leyenda chica bajo el título. */ sub?: string }

function Tabla({ titulo, columnas, children, conAcciones, onAgregar, textoAgregar, vacio, ocupado }: {
  titulo: string; columnas: Columna[]; children: ReactNode; conAcciones?: boolean;
  onAgregar?: (() => void) | false; textoAgregar?: string; vacio?: string | null; ocupado?: boolean;
}) {
  return (
    <div className="reunion-bloque mb-5">
      <Barra>{titulo}</Barra>
      <table className="w-full border-collapse" style={{ tableLayout: "fixed" }}>
        <colgroup>
          {columnas.map((c) => <col key={c.label} style={c.w ? { width: c.w } : undefined} />)}
          {conAcciones && <col className="print:hidden" style={{ width: 148 }} />}
        </colgroup>
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c.label} className="px-2 py-1.5"
                style={{ background: ENCABEZADO, border: `1px solid ${LINEA}`, fontWeight: 700, fontSize: 12, textAlign: c.center ? "center" : c.right ? "right" : "left" }}>
                {c.label}
                {c.sub && <div style={{ fontSize: 10, fontWeight: 500, color: INK_SEC, fontStyle: "italic" }}>{c.sub}</div>}
              </th>
            ))}
            {conAcciones && <th className="print:hidden" style={{ background: ENCABEZADO, border: `1px solid ${LINEA}` }} />}
          </tr>
        </thead>
        <tbody>
          {children}
          {vacio && (
            <tr>
              <td colSpan={columnas.length + (conAcciones ? 1 : 0)} className="px-2 py-2" style={{ border: `1px solid ${LINEA}`, color: INK_MUTED, fontStyle: "italic" }}>{vacio}</td>
            </tr>
          )}
        </tbody>
      </table>
      {onAgregar && (
        <button type="button" onClick={onAgregar} disabled={ocupado}
          className="mt-1.5 rounded-md border px-2.5 py-1 text-[0.75rem] font-semibold disabled:opacity-50 print:hidden"
          style={{ borderColor: LINEA, color: INK_SEC, background: "#ffffff" }}>
          + {textoAgregar}
        </button>
      )}
    </div>
  );
}

function Td({ children, center, right, muted, title, nowrap }: { children?: ReactNode; center?: boolean; right?: boolean; muted?: boolean; title?: string; nowrap?: boolean }) {
  return (
    <td className="px-2 py-1.5 align-top" title={title}
      style={{ border: `1px solid ${LINEA}`, textAlign: center ? "center" : right ? "right" : "left", color: muted ? INK_SEC : undefined, overflowWrap: "anywhere", whiteSpace: nowrap ? "nowrap" : undefined }}>
      {children}
    </td>
  );
}

function Marca({ children, color = AZUL, title }: { children: ReactNode; color?: string; title?: string }) {
  return (
    <span title={title} className="ml-1.5 inline-block rounded px-1 align-middle print:hidden"
      style={{ fontSize: 9.5, fontWeight: 700, textTransform: "uppercase", color, border: `1px solid ${color}`, lineHeight: "13px" }}>
      {children}
    </span>
  );
}

function TextoLibre({ texto, className, vacio }: { texto: string; className?: string; vacio?: string }) {
  if (!texto) return vacio ? <div className={className} style={{ color: INK_MUTED, fontStyle: "italic" }}>{vacio}</div> : null;
  return <div className={className} style={{ whiteSpace: "pre-wrap" }}>{texto}</div>;
}

/** Botones de una fila. Sin onCompletar / onEliminar (atascos automáticos: salen solos) solo queda «Editar». */
function Acciones({ onSubir, onBajar, onEditar, tituloEditar, onCompletar, onEliminar, ocupado }: {
  onSubir?: () => void; onBajar?: () => void; onEditar: () => void; tituloEditar?: string;
  onCompletar?: () => void; onEliminar?: () => void; ocupado: boolean;
}) {
  const btn = "rounded px-1.5 py-0.5 text-[0.72rem] font-semibold disabled:opacity-30";
  return (
    <td className="px-1 py-1 align-top print:hidden" style={{ border: `1px solid ${LINEA}` }}>
      <div className="flex flex-wrap items-center justify-end gap-x-0.5 gap-y-1">
        {(onSubir || onBajar) && (
          <>
            <button type="button" className={btn} style={{ color: INK_SEC }} onClick={onSubir} disabled={ocupado || !onSubir} aria-label="Subir">▲</button>
            <button type="button" className={btn} style={{ color: INK_SEC }} onClick={onBajar} disabled={ocupado || !onBajar} aria-label="Bajar">▼</button>
          </>
        )}
        <button type="button" className={btn} style={{ color: AZUL }} onClick={onEditar} disabled={ocupado} title={tituloEditar}>Editar</button>
        {onCompletar && (
          <button type="button" className={btn} style={{ color: GOOD, border: `1px solid ${GOOD}` }} onClick={onCompletar} disabled={ocupado}
            title="Sale de la lista desde hoy (las reuniones de días anteriores la siguen mostrando)">✓ Completar</button>
        )}
        {onEliminar && (
          <button type="button" className={btn} style={{ color: CRITICAL }} onClick={onEliminar} disabled={ocupado}
            title="La borra del todo">Eliminar</button>
        )}
      </div>
    </td>
  );
}
