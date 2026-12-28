"use client";

// Una minuta (2026-12-24): verla (resumen, temas, acuerdos, plan de acción, pendientes, participantes y transcripción), editar
// el borrador y publicarlo, volver a generarla, marcar acciones como hechas, copiarla en texto y bajar el documento original.
// Lo que se puede hacer lo dice el servidor en la minuta (puedoEditar, accionesQueMarco), con las reglas de dominio/minutas.ts.
// Una grabación de la app que sigue «grabando» (o que se cortó: se cerró la app, se apagó el teléfono) se termina aquí con lo
// que alcanzó a subir.

import { useState, type ReactNode } from "react";
import Modal from "@/components/Modal";
import { tamanoLegible } from "../../dominio/bitacora";
import { hoyLocal } from "../../dominio/formulas";
import {
  fechaCorta, fechaLarga, LIMITES_MINUTA, minutaComoTexto, type AccionMinuta, type EstadoAccion, type MinutaVista, type ParticipanteMinuta,
} from "../../dominio/minutas";
import { duracionLegible, grabacionInterrumpida } from "../../dominio/minutas-grabacion";
import type { PersonaCorta } from "../celdas";
import { Boton, enviar, estiloControl, Nota, useCarga } from "../comun";
import { EstadoMinutaPill, ORIGEN_MINUTA, ParticipantesEditor, usePersonasPorId } from "./piezas";

/** Una operación de la ruta de minutas: guarda y vuelve a leer la lista (lanza con el mensaje del servidor si falla). */
export type OperarMinuta = (datos: Record<string, unknown>) => Promise<unknown>;

const OTRA = "__otra";
let ultimaClave = 0;
const nuevaClave = () => `k${++ultimaClave}`;

interface AccionBorrador {
  clave: string;
  id: string | null;
  accion: string;
  /** Id de la persona; "" = sin asignar; OTRA = alguien que no está en el directorio (responsableTexto). */
  responsable: string;
  responsableTexto: string;
  fechaCompromiso: string;
  estado: EstadoAccion;
}

interface Borrador {
  titulo: string;
  fechaReunion: string;
  resumen: string;
  temas: { clave: string; tema: string; detalle: string }[];
  acuerdos: { clave: string; texto: string }[];
  pendientes: { clave: string; texto: string }[];
  acciones: AccionBorrador[];
  participantes: ParticipanteMinuta[];
}

function borradorDe(m: MinutaVista): Borrador {
  const c = m.contenido;
  return {
    titulo: m.titulo,
    fechaReunion: m.fechaReunion,
    resumen: c?.resumen ?? "",
    temas: (c?.temas ?? []).map((t) => ({ clave: nuevaClave(), ...t })),
    acuerdos: (c?.acuerdos ?? []).map((texto) => ({ clave: nuevaClave(), texto })),
    pendientes: (c?.pendientes ?? []).map((texto) => ({ clave: nuevaClave(), texto })),
    acciones: m.acciones.map((a) => ({
      clave: nuevaClave(), id: a.id, accion: a.accion,
      responsable: a.responsablePersonaId ?? (a.responsableTexto ? OTRA : ""), responsableTexto: a.responsableTexto ?? "",
      fechaCompromiso: a.fechaCompromiso ?? "", estado: a.estado,
    })),
    participantes: m.participantes,
  };
}

/** Lo que se manda al guardar (el servidor vuelve a validar y limpiar todo). */
function cuerpoDe(minutaId: string, b: Borrador, publicar: boolean) {
  return {
    op: "guardar", minutaId, publicar,
    titulo: b.titulo, fechaReunion: b.fechaReunion, participantes: b.participantes,
    contenido: {
      resumen: b.resumen,
      temas: b.temas.map(({ tema, detalle }) => ({ tema, detalle })),
      acuerdos: b.acuerdos.map((x) => x.texto),
      pendientes: b.pendientes.map((x) => x.texto),
    },
    acciones: b.acciones.map((a) => ({
      id: a.id, accion: a.accion,
      responsablePersonaId: a.responsable && a.responsable !== OTRA ? a.responsable : null,
      responsableTexto: a.responsable === OTRA ? a.responsableTexto : null,
      fechaCompromiso: a.fechaCompromiso || null, estado: a.estado,
    })),
  };
}

