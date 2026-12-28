"use client";

// New Limit Date con aprobación del Sponsor (pedido 2026-12-11). En un proyecto de la app la celda no se edita: muestra la fecha vigente (la
// aprobada) con una marca ⏳ si hay una pendiente o ✖ si lo último se rechazó, y al hacer clic abre el popup para solicitar otra fecha (razón +
// responsable del atraso), ver la pendiente y su historial, cancelarla o, si quien mira es aprobador o Admin, aprobarla o rechazarla.
// Reglas: dominio/nueva-fecha.ts; servidor: datos/nueva-fecha.ts.

import { useState, type ReactNode } from "react";
import Modal from "@/components/Modal";
import { fecha as tipoFecha } from "../../dominio/tipos-columna/fecha";
import { hoyLocal } from "../../dominio/formulas";
import {
  ETIQUETA_DETALLE, MAX_COMENTARIO, MAX_DETALLE, MAX_RAZON, MIN_DETALLE, MIN_MOTIVO_RECHAZO, MIN_RAZON, nombresDe, opcionResponsableAtraso, pideDetalle, ROLES_ATRASO,
  TEXTO_ESTADO, textoResponsableAtraso, tienePersona, type NombresPorRolAtraso, type RolAtraso, type SolicitudFecha,
} from "../../dominio/nueva-fecha";
import { BotonCelda, vacio } from "../celdas/comun";
import { Boton, estiloControl, Nota } from "../comun";

/** Una solicitud como llega al navegador: con si quien mira puede aprobarla o rechazarla. */
export type SolicitudCliente = SolicitudFecha & { puedoResolver: boolean };

const textoFecha = (iso: string | null | undefined) => (iso ? tipoFecha.valor.texto(iso, {}) : "—");
const unirNombres = (nombres: string[]) => nombresDe(nombres.map((nombre) => ({ nombre })));
const textoMomento = (iso: string) => new Date(iso).toLocaleString("es-GT", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** La celda: la New Limit Date vigente y la marca de la solicitud. Siempre se puede abrir (ver el historial). */
export function CeldaNuevaFecha({ valor, marca, onAbrir }: { valor: string | null; marca: "pendiente" | "rechazada" | null; onAbrir(): void }) {
  const titulo = marca === "pendiente" ? "Hay una nueva fecha esperando la aprobación del Sponsor" : marca === "rechazada" ? "El Sponsor rechazó la última fecha pedida" : "Solicitar o ver la New Limit Date";
  return (
    <BotonCelda editable onClick={onAbrir} title={titulo}>
      <span className="flex items-center gap-1">
        <span className="truncate">{valor ? textoFecha(valor) : vacio}</span>
        {marca === "pendiente" && <span aria-label="pendiente" style={{ color: "var(--warn)" }}>⏳</span>}
        {marca === "rechazada" && <span aria-label="rechazada" style={{ color: "var(--bad)" }}>✖</span>}
      </span>
    </BotonCelda>
  );
}

/** Aprobar (con comentario opcional) / Rechazar (con motivo). Lo usan el popup de la celda y la página /aprobaciones; igual que la tarjeta de
 *  Chat: lo escrito en «Comentario» va con la aprobación y, si se rechaza, pasa como motivo. */
export function ResolverSolicitud({ onResolver }: {
  onResolver(decision: "aprobar" | "rechazar", motivo?: string, comentario?: string): Promise<void>;
}) {
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  async function resolver(decision: "aprobar" | "rechazar") {
    setFallo(null); setEnviando(true);
    try {
      await onResolver(decision, decision === "rechazar" ? motivo : undefined, decision === "aprobar" && comentario.trim() ? comentario : undefined);
    } catch (e) { setFallo(e instanceof Error ? e.message : "No se pudo guardar"); } finally { setEnviando(false); }
  }
  const motivoOk = motivo.trim().length >= MIN_MOTIVO_RECHAZO;
  return (
    <div className="flex flex-col gap-2">
      {fallo && <Nota tono="mal">{fallo}</Nota>}
      {rechazando ? (
        <>
          <textarea
            value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} autoFocus placeholder="Motivo del rechazo (el PM lo recibe)"
            {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}
          />
          <div className="flex justify-end gap-2">
            <Boton onClick={() => setRechazando(false)} disabled={enviando}>Volver</Boton>
            <Boton primario onClick={() => { void resolver("rechazar"); }} disabled={enviando || !motivoOk}>{enviando ? "Guardando…" : "Rechazar"}</Boton>
          </div>
        </>
      ) : (
        <>
          <textarea
            value={comentario} onChange={(e) => setComentario(e.target.value)} rows={2} maxLength={MAX_COMENTARIO}
            placeholder="Comentario (opcional): el PM lo recibe con tu respuesta"
            {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}
          />
          <div className="flex justify-end gap-2">
            <Boton onClick={() => { if (!motivo.trim()) setMotivo(comentario); setRechazando(true); }} disabled={enviando}>Rechazar…</Boton>
            <Boton primario onClick={() => { void resolver("aprobar"); }} disabled={enviando}>{enviando ? "Guardando…" : "✅ Aprobar"}</Boton>
          </div>
        </>
      )}
    </div>
  );
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="text-[0.8rem]">
      <span className="font-semibold text-[var(--text-muted)]">{etiqueta}: </span>
      <span className="whitespace-pre-wrap text-[var(--text-primary)]">{children}</span>
    </div>
  );
}

