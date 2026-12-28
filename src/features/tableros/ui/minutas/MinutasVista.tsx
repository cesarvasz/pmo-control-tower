"use client";

// Pestaña «Minutas» de un tablero (2026-12-24): las llamadas que se subieron, cada una con su minuta armada por Gemini (resumen,
// acuerdos, plan de acción con responsables, pendientes). Quien edita el tablero sube y publica; los demás ven las publicadas.
// Se mantiene al día sola con los avisos en vivo (tablas minutas, minuta_acciones y minuta_partes) y, mientras alguna se
// procesa, cada 20 s. 2026-12-28: «Grabar reunión» (presencial, desde el teléfono) y las grabaciones en curso o que se cortaron.

import { useEffect, useState } from "react";
import { ErrorBox, Loader } from "@/components/ui";
import { conActividad } from "@/lib/actividad";
import { contieneTexto } from "../../dominio/personas";
import { hoyLocal } from "../../dominio/formulas";
import { fechaCorta, type MinutaVista } from "../../dominio/minutas";
import { duracionLegible, MINUTOS_GRABACION_INTERRUMPIDA } from "../../dominio/minutas-grabacion";
import type { PersonaCorta } from "../celdas";
import { Boton, enviar, estiloControl, Nota, pedir, Tarjeta, useCarga } from "../comun";
import MinutaModal from "./MinutaModal";
import { puedeGrabar } from "./grabadora";
import { EstadoMinutaPill, ORIGEN_MINUTA } from "./piezas";
import SubirLlamadaModal, { type ModoSubida } from "./SubirLlamadaModal";

interface Respuesta { minutas: MinutaVista[]; puedoSubir: boolean }

const SONDEO_MS = 20_000;

/** Minutos desde una hora ISO (se actualiza con cada sondeo mientras algo se procesa). */
function useMinutosDesde(iso: string | null, cadaMs: number): number | null {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(t);
  }, [iso, cadaMs]);
  if (!iso) return null;
  const desde = Date.parse(iso);
  return Number.isFinite(desde) ? Math.max(0, Math.floor((ahora - desde) / 60_000)) : null;
}

function TarjetaMinuta({ m, hoy, onAbrir }: { m: MinutaVista; hoy: string; onAbrir(): void }) {
  // Procesando: desde cuándo. Grabando: desde la última parte que llegó (sin partes nuevas en un rato, se cortó).
  const desde = m.estado === "procesando" ? m.procesandoDesde : m.estado === "grabando" ? m.partes?.ultimaAt ?? m.creadoAt : null;
  const minutos = useMinutosDesde(desde, 15_000);
  const partes = m.partes;
  const pendientes = m.acciones.filter((a) => a.estado === "pendiente");
  const vencidas = m.estado === "publicada" ? pendientes.filter((a) => a.fechaCompromiso && a.fechaCompromiso < hoy).length : 0;
  const origen = ORIGEN_MINUTA[m.origen];
  return (
    <button type="button" onClick={onAbrir}
      className="flex w-full flex-col gap-1.5 rounded-xl border px-4 py-3 text-left transition-colors hover:border-[var(--accent)]"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
      <div className="flex w-full flex-wrap items-center gap-2">
        <span aria-hidden title={origen.texto}>{origen.icono}</span>
        <span className="min-w-0 font-semibold text-[var(--text-primary)]">{m.titulo}</span>
        <EstadoMinutaPill estado={m.estado} />
        <span className="flex-1" />
        <span className="text-[0.76rem] text-[var(--text-muted)]">{fechaCorta(m.fechaReunion)}</span>
      </div>
      {m.estado === "grabando" ? (
        minutos !== null && minutos > MINUTOS_GRABACION_INTERRUMPIDA ? (
          <p className="text-[0.8rem]" style={{ color: "var(--warn)" }}>
            ⚠ La grabación se interrumpió ({partes?.total ? `última parte hace ${minutos} min` : "no llegó ninguna parte"}). Ábrela para
            terminarla con lo grabado o eliminarla.
          </p>
        ) : (
          <p className="text-[0.8rem] text-[var(--text-secondary)]">
            🎤 Se está grabando{partes?.total ? `: ${partes.total} ${partes.total === 1 ? "parte subida" : "partes subidas"} (${duracionLegible(partes.segundos)})` : ""}…
          </p>
        )
      ) : m.estado === "procesando" ? (
        <p className="text-[0.8rem] text-[var(--text-secondary)]">
          ⏳ Gemini está armando la minuta
          {partes && partes.listas < partes.total ? ` (${partes.listas} de ${partes.total} partes transcritas)` : ""}
          {minutos !== null ? ` · hace ${minutos === 0 ? "menos de 1 min" : `${minutos} min`}` : ""}…
        </p>
      ) : m.estado === "error" ? (
        <p className="text-[0.8rem]" style={{ color: "var(--bad)" }}>{m.error || "No se pudo procesar la llamada."}</p>
      ) : m.contenido?.resumen ? (
        <p className="line-clamp-2 text-[0.8rem] text-[var(--text-secondary)]">{m.contenido.resumen}</p>
      ) : null}
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[0.72rem] text-[var(--text-muted)]">
        {(m.estado === "borrador" || m.estado === "publicada") && (
          <span>
            {m.acciones.length === 0 ? "Sin acciones" : `${m.acciones.length} ${m.acciones.length === 1 ? "acción" : "acciones"}`}
            {m.estado === "publicada" && m.acciones.length > 0 ? ` · ${pendientes.length} pendiente${pendientes.length === 1 ? "" : "s"}` : ""}
            {vencidas > 0 && <span style={{ color: "var(--bad)" }}> · {vencidas} vencida{vencidas === 1 ? "" : "s"}</span>}
          </span>
        )}
        {partes && m.estado !== "grabando" && <span>🎤 {duracionLegible(partes.segundos)} grabados</span>}
        <span>{m.origen === "grabacion" ? "Grabada" : "Subida"} por {m.creadoNombre || "—"}</span>
      </div>
    </button>
  );
}

