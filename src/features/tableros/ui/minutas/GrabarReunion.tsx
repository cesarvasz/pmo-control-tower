"use client";

// Grabar una reunión presencial (2026-12-28) desde el teléfono (el APK) o la computadora: graba por partes de ~10 minutos
// (grabadora.ts) y cada parte se sube y se transcribe mientras la reunión sigue (subidor.ts). Al terminar, con el título, la
// fecha y los participantes, el servidor une las transcripciones y arma la minuta (queda en borrador, como las demás).
// Mientras graba mantiene la pantalla encendida, no deja cerrar la ventana por accidente, sigue tras un corte del micrófono y
// avisa si la app estuvo en segundo plano (el teléfono puede pausar el micrófono).

import { useEffect, useRef, useState } from "react";
import { authedFetch } from "@/lib/api";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { hoyLocal } from "../../dominio/formulas";
import { duracionLegible, tiempoCorrido } from "../../dominio/minutas-grabacion";
import { LIMITES_MINUTA, type ParticipanteMinuta } from "../../dominio/minutas";
import type { PersonaCorta } from "../celdas";
import { Boton, enviar, estiloControl, Nota } from "../comun";
import { GrabadoraPorPartes, mensajeDeMicrofono } from "./grabadora";
import { ParticipantesEditor } from "./piezas";
import { ErrorPeticion, SubidorDeGrabacion, type Conexion, type EstadoParteSubida, type EstadoSubidor } from "./subidor";

/** antes: consejos y «Empezar» · grabando · cortada: el micrófono dejó de llegar · terminada: datos y «Generar la minuta». */
type Etapa = "antes" | "grabando" | "cortada" | "terminada";

/** La entrada del historial que atrapa el «atrás» mientras se graba. */
const MARCA_HISTORIAL = "pmoGrabacion";

const etiqueta = "mb-1 block text-[0.76rem] font-semibold text-[var(--text-secondary)]";
const titulo3 = "text-[0.74rem] font-bold uppercase tracking-wide text-[var(--text-muted)]";

/** Cómo habla con el servidor: la ruta de minutas (en silencio: no hace parpadear la barra de arriba) y Storage. */
function conexionPara(url: string): Conexion {
  return {
    async enviar<T>(datos: Record<string, unknown>): Promise<T> {
      let r: Response;
      try {
        r = await authedFetch(url, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos), actividad: "silenciosa",
        });
      } catch (e) {
        throw new ErrorPeticion(e instanceof Error ? e.message : "Sin conexión", 0);
      }
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new ErrorPeticion(j.error ?? `Error ${r.status}`, r.status);
      return j as T;
    },
    async subir(ruta, token, blob, tipo) {
      let error: { message: string; status?: unknown; statusCode?: unknown } | null;
      try {
        ({ error } = await getSupabaseBrowser().storage.from("tableros").uploadToSignedUrl(ruta, token, blob, { contentType: tipo, upsert: true }));
      } catch (e) {
        throw new ErrorPeticion(e instanceof Error ? e.message : "Sin conexión", 0, true);
      }
      if (error) throw new ErrorPeticion(`No se pudo subir la parte: ${error.message}`, Number(error.status ?? error.statusCode) || 0, true);
    },
  };
}

