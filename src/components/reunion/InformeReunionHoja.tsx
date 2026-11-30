"use client";

// Hoja del informe de la Reunión Diaria PMO — el mismo formato del Excel/PDF de la reunión: Buenas noticias,
// Indicadores críticos, Prioridades, Atascos y Necesito ayuda. Es una hoja "de papel": colores LITERALES (no
// del tema) para que en pantalla, impresa y en PDF se vea igual con tema claro u oscuro (como el Status
// Ejecutivo, ver lib/reportTheme.ts). Con `edicion` aparecen los controles para escribir (no se imprimen).

import type { ReactNode } from "react";
import { CRITICAL, GOOD, INK, INK_MUTED, INK_SEC, WARNING } from "@/lib/reportTheme";
import {
  ESTADO_INDICADOR_TXT, fmtDiaMesAnio, iniciales,
  type AyudaFila, type EstadoIndicador, type InformeReunion, type TipoItem,
} from "@/lib/reunionDiaria";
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

const COLOR_AYUDA: Record<AyudaFila["estado"], string> = { Abierto: CRITICAL, "En curso": AZUL };

export interface EdicionInforme {
  /** Campo de «Quien lo informa» (en pantalla; impreso va el texto). */
  informa: ReactNode;
  /** Editor de Buenas noticias (en pantalla; impreso va el texto). */
  buenasNoticias: ReactNode;
  onAgregar: (tipo: TipoItem) => void;
  onEditar: (tipo: TipoItem, id: string) => void;
  /** Sale de la lista desde hoy; queda en el historial de completados. */
  onCompletar: (tipo: TipoItem, id: string) => void;
  /** La borra del todo (pide confirmación la página). */
  onEliminar: (tipo: TipoItem, id: string) => void;
  onMover: (id: string, direccion: -1 | 1) => void;
  ocupado: boolean;
}

