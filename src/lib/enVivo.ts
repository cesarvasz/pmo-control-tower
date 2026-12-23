// src/lib/enVivo.ts  (cliente)
// Avisos en vivo: la conexión de esta pestaña al canal privado de Supabase Realtime por donde la base avisa qué cambió
// (los triggers de supabase/migrations/20261222170000_avisos_en_vivo.sql), y el reparto de esos avisos a las pantallas.
// El aviso no trae datos —solo la tabla, el tablero y qué pestaña hizo el cambio—: cada pantalla vuelve a pedir lo suyo a
// /api con los permisos de siempre. Si le toca lo decide lib/enVivoTablas.ts; cuándo pedirlo, lib/enVivoRecarga.ts; el
// gancho de React que junta todo es useRecargaEnVivo (components/EnVivo.tsx).
//
// Una sola conexión por pestaña, la abre <ConexionEnVivo/> en el layout. Cada vez que queda conectada después de haberse
// caído (red, laptop dormida, servidor) avisa a las pantallas para que se pongan al día: mientras tanto pudieron perderse avisos.

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { cambioDeAviso, TEMA_CAMBIOS, type Cambio } from "@/lib/enVivoTablas";
import { origenPestana } from "@/lib/origenPestana";
import { alTerminarGuardados, leerActividad, leerGuardadosIniciados } from "@/lib/actividad";
import type { EntornoRecarga } from "@/lib/enVivoRecarga";

/** apagado = sin sesión con rol (no se conecta). sin-conexion = se cayó y se está reintentando solo. */
export type EstadoEnVivo = "apagado" | "conectando" | "conectado" | "sin-conexion";

let estado: EstadoEnVivo = "apagado";
let canal: RealtimeChannel | null = null;
/** Sube cada vez que se abre o se cierra la conexión: lo de una conexión vieja que llegue tarde se ignora. */
let generacion = 0;
let encendidos = 0;
let apagarPendiente: ReturnType<typeof setTimeout> | null = null;
/** ¿Esta conexión ya quedó suscrita alguna vez? (la siguiente suscripción es una reconexión) */
let yaConectada = false;

const oyentesCambio = new Set<(c: Cambio) => void>();
const oyentesReconexion = new Set<() => void>();
const oyentesEstado = new Set<() => void>();

function ponerEstado(nuevo: EstadoEnVivo) {
  if (nuevo === estado) return;
  estado = nuevo;
  for (const f of [...oyentesEstado]) f();
}

async function conectar() {
  const mia = ++generacion;
  yaConectada = false;
  ponerEstado("conectando");
  const sb = getSupabaseBrowser();
  // El canal es privado: entra con el token de la sesión (la política de realtime.messages pide un usuario con rol).
  try { await sb.realtime.setAuth(); } catch { /* sin token: el canal lo rechaza y se reintenta solo */ }
  if (mia !== generacion) return;
  const c = sb.channel(TEMA_CAMBIOS, { config: { private: true } });
  c.on("broadcast", { event: "cambio" }, (mensaje) => {
    if (mia !== generacion) return;
    const cambio = cambioDeAviso((mensaje as { payload?: unknown }).payload, origenPestana());
    if (cambio) for (const f of [...oyentesCambio]) f(cambio);
  });
  c.subscribe((status) => {
    if (mia !== generacion) return;
    if (status === "SUBSCRIBED") {
      const reconexion = yaConectada;
      yaConectada = true;
      ponerEstado("conectado");
      if (reconexion) for (const f of [...oyentesReconexion]) f();
    } else {
      ponerEstado("sin-conexion"); // CHANNEL_ERROR, TIMED_OUT, CLOSED: Realtime reintenta solo
    }
  });
  canal = c;
}

function desconectar() {
  generacion += 1;
  const c = canal;
  canal = null;
  yaConectada = false;
  ponerEstado("apagado");
  if (c) void getSupabaseBrowser().removeChannel(c);
}

/** Abre la conexión de esta pestaña (si no estaba abierta). Devuelve con qué soltarla: se cierra cuando nadie la usa. */
export function encenderEnVivo(): () => void {
  encendidos += 1;
  if (apagarPendiente !== null) { clearTimeout(apagarPendiente); apagarPendiente = null; }
  if (!canal && estado === "apagado") void conectar();
  let soltada = false;
  return () => {
    if (soltada) return;
    soltada = true;
    encendidos -= 1;
    // Un momento de gracia: en desarrollo React monta, desmonta y vuelve a montar; así no se cierra y abre de gusto.
    if (encendidos === 0) {
      apagarPendiente = setTimeout(() => {
        apagarPendiente = null;
        if (encendidos === 0) desconectar();
      }, 1_000);
    }
  };
}

/** Recibe cada aviso de la base (ya validado). Devuelve con qué dejar de escuchar. */
export function escucharCambios(f: (c: Cambio) => void): () => void {
  oyentesCambio.add(f);
  return () => { oyentesCambio.delete(f); };
}

/** Se llama cada vez que la conexión vuelve después de caerse: pudieron perderse avisos, hay que ponerse al día. */
export function escucharReconexion(f: () => void): () => void {
  oyentesReconexion.add(f);
  return () => { oyentesReconexion.delete(f); };
}

export function suscribirEstadoEnVivo(f: () => void): () => void {
  oyentesEstado.add(f);
  return () => { oyentesEstado.delete(f); };
}

export const leerEstadoEnVivo = (): EstadoEnVivo => estado;

/** El entorno real de lib/enVivoRecarga.ts: relojes, pestaña visible y guardados de esta pestaña (lib/actividad.ts). */
export const entornoNavegador: EntornoRecarga = {
  ahora: () => Date.now(),
  programar(f, ms) {
    const id = setTimeout(f, ms);
    return () => clearTimeout(id);
  },
  visible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
  alVerse(f) {
    const alCambiar = () => {
      if (document.visibilityState === "hidden") return;
      quitar();
      f();
    };
    const quitar = () => document.removeEventListener("visibilitychange", alCambiar);
    document.addEventListener("visibilitychange", alCambiar);
    return quitar;
  },
  guardando: () => leerActividad().guardado > 0,
  guardadosIniciados: leerGuardadosIniciados,
  alTerminarGuardados,
};