/** Un id nuevo para la minuta (lo pone el navegador: así un reintento no crea otra). */
function nuevoId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** El reloj grande y la barrita del volumen: se pintan solos (requestAnimationFrame), sin volver a dibujar la ventana. */
function Medidor({ grabadora, estado }: { grabadora: GrabadoraPorPartes; estado: "grabando" | "pausada" | "cortada" }) {
  const reloj = useRef<HTMLSpanElement>(null);
  const barra = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0;
    const pintar = () => {
      if (reloj.current) reloj.current.textContent = tiempoCorrido(grabadora.segundos());
      if (barra.current) barra.current.style.transform = `scaleX(${grabadora.nivel().toFixed(3)})`;
      id = requestAnimationFrame(pintar);
    };
    pintar();
    return () => cancelAnimationFrame(id);
  }, [grabadora]);
  const color = estado === "grabando" ? "var(--bad)" : estado === "cortada" ? "var(--warn)" : "var(--text-muted)";
  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-2">
      <span className="flex items-center gap-2 text-[0.82rem] font-semibold" style={{ color }}>
        <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${estado === "grabando" ? "animate-pulse" : ""}`} style={{ background: color }} />
        {estado === "grabando" ? "Grabando" : estado === "pausada" ? "En pausa" : "Se detuvo"}
      </span>
      <span ref={reloj} className="font-mono text-[2.6rem] font-bold leading-none tabular-nums text-[var(--text-primary)]" />
      <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: "var(--border)" }} aria-hidden>
        <div ref={barra} className="h-full w-full origin-left rounded-full" style={{ background: "var(--ok)", transform: "scaleX(0)" }} />
      </div>
      <span className="text-[0.72rem] text-[var(--text-muted)]">La barra se mueve cuando el micrófono oye.</span>
    </div>
  );
}

const TEXTO_PARTE: Record<EstadoParteSubida, string> = {
  esperando: "esperando para subir", subiendo: "subiendo…", subida: "✓ subida", fallo: "✕ no se pudo subir",
};
const COLOR_PARTE: Record<EstadoParteSubida, string> = {
  esperando: "var(--text-muted)", subiendo: "var(--text-secondary)", subida: "var(--ok)", fallo: "var(--bad)",
};

function Partes({ subida, grabandoParte }: { subida: EstadoSubidor | null; grabandoParte: number | null }) {
  const partes = subida?.partes ?? [];
  if (!partes.length && grabandoParte === null) return null;
  return (
    <section className="flex flex-col gap-1">
      <h3 className={titulo3}>Partes <span className="font-normal normal-case">(cada una se transcribe en cuanto sube)</span></h3>
      <ul className="flex flex-col gap-0.5 text-[0.8rem]">
        {partes.map((p) => (
          <li key={p.numero} className="flex flex-wrap gap-x-2">
            <span className="font-semibold text-[var(--text-primary)]">Parte {p.numero}</span>
            <span className="tabular-nums text-[var(--text-muted)]">{tiempoCorrido(p.inicioSeg)} – {tiempoCorrido(p.inicioSeg + p.duracionSeg)}</span>
            <span style={{ color: COLOR_PARTE[p.estado] }}>{TEXTO_PARTE[p.estado]}{p.error ? `: ${p.error}` : ""}</span>
          </li>
        ))}
        {grabandoParte !== null && (
          <li className="flex gap-x-2">
            <span className="font-semibold text-[var(--text-primary)]">Parte {grabandoParte}</span>
            <span className="text-[var(--text-muted)]">grabando…</span>
          </li>
        )}
      </ul>
    </section>
  );
}

export default function GrabarReunion({ url, personas, onCerrar, onCreada, onActiva }: {
  /** /api/tableros/tableros/[id]/minutas */
  url: string;
  personas: PersonaCorta[];
  onCerrar(): void;
  onCreada(minutaId: string): void;
  /** Hay una grabación en curso o algo por subir: la ventana no se debe cerrar con la ✕ ni con Esc. */
  onActiva(activa: boolean): void;
}) {
  const [etapa, setEtapa] = useState<Etapa>("antes");
  const [grabadora, setGrabadora] = useState<GrabadoraPorPartes | null>(null);
  const [subidor, setSubidor] = useState<SubidorDeGrabacion | null>(null);
  const [subida, setSubida] = useState<EstadoSubidor | null>(null);
  const [pausada, setPausada] = useState(false);
  const [abriendo, setAbriendo] = useState(false);
  const [cerrandoParte, setCerrandoParte] = useState(false);
  const [descartando, setDescartando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [hoy] = useState(hoyLocal);
  const [titulo, setTitulo] = useState("");
  const [fecha, setFecha] = useState(hoy);
  const [participantes, setParticipantes] = useState<ParticipanteMinuta[]>([]);
  /** Lo que el desmontaje tiene que soltar (el micrófono). */
  const vivo = useRef<{ grabadora: GrabadoraPorPartes | null; avisada: boolean }>({ grabadora: null, avisada: false });

  const porSubir = !!subida && !subida.terminada && !subida.detenido;
  const activa = etapa === "grabando" || etapa === "cortada" || (etapa === "terminada" && porSubir) || cerrandoParte || descartando;

  useEffect(() => { onActiva(activa); }, [activa, onActiva]);

  // Avisar antes de cerrar la pestaña o la app.
  useEffect(() => {
    if (!activa) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [activa]);

  // En el teléfono, «atrás» saldría de la página (o cerraría la app) y cortaría la grabación, con la parte en curso aún en
  // memoria. Mientras está activa, una entrada de más en el historial (misma dirección) se queda con ese «atrás» y avisa. Next
  // acepta el pushState sin dirección (copia su estado) y al volver a la entrada anterior repinta la misma página.
  useEffect(() => {
    if (!activa) return;
    const enGuardia = () => !!(window.history.state as Record<string, unknown> | null)?.[MARCA_HISTORIAL];
    const poner = () => window.history.pushState({ [MARCA_HISTORIAL]: true }, "");
    if (!enGuardia()) poner();
    const alVolver = () => {
      if (enGuardia()) return;
      poner();
      setAviso("Para salir, primero termina la grabación (⏹ Terminar) y genera la minuta, o descártala.");
    };
    window.addEventListener("popstate", alVolver);
    return () => {
      window.removeEventListener("popstate", alVolver);
      if (enGuardia()) window.history.back();
    };
  }, [activa]);

  // Volvió la conexión: lo que esperaba para reintentar sale ya.
  useEffect(() => {
    if (!subidor) return;
    const alVolver = () => subidor.reintentarYa();
    window.addEventListener("online", alVolver);
    return () => window.removeEventListener("online", alVolver);
  }, [subidor]);

  // La app estuvo en segundo plano mientras grababa: el teléfono pudo pausar el micrófono.
  useEffect(() => {
    if (etapa !== "grabando") return;
    let oculta: number | null = null;
    const alCambiar = () => {
      if (document.visibilityState === "hidden") { oculta = Date.now(); return; }
      if (oculta === null) return;
      const ms = Date.now() - oculta;
      oculta = null;
      if (ms > 15_000) {
        setAviso(`La app estuvo ${duracionLegible(ms / 1000)} en segundo plano. Si el teléfono pausó el micrófono, ese rato puede no `
          + "haberse grabado: deja esta pantalla abierta hasta terminar.");
      }
    };
    document.addEventListener("visibilitychange", alCambiar);
    return () => document.removeEventListener("visibilitychange", alCambiar);
  }, [etapa]);

  // Si la grabación se terminó o se borró en otro lado, deja de grabar.
  const detenido = subida?.detenido ?? null;
  useEffect(() => {
    if (!detenido || !grabadora || (grabadora.estado !== "grabando" && grabadora.estado !== "pausada")) return;
    void grabadora.terminar().then(() => setEtapa("terminada"));
  }, [detenido, grabadora]);

  // El servidor ya la recibió: la minuta se está armando.
  const terminada = !!subida?.terminada;
  useEffect(() => {
    const caja = vivo.current;
    if (!terminada || !subidor || caja.avisada) return;
    caja.avisada = true;
    onCreada(subidor.minutaId);
  }, [terminada, subidor, onCreada]);

  // Al salir de la ventana (o de la página) se suelta el micrófono; lo grabado sigue subiéndose.
  useEffect(() => {
    const caja = vivo.current;
    return () => { void caja.grabadora?.terminar(); };
  }, []);

  async function empezar(despuesDe?: GrabadoraPorPartes) {
    setFallo(null);
    setAviso(null);
    setAbriendo(true);
    const sub = subidor ?? new SubidorDeGrabacion(nuevoId(), { fechaReunion: fecha, ...(titulo.trim() ? { titulo: titulo.trim() } : {}) },
      conexionPara(url), setSubida);
    const nueva = new GrabadoraPorPartes({
      alTerminarParte: (p) => sub.agregar(p),
      alCortarse: () => setEtapa("cortada"),
      // Tras un corte se sigue la numeración y el tiempo (la minuta es la misma).
      ...(despuesDe ? { desdeParte: despuesDe.ultimaParte, desdeSegundos: Math.round(despuesDe.segundos()) } : {}),
    });
    try {
      await nueva.iniciar();
    } catch (e) {
      setFallo(mensajeDeMicrofono(e));
      setAbriendo(false);
      return;
    }
    vivo.current.grabadora = nueva;
    setGrabadora(nueva);
    if (!subidor) {
      setSubidor(sub);
      sub.arrancar();
    }
    setPausada(false);
    setAbriendo(false);
    setEtapa("grabando");
  }

  function pausarOSeguir() {
    if (!grabadora) return;
    if (pausada) grabadora.reanudar(); else grabadora.pausar();
    setPausada(!pausada);
  }

  async function terminarGrabacion() {
    if (!grabadora) return;
    setCerrandoParte(true);
    await grabadora.terminar();
    setCerrandoParte(false);
    setEtapa("terminada");
  }

  function generarMinuta() {
    if (!subidor) return;
    subidor.terminar({ titulo: titulo.trim(), fechaReunion: fecha, participantes });
  }

  async function descartar(preguntar = true) {
    if (preguntar && !confirm("¿Descartar la grabación? Se borra lo que ya se grabó y no se genera la minuta.")) return;
    setDescartando(true);
    try {
      if (grabadora && (grabadora.estado === "grabando" || grabadora.estado === "pausada")) await grabadora.terminar();
      if (subidor) {
        await subidor.detener("Se descartó la grabación.");
        // Puede que la minuta ya exista aunque no llegó la respuesta: se pide borrarla igual.
        await enviar(url, "POST", { op: "borrar", minutaId: subidor.minutaId }).catch(() => {});
      }
    } finally {
      setDescartando(false);
      onCerrar();
    }
  }

  const partes = subida?.partes ?? [];
  const faltan = partes.filter((p) => p.estado === "esperando" || p.estado === "subiendo").length;
  const segundos = partes.reduce((s, p) => s + p.duracionSeg, 0);
  const sinNada = etapa === "terminada" && !cerrandoParte && partes.length === 0;
  const ocupado = abriendo || cerrandoParte || descartando;
  /** Se pidió generar la minuta y el servidor aún no la recibe (si rechaza un dato, se corrige y se vuelve a pedir). */
  const generando = !!subida?.terminando && !detenido;

  const estadoAbajo = subida?.reintentando
    ? `⚠ ${subida.reintentando}: se reintenta solo (no cierres la app)`
    : generando
      ? (faltan ? `Subiendo ${faltan === 1 ? "la última parte" : `${faltan} partes`}…` : "Enviando…")
      : cerrandoParte ? "Cerrando la última parte…"
        : etapa !== "antes" && partes.length ? `${partes.filter((p) => p.estado === "subida").length} de ${partes.length} partes subidas` : "";

  const datos = (
    <section className="flex flex-col gap-3">
      {etapa !== "terminada" && <h3 className={titulo3}>Datos de la reunión <span className="font-normal normal-case">(puedes llenarlos mientras grabas)</span></h3>}
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <div>
          <label className={etiqueta} htmlFor="grabacion-titulo">Título de la reunión</label>
          <input id="grabacion-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={LIMITES_MINUTA.titulo}
            placeholder="Ej.: Comité de seguimiento (si no, «Reunión presencial»)" disabled={generando}
            {...estiloControl} className={`${estiloControl.className} w-full py-1.5`} />
        </div>
        <div>
          <label className={etiqueta} htmlFor="grabacion-fecha">Fecha</label>
          <input id="grabacion-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} max={hoy} disabled={generando}
            {...estiloControl} className={`${estiloControl.className} w-full py-1.5`} />
        </div>
      </div>
      <div>
        <span className={etiqueta}>Participantes <span className="font-normal text-[var(--text-muted)]">(opcional: ayudan a que la IA reconozca a los responsables)</span></span>
        <ParticipantesEditor valor={participantes} personas={personas} onCambio={setParticipantes} disabled={generando} />
      </div>
    </section>
  );

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        {etapa === "antes" && (
          <>
            <ul className="flex flex-col gap-2 text-[0.84rem] text-[var(--text-secondary)]">
              <li>📱 Pon el teléfono al centro de la mesa, cerca de quienes hablan y sin nada encima.</li>
              <li>🗣 Avisa a los asistentes que la reunión se está grabando.</li>
              <li>🔆 Deja esta pantalla abierta hasta terminar (se mantiene encendida sola): si bloqueas el teléfono o cambias de app, el micrófono puede pausarse.</li>
              <li>⏱ Cada 10 minutos se sube una parte y se va transcribiendo; al terminar, la minuta sale en uno o dos minutos.</li>
            </ul>
            <p className="text-[0.74rem] text-[var(--text-muted)]">
              La minuta queda en <strong>borrador</strong> para revisarla. Se procesa con la versión gratuita de Gemini, en la que Google puede usar lo que se
              envía para mejorar sus productos: evita grabar reuniones con información confidencial. Cada parte del audio se borra en cuanto queda su transcripción.
            </p>
          </>
        )}

        {(etapa === "grabando" || etapa === "cortada") && grabadora && (
          <div className="flex flex-col items-center gap-4 rounded-xl border px-4 py-5" style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
            <Medidor grabadora={grabadora} estado={etapa === "cortada" ? "cortada" : pausada ? "pausada" : "grabando"} />
            {etapa === "grabando" && (
              <div className="flex flex-wrap justify-center gap-2">
                <Boton type="button" onClick={pausarOSeguir} disabled={ocupado} className="min-w-28 py-2">{pausada ? "▶ Seguir" : "⏸ Pausar"}</Boton>
                <Boton type="button" primario onClick={() => void terminarGrabacion()} disabled={ocupado} className="min-w-28 py-2">⏹ Terminar</Boton>
              </div>
            )}
          </div>
        )}

        {etapa === "cortada" && (
          <Nota tono="mal">
            <p>El micrófono dejó de grabar (¿lo tomó otra app o entró una llamada?). Lo grabado hasta aquí está a salvo.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Boton type="button" primario onClick={() => void empezar(grabadora ?? undefined)} disabled={ocupado}>🎙 Seguir grabando</Boton>
              <Boton type="button" onClick={() => setEtapa("terminada")} disabled={ocupado}>Terminar con lo grabado</Boton>
            </div>
          </Nota>
        )}

        {etapa === "terminada" && !cerrandoParte && (sinNada
          ? <Nota tono="mal">No se grabó nada (la grabación duró menos de un segundo).</Nota>
          : (
            <Nota tono="ok">
              ✓ Grabación terminada: {duracionLegible(segundos)} en {partes.length} {partes.length === 1 ? "parte" : "partes"}.
              {generando ? "" : " Revisa los datos y genera la minuta."}
            </Nota>
          ))}

        {aviso && <Nota>{aviso}</Nota>}
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        {detenido && <Nota tono="mal">{detenido}</Nota>}
        {subida?.errorAlTerminar && <Nota tono="mal">{subida.errorAlTerminar}</Nota>}

        {etapa !== "antes" && <Partes subida={subida} grabandoParte={etapa === "grabando" ? grabadora?.parteActual ?? null : null} />}
        {etapa !== "antes" && !sinNada && datos}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        {estadoAbajo && <span className="mr-auto text-[0.78rem] text-[var(--text-muted)]" role="status">{estadoAbajo}</span>}
        {etapa === "antes" ? (
          <>
            <Boton type="button" onClick={onCerrar} disabled={abriendo}>Cancelar</Boton>
            <Boton type="button" primario onClick={() => void empezar()} disabled={abriendo}>{abriendo ? "Abriendo el micrófono…" : "🎙 Empezar a grabar"}</Boton>
          </>
        ) : sinNada ? (
          <Boton type="button" onClick={() => void descartar(false)} disabled={descartando}>{descartando ? "Cerrando…" : "Cerrar"}</Boton>
        ) : detenido ? (
          // Se terminó o se borró en otro lado (o no hay permiso): solo se cierra; lo que haya en el servidor se queda como está.
          <Boton type="button" onClick={onCerrar}>Cerrar</Boton>
        ) : (
          <>
            <Boton type="button" onClick={() => void descartar()} disabled={ocupado || generando}>{descartando ? "Descartando…" : "Descartar"}</Boton>
            {etapa === "terminada" && (
              <Boton type="button" primario onClick={generarMinuta} disabled={ocupado || generando || !fecha}>
                {generando ? "Generando…" : "✨ Generar la minuta"}
              </Boton>
            )}
          </>
        )}
      </div>
    </>
  );
}