const textoError = (e: unknown) => (e instanceof Error ? e.message : "Error");
const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-GT", { dateStyle: "medium", timeStyle: "short" });
const titulo3 = "text-[0.74rem] font-bold uppercase tracking-wide text-[var(--text-muted)]";
const botonIcono = "rounded px-1.5 py-0.5 text-[0.78rem] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-30";

function Seccion({ titulo, children, accion }: { titulo: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <h3 className={titulo3}>{titulo}</h3>
        {accion}
      </div>
      {children}
    </section>
  );
}

const Vacio = ({ children = "—" }: { children?: ReactNode }) => <p className="text-[0.8rem] text-[var(--text-muted)]">{children}</p>;

function Lista({ items }: { items: string[] }) {
  if (!items.length) return <Vacio />;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-[0.84rem] text-[var(--text-primary)]">
      {items.map((t, i) => <li key={i} className="whitespace-pre-wrap">{t}</li>)}
    </ul>
  );
}

/** La transcripción, que se pide solo al abrirla (puede ser larga). */
function Transcripcion({ url, minuta }: { url: string; minuta: MinutaVista }) {
  const [abierta, setAbierta] = useState(false);
  const pedida = abierta && minuta.tieneTranscripcion;
  const { data, error } = useCarga<{ transcripcion: string | null }>(pedida ? `${url}?minuta=${minuta.id}` : "", { enVivo: false });
  const esPdf = !minuta.tieneTranscripcion && minuta.archivo?.tipo === "application/pdf";
  return (
    <Seccion titulo="Transcripción" accion={
      <button type="button" className="text-[0.76rem] text-[var(--accent)] hover:underline" onClick={() => setAbierta((v) => !v)}>
        {abierta ? "Ocultar" : "Ver"}
      </button>
    }>
      {abierta && (esPdf
        ? <Vacio>La transcripción es el PDF original: bájalo con «Bajar original».</Vacio>
        : !minuta.tieneTranscripcion ? <Vacio>Esta minuta no tiene transcripción guardada.</Vacio>
          : error ? <Nota tono="mal">{error}</Nota>
            : !data ? <Vacio>Cargando…</Vacio>
              : (
                <pre className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap rounded-lg border p-3 font-sans text-[0.78rem] text-[var(--text-secondary)]"
                  style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
                  {data.transcripcion || "(vacía)"}
                </pre>
              ))}
    </Seccion>
  );
}

