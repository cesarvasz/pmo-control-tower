"use client";

// Subir una llamada (2026-12-24): el archivo (el Word de la transcripción de Meet, un PDF, un texto, subtítulos o el audio) o
// el texto pegado, con su título, la fecha y, si se quiere, quiénes estuvieron. El archivo sube directo a Storage con una URL
// firmada (Vercel no deja pasar más de 4,5 MB); luego la minuta se crea «procesando» y Gemini la arma en segundo plano.
// 2026-12-28: tercera pestaña «Grabar» (GrabarReunion.tsx), para reuniones presenciales grabadas desde el teléfono.

import { useRef, useState, type DragEvent } from "react";
import Modal from "@/components/Modal";
import { conActividad } from "@/lib/actividad";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { tamanoLegible } from "../../dominio/bitacora";
import { hoyLocal } from "../../dominio/formulas";
import {
  ACEPTA_ARCHIVO_MINUTA, fechaDeArchivo, LIMITES_MINUTA, MAX_TEXTO_MINUTA, motivoRechazoArchivo, tipoArchivoMinuta, tituloDeArchivo,
  type ParticipanteMinuta,
} from "../../dominio/minutas";
import type { PersonaCorta } from "../celdas";
import { Boton, enviar, estiloControl, Nota } from "../comun";
import { puedeGrabar } from "./grabadora";
import GrabarReunion from "./GrabarReunion";
import { ParticipantesEditor } from "./piezas";

export type ModoSubida = "archivo" | "texto" | "grabar";

const etiqueta = "mb-1 block text-[0.76rem] font-semibold text-[var(--text-secondary)]";

