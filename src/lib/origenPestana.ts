// src/lib/origenPestana.ts  (cliente)
// Un id por pestaña del navegador, para los avisos en vivo (lib/enVivo.ts): authedFetch lo manda en la cabecera
// x-pmo-origen, el servidor lo pasa a la base con cada escritura (lib/supabase-admin.ts) y el trigger lo copia en el
// aviso. Así una pestaña reconoce los avisos de sus propios cambios, que ya tiene en pantalla.
//
// No identifica a nadie: es aleatorio, vive solo en memoria y cambia al recargar la página.
import { FORMATO_ORIGEN } from "@/lib/enVivoTablas";

let origen: string | null = null;

function aleatorio(): string {
  // randomUUID solo existe en contextos seguros (https o localhost); la app por IP de la red local no lo tiene.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** El id de esta pestaña (el mismo durante toda la vida de la página). */
export function origenPestana(): string {
  if (origen) return origen;
  const id = aleatorio();
  origen = FORMATO_ORIGEN.test(id) ? id : `pestana-${Date.now().toString(36)}`;
  return origen;
}