function PlanDeAccion({ m, nombreDe, hoy, marcando, onMarcar }: {
  m: MinutaVista;
  nombreDe(id: string): string | undefined;
  hoy: string;
  marcando: string | null;
  onMarcar(a: AccionMinuta, hecha: boolean): void;
}) {
  if (!m.acciones.length) return <Vacio>Esta minuta no tiene acciones.</Vacio>;
  const publicada = m.estado === "publicada";
  return (
    <ul className="flex flex-col rounded-lg border" style={{ borderColor: "var(--border)" }}>
      {m.acciones.map((a, i) => {
        const hecha = a.estado === "hecha";
        const vencida = !hecha && !!a.fechaCompromiso && a.fechaCompromiso < hoy;
        const marca = m.accionesQueMarco.includes(a.id);
        const responsable = a.responsablePersonaId ? nombreDe(a.responsablePersonaId) ?? a.responsableTexto ?? "—" : a.responsableTexto;
        return (
          <li key={a.id} className={`grid grid-cols-[1.5rem_1fr] items-start gap-x-2 gap-y-0.5 px-3 py-2 sm:grid-cols-[1.5rem_1fr_12rem_8rem] ${i ? "border-t" : ""}`}
            style={{ borderColor: "var(--border-subtle)" }}>
            {publicada ? (
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={hecha} disabled={!marca || marcando === a.id}
                onChange={(e) => onMarcar(a, e.target.checked)} aria-label={`${hecha ? "Regresar a pendiente" : "Marcar como hecha"}: ${a.accion}`}
                title={marca ? (hecha ? "Regresar a pendiente" : "Marcar como hecha") : "Solo su responsable o quien edita la minuta puede marcarla"} />
            ) : <span className="text-center text-[var(--text-muted)]" aria-hidden>•</span>}
            <span className={`text-[0.84rem] ${hecha ? "text-[var(--text-muted)] line-through" : "text-[var(--text-primary)]"}`}>{a.accion}</span>
            <span className="col-start-2 text-[0.78rem] sm:col-start-auto" title={a.responsablePersonaId ? undefined : responsable ? "No está en el directorio" : undefined}
              style={{ color: responsable ? "var(--text-secondary)" : "var(--warn)" }}>
              {responsable ? `${a.responsablePersonaId ? "👤" : "✍️"} ${responsable}` : "Sin asignar"}
            </span>
            <span className="col-start-2 text-[0.78rem] sm:col-start-auto" style={{ color: vencida ? "var(--bad)" : "var(--text-secondary)" }}>
              {a.fechaCompromiso ? `📅 ${fechaCorta(a.fechaCompromiso)}` : "Sin fecha"}{vencida ? " · vencida" : ""}{hecha ? " · hecha" : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Una lista de textos editables (acuerdos, pendientes). */
function ListaEditable({ items, onCambio, placeholder, agregar }: {
  items: { clave: string; texto: string }[];
  onCambio(items: { clave: string; texto: string }[]): void;
  placeholder: string;
  agregar: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((x, i) => (
        <div key={x.clave} className="flex gap-1.5">
          <textarea value={x.texto} rows={2} maxLength={LIMITES_MINUTA.item} placeholder={placeholder}
            onChange={(e) => onCambio(items.map((y) => (y.clave === x.clave ? { ...y, texto: e.target.value } : y)))}
            {...estiloControl} className={`${estiloControl.className} min-w-0 flex-1`} />
          <button type="button" className={botonIcono} aria-label={`Quitar ${placeholder.toLowerCase()} ${i + 1}`} onClick={() => onCambio(items.filter((y) => y.clave !== x.clave))}>✕</button>
        </div>
      ))}
      {items.length < LIMITES_MINUTA.lista && (
        <button type="button" className="w-fit text-[0.78rem] text-[var(--accent)] hover:underline" onClick={() => onCambio([...items, { clave: nuevaClave(), texto: "" }])}>
          ＋ {agregar}
        </button>
      )}
    </div>
  );
}

export default function MinutaModal({ url, minuta: m, personas, onCerrar, operar, onMarcar }: {
  /** /api/tableros/tableros/[id]/minutas */
  url: string;
  minuta: MinutaVista;
  personas: PersonaCorta[];
  onCerrar(): void;
  operar: OperarMinuta;
  onMarcar(accionId: string, hecha: boolean): Promise<void>;
}) {
  const nombreDe = usePersonasPorId(personas);
  const [hoy] = useState(hoyLocal);
  const [borrador, setBorrador] = useState<{ b: Borrador; inicial: string } | null>(null);
  const [ocupado, setOcupado] = useState<null | "guardar" | "publicar" | "regenerar" | "borrar" | "terminar">(null);
  const [abiertaAt] = useState(() => Date.now());
  const [marcando, setMarcando] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);

  const b = borrador?.b ?? null;
  const editando = b !== null;
  const cambiar = (f: (b: Borrador) => Borrador) => setBorrador((x) => (x ? { ...x, b: f(x.b) } : x));
  const huboCambios = !!borrador && JSON.stringify(cuerpoDe(m.id, borrador.b, false)) !== borrador.inicial;

  // Responsables: las personas activas, más las inactivas que ya estén elegidas en alguna acción.
  const elegidas = new Set(b?.acciones.map((a) => a.responsable) ?? []);
  const opciones = editando ? personas.filter((p) => p.activo || elegidas.has(p.id)).sort((x, y) => x.nombre.localeCompare(y.nombre, "es")) : [];

  function cerrar() {
    if (ocupado) return;
    if (huboCambios && !confirm("¿Salir sin guardar los cambios de la minuta?")) return;
    onCerrar();
  }

  function editar() {
    const nuevo = borradorDe(m);
    setFallo(null);
    setBorrador({ b: nuevo, inicial: JSON.stringify(cuerpoDe(m.id, nuevo, false)) });
  }

  async function hacer(que: NonNullable<typeof ocupado>, datos: Record<string, unknown>): Promise<boolean> {
    setFallo(null);
    setOcupado(que);
    try {
      await operar(datos);
      return true;
    } catch (e) {
      setFallo(textoError(e));
      return false;
    } finally {
      setOcupado(null);
    }
  }

  async function guardar(publicar: boolean) {
    const datos = cuerpoDe(m.id, b ?? borradorDe(m), publicar);
    if (!datos.titulo.trim()) { setFallo("La minuta necesita un título"); return; }
    if (publicar && !confirm("¿Publicar la minuta? A partir de ahora la ve todo el que ve el tablero, y cada responsable puede marcar sus acciones como hechas.")) return;
    if (await hacer(publicar ? "publicar" : "guardar", datos)) setBorrador(null);
  }

  async function regenerar() {
    if (m.estado === "borrador" && !confirm("Se le vuelve a pedir la minuta a Gemini y se reemplaza lo que tiene ahora (también lo que hayas editado). ¿Seguir?")) return;
    if (await hacer("regenerar", { op: "regenerar", minutaId: m.id })) setBorrador(null);
  }

  async function borrar() {
    const queSeBorra = m.origen === "grabacion" ? "su plan de acción y su transcripción (y lo grabado)" : "su plan de acción, su transcripción y el archivo original";
    if (!confirm(`¿Eliminar la minuta «${m.titulo}»? Se borran también ${queSeBorra}.`)) return;
    if (await hacer("borrar", { op: "borrar", minutaId: m.id })) onCerrar();
  }

  /** Una grabación que quedó abierta: se termina con las partes que ya subieron (título, fecha y participantes, los que tiene). */
  async function terminarGrabacion() {
    const n = m.partes?.total ?? 0;
    if (!confirm(`Si todavía se está grabando en otro teléfono o pestaña, termínala desde ahí. ¿Terminar ahora con ${n === 1 ? "la parte que ya subió" : `las ${n} partes que ya subieron`} y generar la minuta?`)) return;
    await hacer("terminar", { op: "grabacion.terminar", minutaId: m.id });
  }

  async function marcar(a: AccionMinuta, hecha: boolean) {
    setFallo(null);
    setMarcando(a.id);
    try { await onMarcar(a.id, hecha); } catch (e) { setFallo(textoError(e)); } finally { setMarcando(null); }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(minutaComoTexto(m, nombreDe));
      setCopiada(true);
      setTimeout(() => setCopiada(false), 1800);
    } catch { setFallo("El navegador no dejó copiar al portapapeles"); }
  }

  async function bajarOriginal() {
    setFallo(null);
    try {
      const { url: firmada } = await enviar<{ url: string }>(url, "POST", { op: "descargar", minutaId: m.id }, { actividad: "carga" });
      window.open(firmada, "_blank", "noopener");
    } catch (e) { setFallo(textoError(e)); }
  }

  const lista = m.estado === "borrador" || m.estado === "publicada";
  const origen = ORIGEN_MINUTA[m.origen];
  const partes = m.partes;
  const interrumpida = m.estado === "grabando" && grabacionInterrumpida(partes?.ultimaAt ?? null, m.creadoAt, abiertaAt);
  const minutosSinParte = partes?.ultimaAt ? Math.max(0, Math.floor((abiertaAt - Date.parse(partes.ultimaAt)) / 60_000)) : null;

  return (
    <Modal open onClose={cerrar} width={920} label={`Minuta: ${m.titulo}`}>
      {/* Encabezado */}
      <div className="flex shrink-0 flex-col gap-1.5 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        {editando ? (
          <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
            <input value={b.titulo} maxLength={LIMITES_MINUTA.titulo} onChange={(e) => cambiar((x) => ({ ...x, titulo: e.target.value }))} aria-label="Título de la reunión"
              {...estiloControl} className={`${estiloControl.className} py-1.5 text-[0.95rem] font-semibold`} />
            <input type="date" value={b.fechaReunion} max={hoy} onChange={(e) => cambiar((x) => ({ ...x, fechaReunion: e.target.value }))} aria-label="Fecha de la reunión"
              {...estiloControl} className={`${estiloControl.className} py-1.5`} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[1.05rem] font-bold text-[var(--text-primary)]">{m.titulo}</h2>
            <EstadoMinutaPill estado={m.estado} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.76rem] text-[var(--text-muted)]">
          {!editando && <span className="capitalize">{fechaLarga(m.fechaReunion)}</span>}
          <span>
            {origen.icono} {origen.texto}{m.archivo ? `: ${m.archivo.nombre}` : ""}{m.archivo?.tamano ? ` (${tamanoLegible(m.archivo.tamano)})` : ""}
            {partes?.total ? ` · ${duracionLegible(partes.segundos)} en ${partes.total} ${partes.total === 1 ? "parte" : "partes"}` : ""}
          </span>
          {m.archivo?.disponible && <button type="button" className="text-[var(--accent)] hover:underline" onClick={() => void bajarOriginal()}>⬇ Bajar original</button>}
          {m.archivo && !m.archivo.disponible && m.origen === "audio" && <span>(el audio se borró al terminar; queda su transcripción)</span>}
        </div>
        <div className="text-[0.72rem] text-[var(--text-muted)]">
          {m.origen === "grabacion" ? "Grabada" : "Subida"} por {m.creadoNombre || "—"} el {fechaHora(m.creadoAt)}
          {m.editadoNombre && m.editadoAt ? ` · editada por ${m.editadoNombre} el ${fechaHora(m.editadoAt)}` : ""}
          {m.publicadoNombre && m.publicadoAt ? ` · publicada por ${m.publicadoNombre} el ${fechaHora(m.publicadoAt)}` : ""}
        </div>
      </div>

      {/* Cuerpo */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
        {m.estado === "grabando" && (interrumpida ? (
          <Nota tono="mal">
            ⚠ La grabación se interrumpió: {partes?.total ? `la última parte llegó hace ${minutosSinParte ?? "—"} min` : "no llegó ninguna parte"}
            (¿se cerró la app o se apagó el teléfono?). {partes?.total ? "Termínala con lo grabado para generar la minuta, o elimínala." : "Elimínala."}
          </Nota>
        ) : (
          <Nota>
            🎤 Esta reunión se está grabando en la app{partes?.total ? ` (${partes.total} ${partes.total === 1 ? "parte subida" : "partes subidas"}, ${duracionLegible(partes.segundos)})` : ""}.
            Si la grabación se cortó (se cerró la app o se apagó el teléfono), termínala con lo grabado: la minuta se arma con las partes que alcanzaron a subir.
          </Nota>
        ))}
        {m.estado === "procesando" && (
          <Nota>
            {m.origen === "grabacion"
              ? `⏳ Gemini está transcribiendo lo que falta y armando la minuta${partes && partes.listas < partes.total ? ` (${partes.listas} de ${partes.total} partes transcritas)` : ""}. Suele tardar uno o dos minutos. `
              : "⏳ Gemini está armando la minuta. Con un Word suele tardar menos de un minuto; con un audio largo, hasta 4 o 5. "}
            Puedes cerrar esta ventana: la minuta aparece sola cuando termine.
          </Nota>
        )}
        {m.estado === "error" && <Nota tono="mal">{m.error || "No se pudo procesar la llamada."}</Nota>}
        {m.estado === "borrador" && !editando && m.puedoEditar && (
          <Nota>
            <strong>Borrador:</strong> solo lo ven quienes pueden editarlo. Revisa sobre todo los responsables y las fechas (la IA puede equivocarse) y
            publícalo para que lo vea todo el tablero.
          </Nota>
        )}
        {fallo && <Nota tono="mal">{fallo}</Nota>}

        {lista && !editando && (
          <>
            <Seccion titulo="Resumen">
              {m.contenido?.resumen
                ? <p className="whitespace-pre-wrap text-[0.86rem] leading-relaxed text-[var(--text-primary)]">{m.contenido.resumen}</p>
                : <Vacio />}
            </Seccion>
            <Seccion titulo="Temas tratados">
              {m.contenido?.temas.length ? (
                <ul className="flex flex-col gap-2">
                  {m.contenido.temas.map((t, i) => (
                    <li key={i} className="text-[0.84rem]">
                      <span className="font-semibold text-[var(--text-primary)]">{t.tema}</span>
                      {t.detalle && <p className="whitespace-pre-wrap text-[var(--text-secondary)]">{t.detalle}</p>}
                    </li>
                  ))}
                </ul>
              ) : <Vacio />}
            </Seccion>
            <Seccion titulo="Acuerdos y decisiones"><Lista items={m.contenido?.acuerdos ?? []} /></Seccion>
            <Seccion titulo={`Plan de acción${m.acciones.length ? ` (${m.acciones.filter((a) => a.estado === "hecha").length}/${m.acciones.length} hechas)` : ""}`}>
              <PlanDeAccion m={m} nombreDe={nombreDe} hoy={hoy} marcando={marcando} onMarcar={(a, h) => void marcar(a, h)} />
            </Seccion>
            <Seccion titulo="Pendientes y riesgos"><Lista items={m.contenido?.pendientes ?? []} /></Seccion>
            <Seccion titulo="Participantes">
              {m.participantes.length ? <ParticipantesEditor valor={m.participantes} personas={personas} onCambio={() => {}} disabled /> : <Vacio />}
            </Seccion>
            <Transcripcion url={url} minuta={m} />
            <p className="text-[0.7rem] text-[var(--text-muted)]">
              ✨ Generada con IA{m.modelo ? ` (${m.modelo})` : ""} a partir de la llamada. Puede tener errores: lo que diga la minuta publicada es lo que cuenta.
            </p>
          </>
        )}

        {editando && (
          <>
            <Seccion titulo="Resumen">
              <textarea value={b.resumen} rows={5} maxLength={LIMITES_MINUTA.resumen} onChange={(e) => cambiar((x) => ({ ...x, resumen: e.target.value }))}
                aria-label="Resumen" {...estiloControl} className={`${estiloControl.className} w-full`} />
            </Seccion>
            <Seccion titulo="Temas tratados">
              <div className="flex flex-col gap-2">
                {b.temas.map((t, i) => (
                  <div key={t.clave} className="flex gap-1.5 rounded-lg border p-2" style={{ borderColor: "var(--border)" }}>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <input value={t.tema} maxLength={LIMITES_MINUTA.tema} placeholder="Tema" aria-label={`Tema ${i + 1}`}
                        onChange={(e) => cambiar((x) => ({ ...x, temas: x.temas.map((y) => (y.clave === t.clave ? { ...y, tema: e.target.value } : y)) }))}
                        {...estiloControl} className={`${estiloControl.className} py-1.5 font-semibold`} />
                      <textarea value={t.detalle} rows={2} maxLength={LIMITES_MINUTA.detalle} placeholder="Qué se dijo" aria-label={`Detalle del tema ${i + 1}`}
                        onChange={(e) => cambiar((x) => ({ ...x, temas: x.temas.map((y) => (y.clave === t.clave ? { ...y, detalle: e.target.value } : y)) }))}
                        {...estiloControl} />
                    </div>
                    <button type="button" className={botonIcono} aria-label={`Quitar el tema ${i + 1}`}
                      onClick={() => cambiar((x) => ({ ...x, temas: x.temas.filter((y) => y.clave !== t.clave) }))}>✕</button>
                  </div>
                ))}
                {b.temas.length < LIMITES_MINUTA.temas && (
                  <button type="button" className="w-fit text-[0.78rem] text-[var(--accent)] hover:underline"
                    onClick={() => cambiar((x) => ({ ...x, temas: [...x.temas, { clave: nuevaClave(), tema: "", detalle: "" }] }))}>＋ Agregar tema</button>
                )}
              </div>
            </Seccion>
            <Seccion titulo="Acuerdos y decisiones">
              <ListaEditable items={b.acuerdos} onCambio={(acuerdos) => cambiar((x) => ({ ...x, acuerdos }))} placeholder="Acuerdo" agregar="Agregar acuerdo" />
            </Seccion>
            <Seccion titulo="Plan de acción">
              <div className="flex flex-col gap-2">
                {b.acciones.map((a, i) => {
                  const poner = (cambio: Partial<AccionBorrador>) => cambiar((x) => ({ ...x, acciones: x.acciones.map((y) => (y.clave === a.clave ? { ...y, ...cambio } : y)) }));
                  const mover = (d: -1 | 1) => cambiar((x) => {
                    const l = [...x.acciones];
                    [l[i], l[i + d]] = [l[i + d], l[i]];
                    return { ...x, acciones: l };
                  });
                  return (
                    <div key={a.clave} className="flex flex-col gap-1.5 rounded-lg border p-2" style={{ borderColor: "var(--border)" }}>
                      <div className="flex gap-1.5">
                        <textarea value={a.accion} rows={2} maxLength={LIMITES_MINUTA.item} placeholder="Qué hay que hacer" aria-label={`Acción ${i + 1}`}
                          onChange={(e) => poner({ accion: e.target.value })} {...estiloControl} className={`${estiloControl.className} min-w-0 flex-1`} />
                        <div className="flex flex-col">
                          <button type="button" className={botonIcono} disabled={i === 0} onClick={() => mover(-1)} aria-label={`Subir la acción ${i + 1}`} title="Subir">↑</button>
                          <button type="button" className={botonIcono} disabled={i === b.acciones.length - 1} onClick={() => mover(1)} aria-label={`Bajar la acción ${i + 1}`} title="Bajar">↓</button>
                          <button type="button" className={botonIcono} aria-label={`Quitar la acción ${i + 1}`} title="Quitar"
                            onClick={() => cambiar((x) => ({ ...x, acciones: x.acciones.filter((y) => y.clave !== a.clave) }))}>✕</button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select value={a.responsable} onChange={(e) => poner({ responsable: e.target.value })} aria-label={`Responsable de la acción ${i + 1}`}
                          {...estiloControl} className={`${estiloControl.className} max-w-full py-1.5`}>
                          <option value="">Sin asignar</option>
                          {opciones.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.activo ? "" : " (inactivo)"}</option>)}
                          <option value={OTRA}>Otra persona (escribir el nombre)…</option>
                        </select>
                        {a.responsable === OTRA && (
                          <input value={a.responsableTexto} maxLength={LIMITES_MINUTA.nombre} placeholder="Nombre" aria-label={`Nombre del responsable de la acción ${i + 1}`}
                            onChange={(e) => poner({ responsableTexto: e.target.value })} {...estiloControl} className={`${estiloControl.className} w-44 py-1.5`} />
                        )}
                        <input type="date" value={a.fechaCompromiso} onChange={(e) => poner({ fechaCompromiso: e.target.value })} aria-label={`Fecha compromiso de la acción ${i + 1}`}
                          {...estiloControl} className={`${estiloControl.className} py-1.5`} />
                        {m.estado === "publicada" && (
                          <label className="flex items-center gap-1 text-[0.78rem] text-[var(--text-secondary)]">
                            <input type="checkbox" className="accent-[var(--accent)]" checked={a.estado === "hecha"} onChange={(e) => poner({ estado: e.target.checked ? "hecha" : "pendiente" })} />
                            Hecha
                          </label>
                        )}
                      </div>
                      {a.responsable === OTRA && a.responsableTexto.trim() && (
                        <span className="text-[0.72rem]" style={{ color: "var(--warn)" }}>
                          «{a.responsableTexto.trim()}» no está en el directorio: si es de la empresa, elígelo de la lista (así puede marcar su acción).
                        </span>
                      )}
                    </div>
                  );
                })}
                {b.acciones.length < LIMITES_MINUTA.acciones && (
                  <button type="button" className="w-fit text-[0.78rem] text-[var(--accent)] hover:underline"
                    onClick={() => cambiar((x) => ({
                      ...x,
                      acciones: [...x.acciones, { clave: nuevaClave(), id: null, accion: "", responsable: "", responsableTexto: "", fechaCompromiso: "", estado: "pendiente" }],
                    }))}>＋ Agregar acción</button>
                )}
              </div>
            </Seccion>
            <Seccion titulo="Pendientes y riesgos">
              <ListaEditable items={b.pendientes} onCambio={(pendientes) => cambiar((x) => ({ ...x, pendientes }))} placeholder="Pendiente o riesgo" agregar="Agregar pendiente o riesgo" />
            </Seccion>
            <Seccion titulo="Participantes">
              <ParticipantesEditor valor={b.participantes} personas={personas} onCambio={(participantes) => cambiar((x) => ({ ...x, participantes }))} />
            </Seccion>
          </>
        )}
      </div>

      {/* Botones */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        {editando ? (
          <>
            <Boton type="button" onClick={() => { if (!huboCambios || confirm("¿Descartar los cambios?")) setBorrador(null); }} disabled={!!ocupado}>Cancelar</Boton>
            <span className="flex-1" />
            <Boton type="button" onClick={() => void guardar(false)} disabled={!!ocupado}>
              {ocupado === "guardar" ? "Guardando…" : m.estado === "borrador" ? "Guardar borrador" : "Guardar cambios"}
            </Boton>
            {m.estado === "borrador" && (
              <Boton type="button" primario onClick={() => void guardar(true)} disabled={!!ocupado}>{ocupado === "publicar" ? "Publicando…" : "Guardar y publicar"}</Boton>
            )}
          </>
        ) : (
          <>
            {m.puedoEditar && <Boton type="button" onClick={() => void borrar()} disabled={!!ocupado}>{ocupado === "borrar" ? "Eliminando…" : "Eliminar"}</Boton>}
            {m.puedoEditar && m.estado === "grabando" && !!partes?.total && (
              <Boton type="button" primario={interrumpida} onClick={() => void terminarGrabacion()} disabled={!!ocupado}>
                {ocupado === "terminar" ? "Enviando…" : "Terminar con lo grabado"}
              </Boton>
            )}
            {m.puedoEditar && (m.estado === "borrador" || m.estado === "error") && (
              <Boton type="button" onClick={() => void regenerar()} disabled={!!ocupado}>
                {ocupado === "regenerar" ? "Enviando…" : m.estado === "error" ? "Volver a intentar" : "Volver a generar"}
              </Boton>
            )}
            <span className="flex-1" />
            {lista && <Boton type="button" onClick={() => void copiar()}>{copiada ? "✓ Copiada" : "Copiar texto"}</Boton>}
            {lista && m.puedoEditar && <Boton type="button" onClick={editar} disabled={!!ocupado}>Editar</Boton>}
            {m.estado === "borrador" && m.puedoEditar && (
              <Boton type="button" primario onClick={() => void guardar(true)} disabled={!!ocupado}>{ocupado === "publicar" ? "Publicando…" : "Publicar"}</Boton>
            )}
            <Boton type="button" onClick={cerrar} disabled={!!ocupado}>Cerrar</Boton>
          </>
        )}
      </div>
    </Modal>
  );
}