/** A quién le llegó por Chat y a quién hay que avisarle (puede aprobar en la app). */
function EstadoAviso({ s, origen }: { s: SolicitudFecha; origen: string }) {
  const llego = s.aprobadores.filter((a) => s.avisadosPorChat.includes(a.email));
  const falta = s.aprobadores.filter((a) => !s.avisadosPorChat.includes(a.email));
  return (
    <div className="text-[0.78rem] text-[var(--text-secondary)]">
      {llego.length > 0 && <div>💬 Le llegó por Google Chat a {nombresDe(llego)}.</div>}
      {falta.length > 0 && (
        <div>
          No le llegó por Google Chat a {nombresDe(falta)} (aún no usa el bot de PMO). Puede aprobarla en la app:{" "}
          <span className="font-mono">{origen}/aprobaciones</span>{" "}
          <button type="button" className="underline" onClick={() => { void navigator.clipboard?.writeText(`${origen}/aprobaciones`); }}>copiar enlace</button>
        </div>
      )}
    </div>
  );
}

function LineaHistorial({ s }: { s: SolicitudFecha }) {
  const color = s.estado === "aprobada" ? "var(--ok)" : s.estado === "rechazada" ? "var(--bad)" : "var(--text-muted)";
  const por = s.resueltoPorNombre ? ` por ${s.resueltoPorNombre}${s.resueltoVia === "chat" ? " (Chat)" : ""}` : "";
  return (
    <li className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)" }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[0.8rem]">
        <span className="font-semibold text-[var(--text-primary)]">{textoFecha(s.fecha)}</span>
        <span style={{ color }}>{TEXTO_ESTADO[s.estado]}{por}{s.resueltoAt ? ` · ${textoMomento(s.resueltoAt)}` : ""}</span>
      </div>
      <div className="text-[0.76rem] text-[var(--text-muted)]">Pedida por {s.solicitadoPorNombre} · {textoMomento(s.creadoAt)} · Responsable del atraso: {textoResponsableAtraso(s.responsableRol, s.responsableNombre, s.responsableDetalle)}</div>
      <div className="whitespace-pre-wrap text-[0.78rem] text-[var(--text-secondary)]">{s.razon}</div>
      {s.motivoRechazo && <div className="text-[0.78rem]" style={{ color: "var(--bad)" }}>Motivo del rechazo: {s.motivoRechazo}</div>}
      {s.comentario && <div className="whitespace-pre-wrap text-[0.78rem]" style={{ color: "var(--ok)" }}>Comentario de {s.resueltoPorNombre ?? "quien aprobó"}: {s.comentario}</div>}
    </li>
  );
}