export default function SubirLlamadaModal({ url, personas, modoInicial = "archivo", onCerrar, onCreada }: {
  /** /api/tableros/tableros/[id]/minutas */
  url: string;
  personas: PersonaCorta[];
  modoInicial?: ModoSubida;
  onCerrar(): void;
  onCreada(minutaId: string): void;
}) {
  /** El navegador puede grabar (MediaRecorder y micrófono). */
  const [grabable] = useState(puedeGrabar);
  const [modo, setModo] = useState<ModoSubida>(modoInicial === "grabar" && !grabable ? "archivo" : modoInicial);
  /** Hay una grabación en curso o por subir: la ventana no se cierra con la ✕ ni con Esc. */
  const [grabacionActiva, setGrabacionActiva] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [texto, setTexto] = useState("");
  const [titulo, setTitulo] = useState("");
  /** Lo que se sugirió del nombre del archivo: si el usuario no lo cambió, otro archivo lo reemplaza. */
  const [sugerido, setSugerido] = useState({ titulo: "", fecha: "" });
  const [hoy] = useState(hoyLocal);
  const [fecha, setFecha] = useState(hoy);
  const [participantes, setParticipantes] = useState<ParticipanteMinuta[]>([]);
  const [paso, setPaso] = useState<null | "subiendo" | "creando">(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const ocupado = paso !== null;

  function elegir(f: File | null | undefined) {
    if (entrada.current) entrada.current.value = "";
    if (!f) return;
    const motivo = motivoRechazoArchivo(f.name, f.size);
    if (motivo) { setFallo(motivo); return; }
    setFallo(null);
    setArchivo(f);
    // El título y la fecha salen del nombre que pone Meet, salvo que el usuario ya los haya cambiado.
    const t = tituloDeArchivo(f.name);
    const d = fechaDeArchivo(f.name);
    if (!titulo.trim() || titulo === sugerido.titulo) setTitulo(t);
    if (d && (fecha === hoy || fecha === sugerido.fecha)) setFecha(d);
    setSugerido({ titulo: t, fecha: d ?? "" });
  }

  function soltar(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setEncima(false);
    if (!ocupado) elegir(e.dataTransfer.files?.[0]);
  }

  const listo = !!titulo.trim() && !!fecha && (modo === "archivo" ? !!archivo : !!texto.trim()) && !ocupado;

  async function subir() {
    if (!listo) return;
    setFallo(null);
    const comun = { titulo, fechaReunion: fecha, participantes };
    try {
      const minutaId = await conActividad("guardado", async () => {
        if (modo === "texto") {
          setPaso("creando");
          return (await enviar<{ minutaId: string }>(url, "POST", { op: "crear", ...comun, texto })).minutaId;
        }
        const f = archivo!;
        setPaso("subiendo");
        const p = await enviar<{ minutaId: string; ruta: string; token: string }>(url, "POST", { op: "preparar", nombre: f.name, tamano: f.size });
        const r = await getSupabaseBrowser().storage.from("tableros")
          .uploadToSignedUrl(p.ruta, p.token, f, { contentType: f.type || tipoArchivoMinuta(f.name)?.mime || undefined });
        if (r.error) throw new Error(`No se pudo subir el archivo: ${r.error.message}`);
        setPaso("creando");
        return (await enviar<{ minutaId: string }>(url, "POST", {
          op: "crear", ...comun, minutaId: p.minutaId, ruta: p.ruta, nombre: f.name, tamano: f.size,
        })).minutaId;
      });
      onCreada(minutaId);
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "No se pudo subir la llamada");
      setPaso(null);
    }
  }

  const tipo = archivo ? tipoArchivoMinuta(archivo.name) : null;
  const grabar = modo === "grabar";
  const pestanas: [ModoSubida, string][] = [["archivo", "Archivo"], ["texto", "Pegar texto"], ...(grabable ? [["grabar", "🎙 Grabar"] as [ModoSubida, string]] : [])];

  return (
    <Modal open onClose={() => { if (!ocupado && !grabacionActiva) onCerrar(); }} width={640} label={grabar ? "Grabar una reunión" : "Subir una llamada"}>
      <div className="flex shrink-0 flex-col gap-3 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <div>
          <h2 className="text-[1.05rem] font-bold text-[var(--text-primary)]">{grabar ? "Grabar una reunión" : "Subir una llamada"}</h2>
          <p className="mt-0.5 text-[0.8rem] text-[var(--text-muted)]">
            {grabar
              ? "Graba una reunión presencial con el micrófono del teléfono (o de la computadora): Gemini la va transcribiendo mientras se graba y al terminar arma la minuta."
              : "Gemini lee la transcripción (o escucha el audio) y arma el resumen, los acuerdos, el plan de acción con responsables y los pendientes."}
          </p>
        </div>
        <div className="flex w-fit rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Cómo llega la llamada">
          {pestanas.map(([clave, nombre]) => (
            <button key={clave} type="button" role="tab" aria-selected={modo === clave} disabled={ocupado || grabacionActiva}
              onClick={() => { setModo(clave); setFallo(null); }}
              className="rounded-md px-3 py-1 text-[0.8rem] font-bold disabled:cursor-not-allowed"
              style={modo === clave ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}>
              {nombre}
            </button>
          ))}
        </div>
      </div>

      {grabar ? (
        <GrabarReunion url={url} personas={personas} onCerrar={onCerrar} onCreada={onCreada} onActiva={setGrabacionActiva} />
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            {modo === "archivo" ? (
              <div
                onDragOver={(e) => { e.preventDefault(); if (!ocupado) setEncima(true); }} onDragLeave={() => setEncima(false)} onDrop={soltar}
                className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center"
                style={{ borderColor: encima ? "var(--accent)" : "var(--border)", background: encima ? "var(--bg-accent-soft)" : "var(--bg-base)" }}
              >
                <input ref={entrada} type="file" accept={ACEPTA_ARCHIVO_MINUTA} hidden onChange={(e) => elegir(e.target.files?.[0])} />
                {archivo ? (
                  <div className="flex flex-wrap items-center justify-center gap-2 text-[0.84rem] text-[var(--text-primary)]">
                    <span>{tipo?.origen === "audio" ? "🎙" : "📄"}</span>
                    <span className="break-all font-semibold">{archivo.name}</span>
                    <span className="text-[var(--text-muted)]">{tamanoLegible(archivo.size)}</span>
                    {!ocupado && <button type="button" className="text-[0.78rem] text-[var(--accent)] hover:underline" onClick={() => entrada.current?.click()}>Cambiar</button>}
                  </div>
                ) : (
                  <>
                    <span className="text-[0.86rem] text-[var(--text-secondary)]">Arrastra aquí el archivo o</span>
                    <Boton type="button" onClick={() => entrada.current?.click()}>Elegir archivo</Boton>
                  </>
                )}
                <span className="text-[0.72rem] text-[var(--text-muted)]">
                  Word (.docx), PDF, texto (.txt, .vtt, .srt) o audio (MP3, M4A, WAV, OGG…), hasta 50 MB
                </span>
              </div>
            ) : (
              <div>
                <label className={etiqueta} htmlFor="minuta-texto">Transcripción</label>
                <textarea
                  id="minuta-texto" value={texto} onChange={(e) => setTexto(e.target.value)} rows={9} maxLength={MAX_TEXTO_MINUTA} disabled={ocupado}
                  placeholder="Pega aquí la transcripción de la llamada (de Meet, Teams, Zoom…)" {...estiloControl}
                  className={`${estiloControl.className} w-full font-mono text-[0.76rem]`}
                />
              </div>
            )}

            {modo === "archivo" && (
              <Nota>
                <strong>De Meet:</strong> la transcripción llega a tu Drive (carpeta «Meet Recordings») como documento de Google. Ábrelo y
                bájalo con <em>Archivo → Descargar → Microsoft Word (.docx)</em>. Si solo tienes la grabación, sube su audio (los videos no se aceptan).
              </Nota>
            )}

            <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
              <div>
                <label className={etiqueta} htmlFor="minuta-titulo">Título de la reunión</label>
                <input id="minuta-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={LIMITES_MINUTA.titulo} disabled={ocupado}
                  placeholder="Ej.: Seguimiento semanal con TI" {...estiloControl} className={`${estiloControl.className} w-full py-1.5`} />
              </div>
              <div>
                <label className={etiqueta} htmlFor="minuta-fecha">Fecha de la reunión</label>
                <input id="minuta-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} max={hoy} disabled={ocupado}
                  {...estiloControl} className={`${estiloControl.className} w-full py-1.5`} />
              </div>
            </div>

            <div>
              <span className={etiqueta}>Participantes <span className="font-normal text-[var(--text-muted)]">(opcional: ayudan a que la IA reconozca a los responsables)</span></span>
              <ParticipantesEditor valor={participantes} personas={personas} onCambio={setParticipantes} disabled={ocupado} />
            </div>

            <p className="text-[0.74rem] text-[var(--text-muted)]">
              La minuta queda en <strong>borrador</strong>: solo la ven quienes pueden editarla hasta que alguien la revise y la publique.
              Se procesa con la versión gratuita de Gemini, en la que Google puede usar lo que se envía para mejorar sus productos: evita subir
              llamadas con información confidencial.
              {tipo?.origen === "audio" && " Al terminar se borra el audio (queda su transcripción)."}
            </p>

            {fallo && <Nota tono="mal">{fallo}</Nota>}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
            {paso && (
              <span className="mr-auto text-[0.78rem] text-[var(--text-muted)]" role="status">
                {paso === "subiendo" ? "Subiendo el archivo…" : "Creando la minuta…"}
              </span>
            )}
            <Boton type="button" onClick={onCerrar} disabled={ocupado}>Cancelar</Boton>
            <Boton type="button" primario onClick={() => void subir()} disabled={!listo}>
              {ocupado ? "Subiendo…" : "Subir y generar minuta"}
            </Boton>
          </div>
        </>
      )}
    </Modal>
  );
}