export default function InformeReunionHoja({ informe, edicion, pie }: { informe: InformeReunion; edicion?: EdicionInforme; pie?: string }) {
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
              <span className="hidden print:inline">{informe.informa || "—"}</span>
            </>
          ) : <span>{informe.informa || "—"}</span>}
        </div>
      </div>

      {/* Buenas noticias */}
      <Barra>Buenas noticias</Barra>
      <div className="mb-5 px-3 py-2.5" style={{ background: VERDE_SUAVE, border: `1px solid ${LINEA}`, borderTop: 0, minHeight: 56 }}>
        {informe.buenasNoticiasDa && (
          <div className="mb-1" style={{ fontSize: 11, color: INK_SEC }}>Hoy las da: <b style={{ color: INK }}>{informe.buenasNoticiasDa}</b></div>
        )}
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
          { label: "Indicador", w: "24%" }, { label: "Sentido", w: "6%", center: true }, { label: "Meta", w: "7%", right: true },
          { label: "Actual", w: "9%", right: true }, { label: "Estado", w: "13%" }, { label: "Detalle" },
        ]}
      >
        {informe.indicadores.map((f) => (
          <tr key={f.clave}>
            <Td>{f.nombre}</Td>
            <Td center>{f.sentido}</Td>
            <Td right>{f.meta}</Td>
            <Td right><b>{f.actual}</b></Td>
            <Td>
              {f.estado ? (
                <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: COLOR_ESTADO[f.estado] }}>
                  <span aria-hidden style={{ fontSize: 13 }}>●</span>{ESTADO_INDICADOR_TXT[f.estado]}
                </span>
              ) : <span style={{ color: INK_MUTED }}>—</span>}
            </Td>
            <Td muted>{f.detalle}</Td>
          </tr>
        ))}
      </Tabla>

      {/* Prioridades */}
      <Tabla
        titulo="Prioridades"
        columnas={[
          { label: "Proyecto / Prioridad", w: "22%" }, { label: "Owner", w: "6%", center: true }, { label: "Estado", w: "9%" },
          { label: "% Avance", w: "7%", right: true }, { label: "Próximo hito", w: "18%" }, { label: "Detalle / Próximo paso" },
        ]}
        conAcciones={!!edicion}
        onAgregar={edicion && (() => edicion.onAgregar("prioridad"))}
        textoAgregar="Agregar prioridad"
        vacio={informe.prioridades.length === 0 ? "Sin prioridades registradas." : null}
        ocupado={edicion?.ocupado}
      >
        {informe.prioridades.map((p, i) => (
          <tr key={p.id}>
            <Td><b>{p.titulo}</b></Td>
            <Td center title={p.owner}>{iniciales(p.owner)}</Td>
            <Td>
              <span className="font-semibold" style={{ color: colorEstadoTexto(p.estado) }}>{p.estado}</span>
              {p.automatica && <Marca title="Estado, % Avance y Próximo hito salen de los datos del proyecto/PML enlazado">auto</Marca>}
              {p.enlaceRoto && <Marca color={CRITICAL} title="El proyecto/PML enlazado ya no aparece (cerrado, On Hold o borrado): se muestran los datos escritos a mano">sin enlace</Marca>}
            </Td>
            <Td right>{p.avance === null ? "" : `${p.avance}%`}</Td>
            <Td>{p.proximoHito}</Td>
            <Td><TextoLibre texto={p.detalle} /></Td>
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
          { label: "Atasco", w: "25%" }, { label: "Proyecto", w: "10%" }, { label: "Owner", w: "6%", center: true },
          { label: "Desde", w: "9%" }, { label: "Días", w: "6%", right: true }, { label: "Acción / Escalamiento" },
        ]}
        conAcciones={!!edicion}
        onAgregar={edicion && (() => edicion.onAgregar("atasco"))}
        textoAgregar="Agregar atasco"
        vacio={informe.atascos.length === 0 ? "Sin atascos." : null}
        ocupado={edicion?.ocupado}
      >
        {informe.atascos.map((a) => (
          <tr key={a.id}>
            <Td>
              {a.atasco}
              {a.origen === "auto" && <Marca title="Sale del Radar de Atascos (entregables de Fase 3 atrasados) y desaparece solo cuando el entregable se pone al día. El motivo y el responsable se documentan en Causas de atraso, en el Status Ejecutivo del proyecto">auto</Marca>}
            </Td>
            <Td>{a.proyecto}</Td>
            <Td center title={a.owner}>{iniciales(a.owner)}</Td>
            <Td>{a.desde}</Td>
            <Td right><b style={{ color: a.dias === null ? undefined : a.dias > 10 ? CRITICAL : a.dias > 0 ? WARNING : undefined }}>{a.dias ?? ""}</b></Td>
            <Td><TextoLibre texto={a.accion} /></Td>
            {edicion && (a.origen === "manual" ? (
              <Acciones
                ocupado={edicion.ocupado}
                onEditar={() => edicion.onEditar("atasco", a.id)}
                onCompletar={() => edicion.onCompletar("atasco", a.id)}
                onEliminar={() => edicion.onEliminar("atasco", a.id)}
              />
            ) : <td className="print:hidden" style={{ borderBottom: `1px solid ${LINEA}` }} />)}
          </tr>
        ))}
      </Tabla>

      {/* Necesito ayuda */}
      <Tabla
        titulo="Necesito ayuda"
        columnas={[
          { label: "Solicitud", w: "27%" }, { label: "Proceso", w: "8%" }, { label: "Responsable", w: "9%", center: true },
          { label: "Fecha compromiso", w: "10%" }, { label: "Estado", w: "8%" }, { label: "Comentario" },
        ]}
        conAcciones={!!edicion}
        onAgregar={edicion && (() => edicion.onAgregar("ayuda"))}
        textoAgregar="Agregar solicitud"
        vacio={informe.ayuda.length === 0 ? "Sin solicitudes de ayuda." : null}
        ocupado={edicion?.ocupado}
      >
        {informe.ayuda.map((h) => (
          <tr key={h.id}>
            <Td><TextoLibre texto={h.solicitud} /></Td>
            <Td>{h.proceso}</Td>
            <Td center title={h.responsable}>{iniciales(h.responsable)}</Td>
            <Td><span style={h.vencida ? { color: CRITICAL, fontWeight: 700 } : undefined}>{h.fechaCompromiso}</span></Td>
            <Td><span className="font-semibold" style={{ color: COLOR_AYUDA[h.estado] }}>{h.estado}</span></Td>
            <Td><TextoLibre texto={h.comentario} /></Td>
            {edicion && (
              <Acciones
                ocupado={edicion.ocupado}
                onEditar={() => edicion.onEditar("ayuda", h.id)}
                onCompletar={() => edicion.onCompletar("ayuda", h.id)}
                onEliminar={() => edicion.onEliminar("ayuda", h.id)}
              />
            )}
          </tr>
        ))}
      </Tabla>

      {/* Cerrado desde el día hábil anterior: hitos y entregables de los proyectos que pasaron a Done */}
      <Tabla
        titulo={`Cerrado desde el día hábil anterior${informe.cerradosDesde ? ` · ${informe.cerradosDesde}` : ""}`}
        columnas={[
          { label: "Proyecto", w: "12%" }, { label: "Hito / Entregable", w: "58%" }, { label: "Owner", w: "10%", center: true },
          { label: "Fecha de cierre" },
        ]}
        vacio={(informe.cerradosRecientes ?? []).length === 0 ? "No se cerraron hitos ni entregables desde el día hábil anterior." : null}
      >
        {(informe.cerradosRecientes ?? []).map((l) => (
          <tr key={l.id}>
            <Td><b>{l.proyecto}</b></Td>
            <Td><span style={{ color: GOOD, fontWeight: 700 }}>✓</span> {l.nombre}</Td>
            <Td center title={l.owner}>{iniciales(l.owner)}</Td>
            <Td>{l.fecha}</Td>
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

function Barra({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 py-1 text-center uppercase" style={{ background: BARRA, color: "#ffffff", fontWeight: 800, fontSize: 12, letterSpacing: 0.6 }}>
      {children}
    </div>
  );
}

interface Columna { label: string; w?: string; center?: boolean; right?: boolean }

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

function Td({ children, center, right, muted, title }: { children?: ReactNode; center?: boolean; right?: boolean; muted?: boolean; title?: string }) {
  return (
    <td className="px-2 py-1.5 align-top" title={title}
      style={{ border: `1px solid ${LINEA}`, textAlign: center ? "center" : right ? "right" : "left", color: muted ? INK_SEC : undefined, overflowWrap: "anywhere" }}>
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

function Acciones({ onSubir, onBajar, onEditar, onCompletar, onEliminar, ocupado }: {
  onSubir?: () => void; onBajar?: () => void; onEditar: () => void; onCompletar: () => void; onEliminar: () => void; ocupado: boolean;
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
        <button type="button" className={btn} style={{ color: AZUL }} onClick={onEditar} disabled={ocupado}>Editar</button>
        <button type="button" className={btn} style={{ color: GOOD, border: `1px solid ${GOOD}` }} onClick={onCompletar} disabled={ocupado}
          title="Sale de la lista desde hoy y queda en el historial de completados (con los días que estuvo)">✓ Completar</button>
        <button type="button" className={btn} style={{ color: CRITICAL }} onClick={onEliminar} disabled={ocupado}
          title="La borra del todo: no queda en el historial">Eliminar</button>
      </div>
    </td>
  );
}