export default function SolicitudFechaModal({
  elemento, valor, fechaLimite, solicitudes, nombresRol, puedeSolicitar, onSolicitar, onCancelar, onResolver, onCerrar,
}: {
  /** Nombre del elemento (con su elemento padre si es subelemento). */
  elemento: string;
  /** La New Limit Date vigente (aprobada). */
  valor: string | null;
  /** La Limit Date original, para tener contexto. */
  fechaLimite: string | null;
  /** Las de esta celda, de la más nueva a la más vieja. */
  solicitudes: SolicitudCliente[];
  /** Quién tiene cada rol (PM, CKU, Sponsor) en este proyecto: el popup muestra el rol responsable con su nombre. */
  nombresRol: NombresPorRolAtraso;
  /** Puede pedir (o cancelar) una fecha: puede editar la celda. */
  puedeSolicitar: boolean;
  onSolicitar(d: { fecha: string; razon: string; responsableRol: RolAtraso; responsableDetalle: string | null }): Promise<void>;
  onCancelar(solicitudId: string): Promise<void>;
  onResolver(solicitudId: string, decision: "aprobar" | "rechazar", motivo?: string, comentario?: string): Promise<void>;
  onCerrar(): void;
}) {
  const pendiente = solicitudes.find((s) => s.estado === "pendiente") ?? null;
  const historial = solicitudes.filter((s) => s.estado !== "pendiente");
  const origen = typeof window === "undefined" ? "" : window.location.origin;

  const [formAbierto, setFormAbierto] = useState(!pendiente && puedeSolicitar);
  const [fecha, setFecha] = useState(valor ?? fechaLimite ?? hoyLocal());
  const [razon, setRazon] = useState("");
  const [responsableRol, setResponsableRol] = useState<RolAtraso | "">("");
  const [detalle, setDetalle] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  const razonOk = razon.trim().length >= MIN_RAZON && razon.trim().length <= MAX_RAZON;
  const fechaOk = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha !== valor;
  const conDetalle = pideDetalle(responsableRol || null);
  const detalleOk = !conDetalle || (detalle.trim().length >= MIN_DETALLE && detalle.trim().length <= MAX_DETALLE);
  const listo = fechaOk && razonOk && !!responsableRol && detalleOk;

  async function solicitar() {
    if (!responsableRol) return;
    setFallo(null); setHecho(null); setEnviando(true);
    try {
      await onSolicitar({ fecha, razon: razon.trim(), responsableRol, responsableDetalle: conDetalle ? detalle.trim() : null });
      setFormAbierto(false); setRazon(""); setResponsableRol(""); setDetalle("");
      setHecho("Solicitud enviada. La fecha entra en vigor cuando el Sponsor la apruebe.");
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "No se pudo enviar");
    } finally {
      setEnviando(false);
    }
  }

  async function accion(fn: () => Promise<void>, ok: string) {
    setFallo(null); setHecho(null);
    try { await fn(); setHecho(ok); } catch (e) { setFallo(e instanceof Error ? e.message : "No se pudo guardar"); }
  }

  return (
    <Modal open onClose={onCerrar} width={620} label="New Limit Date">
      <div className="flex max-h-[85vh] flex-col gap-3 overflow-y-auto p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">New Limit Date</h2>
          <p className="text-[0.8rem] text-[var(--text-muted)]">{elemento}</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <Dato etiqueta="Limit Date">{textoFecha(fechaLimite)}</Dato>
          <Dato etiqueta="New Limit Date vigente">{textoFecha(valor)}</Dato>
        </div>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        {hecho && <Nota tono="ok">{hecho}</Nota>}

        {pendiente && (
          <div className="flex flex-col gap-1.5 rounded-lg border px-4 py-3" style={{ borderColor: "var(--warn)" }}>
            <div className="text-[0.84rem] font-semibold text-[var(--text-primary)]">⏳ Pendiente de aprobación: {textoFecha(pendiente.fecha)}</div>
            <Dato etiqueta="Razón">{pendiente.razon}</Dato>
            <Dato etiqueta="Responsable del atraso">{textoResponsableAtraso(pendiente.responsableRol, pendiente.responsableNombre, pendiente.responsableDetalle)}</Dato>
            <Dato etiqueta="Pedida por">{pendiente.solicitadoPorNombre} · {textoMomento(pendiente.creadoAt)}</Dato>
            <Dato etiqueta={pendiente.sinSponsor ? "La aprueba (proyecto sin Sponsor)" : "La aprueba"}>
              {pendiente.sinSponsor ? `un Admin (${nombresDe(pendiente.aprobadores)})` : nombresDe(pendiente.aprobadores)}
            </Dato>
            <EstadoAviso s={pendiente} origen={origen} />
            <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
              {puedeSolicitar ? (
                <Boton onClick={() => { void accion(() => onCancelar(pendiente.id), "Solicitud cancelada."); }}>Cancelar solicitud</Boton>
              ) : <span />}
              {pendiente.puedoResolver && (
                <ResolverSolicitud onResolver={(decision, motivo, comentario) => onResolver(pendiente.id, decision, motivo, comentario).then(() => {
                  setHecho(decision === "aprobar" ? "Aprobada: ya es la New Limit Date." : "Rechazada: el PM recibe el motivo.");
                })} />
              )}
            </div>
          </div>
        )}

        {puedeSolicitar && !formAbierto && (
          <div>
            <Boton onClick={() => { setFormAbierto(true); setHecho(null); }}>{pendiente ? "Pedir otra fecha (reemplaza la pendiente)" : "Solicitar nueva fecha"}</Boton>
          </div>
        )}
        {puedeSolicitar && formAbierto && (
          <div className="flex flex-col gap-2.5 rounded-lg border px-4 py-3" style={{ borderColor: "var(--border)" }}>
            <div className="text-[0.84rem] font-semibold text-[var(--text-primary)]">Solicitar nueva fecha</div>
            <p className="text-[0.76rem] text-[var(--text-muted)]">
              Se le manda al Sponsor del proyecto por Google Chat. No cuenta en las métricas ni en el costo hasta que la apruebe.
            </p>
            <label className="block">
              <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Nueva fecha</span>
              <input type="date" value={fecha} min="2020-01-01" max="2040-12-31" onChange={(e) => setFecha(e.target.value)} {...estiloControl} className={`${estiloControl.className} py-1.5`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Razón del cambio</span>
              <textarea
                value={razon} onChange={(e) => setRazon(e.target.value)} rows={3} maxLength={MAX_RAZON} placeholder="¿Por qué se necesita una nueva fecha?"
                {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}
              />
              {!razonOk && razon.length > 0 && <span className="text-[0.72rem] text-[var(--text-muted)]">Mínimo {MIN_RAZON} caracteres.</span>}
            </label>
            <label className="block">
              <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Responsable del atraso</span>
              <select value={responsableRol} onChange={(e) => setResponsableRol(e.target.value as RolAtraso | "")} {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}>
                <option value="">— Rol responsable del atraso —</option>
                {ROLES_ATRASO.map((r) => <option key={r.clave} value={r.clave}>{opcionResponsableAtraso(r.clave, nombresRol)}</option>)}
              </select>
              {responsableRol && !conDetalle && (
                <span className="mt-1 block text-[0.76rem] text-[var(--text-secondary)]">
                  Responsable: <strong>{textoResponsableAtraso(responsableRol, tienePersona(responsableRol) ? unirNombres(nombresRol[responsableRol]) : "")}</strong>. La aprobación del Sponsor incluye este responsable.
                </span>
              )}
            </label>
            {conDetalle && (
              <label className="block">
                <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{ETIQUETA_DETALLE}</span>
                <input
                  type="text" value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={MAX_DETALLE} autoFocus
                  placeholder="Ej.: PM-031 Integración con SAP" {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}
                />
                <span className="mt-1 block text-[0.72rem] text-[var(--text-muted)]">
                  {detalleOk ? "El atraso no le cuenta a nadie del proyecto. La aprobación del Sponsor incluye este responsable." : `Obligatorio (mínimo ${MIN_DETALLE} caracteres).`}
                </span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Boton onClick={() => setFormAbierto(false)} disabled={enviando}>Cancelar</Boton>
              <Boton primario onClick={() => { void solicitar(); }} disabled={enviando || !listo}>{enviando ? "Enviando…" : "Enviar al Sponsor"}</Boton>
            </div>
          </div>
        )}

        {historial.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Historial</div>
            <ul className="flex flex-col gap-1.5">{historial.map((s) => <LineaHistorial key={s.id} s={s} />)}</ul>
          </div>
        )}
        <div className="flex justify-end"><Boton onClick={onCerrar}>Cerrar</Boton></div>
      </div>
    </Modal>
  );
}
