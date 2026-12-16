"use client";

// Avisos push (fase 5 de la app móvil): activar / desactivar los avisos en ESTE navegador o teléfono (menú ⋯ → «Avisos»).
// Llegan: nueva fecha por aprobar (al Sponsor), respuesta a una solicitud (a quien la pidió) y el turno en la Reunión Diaria.
// La suscripción queda a nombre de la cuenta con sesión (ver /api/push y lib/push.ts).

import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { authedFetch } from "@/lib/api";
import { navegadorActual, PasosInstalarIphone } from "@/components/InstalarIphone";
import { esIos } from "@/lib/instalarIphone";

type Estado = "revisando" | "no-soportado" | "sin-configurar" | "bloqueado" | "apagado" | "encendido";

const soportaPush = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** La llave pública VAPID (base64url) como la pide pushManager.subscribe. */
function llaveABytes(base64url: string): Uint8Array<ArrayBuffer> {
  const relleno = "=".repeat((4 - (base64url.length % 4)) % 4);
  const crudo = atob((base64url + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(crudo.length));
  for (let i = 0; i < crudo.length; i++) bytes[i] = crudo.charCodeAt(i);
  return bytes;
}

/** El registro del service worker (en `next dev` no se registra solo: aquí sí, para poder probar los avisos). */
async function registro(): Promise<ServiceWorkerRegistration> {
  const ya = await navigator.serviceWorker.getRegistration("/");
  if (!ya) await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return navigator.serviceWorker.ready;
}

/** Segundos que espera el aviso de prueba en iPhone (para alcanzar a salir de la app). */
const ESPERA_IPHONE_S = 10;

async function errorDe(res: Response): Promise<string> {
  return (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`;
}

export default function AvisosPushModal({ onClose }: { onClose: () => void }) {
  const [estado, setEstado] = useState<Estado>("revisando");
  const [clave, setClave] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  // iPhone/iPad fuera de la app instalada: en vez de «no recibe avisos», los pasos para instalarla.
  const [iosSinInstalar] = useState(navegadorActual);

  const revisar = useCallback(async () => {
    if (!soportaPush()) { setEstado("no-soportado"); return; }
    try {
      const res = await authedFetch("/api/push", { actividad: "silenciosa" });
      if (!res.ok) throw new Error(await errorDe(res));
      const { clavePublica } = (await res.json()) as { clavePublica: string | null };
      setClave(clavePublica);
      if (!clavePublica) { setEstado("sin-configurar"); return; }
      if (Notification.permission === "denied") { setEstado("bloqueado"); return; }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        // Se vuelve a mandar al servidor: por si se borró allá o si en este navegador ahora entró otra cuenta.
        await authedFetch("/api/push", { method: "POST", actividad: "silenciosa", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suscripcion: sub.toJSON() }) });
        setEstado("encendido");
      } else {
        setEstado("apagado");
      }
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo revisar los avisos" });
      setEstado("apagado");
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- revisa el estado del navegador al abrir (sistema externo)
  useEffect(() => { void revisar(); }, [revisar]);

  const activar = async () => {
    if (!clave) return;
    setOcupado(true); setMensaje(null);
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") { setEstado(permiso === "denied" ? "bloqueado" : "apagado"); return; }
      const reg = await registro();
      const sub = (await reg.pushManager.getSubscription())
        ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llaveABytes(clave) }));
      const res = await authedFetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suscripcion: sub.toJSON() }) });
      if (!res.ok) throw new Error(await errorDe(res));
      setEstado("encendido");
      setMensaje({ tipo: "ok", texto: "Listo: los avisos llegarán a este dispositivo." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudieron activar los avisos" });
    } finally {
      setOcupado(false);
    }
  };

  const desactivar = async () => {
    setOcupado(true); setMensaje(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await authedFetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setEstado("apagado");
      setMensaje({ tipo: "ok", texto: "Avisos desactivados en este dispositivo." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudieron desactivar los avisos" });
    } finally {
      setOcupado(false);
    }
  };

  const probar = async () => {
    setOcupado(true); setMensaje(null);
    try {
      // En iPhone el aviso no se muestra con la app abierta: se pide que llegue unos segundos después, para salir a la
      // pantalla de inicio (ver api/push/prueba).
      const iphone = esIos({ userAgent: navigator.userAgent, toques: navigator.maxTouchPoints ?? 0 });
      const res = await authedFetch("/api/push/prueba", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ esperarS: iphone ? ESPERA_IPHONE_S : 0 }),
      });
      if (!res.ok) throw new Error(await errorDe(res));
      const { enviados, programado } = (await res.json()) as { enviados?: number; programado?: boolean };
      if (programado) {
        setMensaje({ tipo: "ok", texto: `Listo: sal ahora a la pantalla de inicio o bloquea el teléfono. El aviso llega en unos ${ESPERA_IPHONE_S} segundos (en iPhone no se muestran con la app abierta).` });
        return;
      }
      setMensaje(enviados
        ? { tipo: "ok", texto: `Aviso de prueba enviado (${enviados} ${enviados === 1 ? "dispositivo" : "dispositivos"}). Debe llegar en unos segundos.` }
        : { tipo: "error", texto: "No llegó a ningún dispositivo. Desactiva y vuelve a activar los avisos." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo mandar el aviso de prueba" });
    } finally {
      setOcupado(false);
    }
  };

  const boton = "rounded-md px-3.5 py-1.5 text-[0.82rem] font-medium transition-colors disabled:opacity-50";

  return (
    <Modal open onClose={onClose} width={440} label="Avisos">
      <div className="space-y-4 p-6 text-[0.85rem] text-[var(--text-secondary)]">
        <div className="flex items-center justify-between gap-3">
          <div className="text-base font-semibold text-[var(--text-primary)]">📲 Avisos en este dispositivo</div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg px-2 py-1.5 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            ✕
          </button>
        </div>
        <ul className="list-disc space-y-1 pl-5">
          <li>Una nueva fecha límite que debes aprobar.</li>
          <li>La respuesta a una nueva fecha que pediste.</li>
          <li>Por la mañana, cuando te toca informar en la Reunión Diaria.</li>
        </ul>

        {estado === "revisando" && <p className="text-[var(--text-muted)]">Revisando…</p>}
        {estado === "no-soportado" && (iosSinInstalar ? (
          <div className="space-y-1.5">
            <p>En iPhone los avisos solo llegan a la app instalada:</p>
            <PasosInstalarIphone navegador={iosSinInstalar} />
          </div>
        ) : (
          <p>Este navegador no recibe avisos. En Android usa la app o Chrome; en iPhone, primero agrega la app a la pantalla de inicio.</p>
        ))}
        {estado === "sin-configurar" && <p>Los avisos todavía no están configurados en el servidor.</p>}
        {estado === "bloqueado" && (
          <p>Los avisos están bloqueados para esta app. Actívalos en los ajustes del teléfono (Notificaciones → PMO CT) o en el candado de la barra de direcciones, y vuelve a abrir esta ventana.</p>
        )}
        {(estado === "apagado" || estado === "encendido") && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto">
              Estado: <b className={estado === "encendido" ? "text-[var(--ok)]" : "text-[var(--text-primary)]"}>{estado === "encendido" ? "activados" : "desactivados"}</b>
            </span>
            {estado === "apagado" ? (
              <button onClick={activar} disabled={ocupado} className={`${boton} bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]`}>Activar</button>
            ) : (
              <>
                <button onClick={probar} disabled={ocupado} className={`${boton} border border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--accent)]`}>Probar</button>
                <button onClick={desactivar} disabled={ocupado} className={`${boton} border border-[var(--border)] hover:border-[var(--bad)] hover:text-[var(--bad)]`}>Desactivar</button>
              </>
            )}
          </div>
        )}
        {mensaje && (
          <p className={mensaje.tipo === "ok" ? "text-[var(--ok)]" : "text-[var(--bad)]"}>{mensaje.texto}</p>
        )}
      </div>
    </Modal>
  );
}