export default function MinutasVista({ tableroId, personas }: { tableroId: string; personas: PersonaCorta[] }) {
  const url = `/api/tableros/tableros/${tableroId}/minutas`;
  const { data, error, recargar, setData } = useCarga<Respuesta>(url);
  /** La ventana de subir (o grabar) abierta, en qué pestaña. */
  const [subir, setSubir] = useState<ModoSubida | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [hoy] = useState(hoyLocal);

  // Respaldo de los avisos en vivo mientras alguna se procesa (y así se nota también un proceso que se cortó).
  const hayProcesando = !!data?.minutas.some((m) => m.estado === "procesando");
  useEffect(() => {
    if (!hayProcesando) return;
    const t = setInterval(() => {
      pedir<Respuesta>(url, { actividad: "silenciosa" }).then((d) => setData(d)).catch(() => {});
    }, SONDEO_MS);
    return () => clearInterval(t);
  }, [hayProcesando, url, setData]);

  /** Una operación y volver a leer la lista: cuentan como UN guardado en el aviso de arriba. */
  async function operar(datos: Record<string, unknown>): Promise<unknown> {
    return conActividad("guardado", async () => {
      try {
        const r = await enviar(url, "POST", datos);
        await recargar();
        return r;
      } catch (e) {
        await recargar();
        throw e;
      }
    });
  }

  /** Marcar una acción: se ve al instante y se guarda en segundo plano. */
  async function marcar(minutaId: string, accionId: string, hecha: boolean) {
    setData((d) => d && {
      ...d,
      minutas: d.minutas.map((m) => (m.id !== minutaId ? m : {
        ...m, acciones: m.acciones.map((a) => (a.id === accionId ? { ...a, estado: hecha ? "hecha" : "pendiente" } : a)),
      })),
    });
    await operar({ op: "accion", accionId, hecha });
  }

  if (!data) return error ? <ErrorBox msg={error} /> : <Loader texto="Cargando minutas…" />;

  // Solo con datos (ya en el navegador): grabar necesita MediaRecorder y el micrófono.
  const grabable = data.puedoSubir && puedeGrabar();

  const minutas = data.minutas.filter((m) => !busca.trim() || contieneTexto(m.titulo, busca) || contieneTexto(m.contenido?.resumen, busca));
  const abiertaM = abierta ? data.minutas.find((m) => m.id === abierta) ?? null : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {data.puedoSubir && <Boton primario onClick={() => { setAviso(null); setSubir("archivo"); }}>＋ Subir llamada</Boton>}
        {grabable && <Boton onClick={() => { setAviso(null); setSubir("grabar"); }}>🎙 Grabar reunión</Boton>}
        {data.minutas.length > 0 && (
          <input type="search" placeholder="Buscar minuta…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar minuta"
            {...estiloControl} className={`${estiloControl.className} w-56 py-1.5`} />
        )}
        <span className="text-[0.75rem] text-[var(--text-muted)]">
          {data.minutas.length === 0 ? "" : `${minutas.length} minuta${minutas.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {aviso && <Nota tono="ok">{aviso}</Nota>}

      {data.minutas.length === 0 ? (
        <Tarjeta>
          {data.puedoSubir ? (
            <div className="flex flex-col items-start gap-2 text-[0.84rem] text-[var(--text-secondary)]">
              <p>
                Sube la transcripción de una llamada (el Word que genera Meet, un PDF o un texto) o su audio, o graba aquí una reunión
                presencial, y Gemini arma la minuta: resumen, temas tratados, acuerdos, plan de acción con responsables y fechas, y
                pendientes o riesgos.
              </p>
              <p className="text-[0.78rem] text-[var(--text-muted)]">
                Queda como borrador para que la revises; al publicarla la ve todo el que ve este tablero.
              </p>
              <div className="flex flex-wrap gap-2">
                <Boton primario onClick={() => setSubir("archivo")}>＋ Subir la primera llamada</Boton>
                {grabable && <Boton onClick={() => setSubir("grabar")}>🎙 Grabar una reunión</Boton>}
              </div>
            </div>
          ) : (
            <p className="text-[0.84rem] text-[var(--text-muted)]">Todavía no hay minutas publicadas en este tablero.</p>
          )}
        </Tarjeta>
      ) : minutas.length === 0 ? (
        <p className="text-[0.82rem] text-[var(--text-muted)]">Ninguna minuta coincide con «{busca}».</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {minutas.map((m) => <li key={m.id}><TarjetaMinuta m={m} hoy={hoy} onAbrir={() => setAbierta(m.id)} /></li>)}
        </ul>
      )}

      {subir && (
        <SubirLlamadaModal
          url={url} personas={personas} modoInicial={subir} onCerrar={() => setSubir(null)}
          onCreada={() => {
            setSubir(null);
            setAviso("Listo: Gemini está armando la minuta. Aparece aquí como borrador cuando termine (puedes seguir trabajando).");
            void recargar();
          }}
        />
      )}
      {abiertaM && (
        <MinutaModal
          key={abiertaM.id} url={url} minuta={abiertaM} personas={personas} onCerrar={() => setAbierta(null)} operar={operar}
          onMarcar={(accionId, hecha) => marcar(abiertaM.id, accionId, hecha)}
        />
      )}
    </div>
  );
}
