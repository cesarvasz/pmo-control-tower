// src/lib/api.ts  (cliente)
// fetch que adjunta el access token de la sesión de Supabase en Authorization y avisa de la actividad (lib/actividad.ts):
// un GET es una carga y un POST/PUT/PATCH/DELETE un guardado, así la barra de progreso y el aviso «Guardando… / ✓ Guardado»
// de la barra superior funcionan en toda la app sin que cada pantalla lo pida. Manda también el id de la pestaña
// (x-pmo-origen, lib/origenPestana.ts): con él la base firma los avisos en vivo de los cambios que hace esta pestaña.
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { empezarActividad, mensajeDeError, type TipoActividad } from "@/lib/actividad";
import { origenPestana } from "@/lib/origenPestana";

/** Access token de la sesión actual (renovado si estaba por vencer), o null sin sesión. */
export async function getAccessToken(): Promise<string | null> {
  const { data } = await getSupabaseBrowser().auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Cómo cuenta la petición en el aviso de actividad. "auto" (lo normal) la deduce del método. Una petición POST que solo LEE
 * (p. ej. pedir el enlace de descarga de un archivo) va como "carga"; una consulta repetida en segundo plano, "silenciosa".
 */
export type ActividadPeticion = "auto" | Exclude<TipoActividad, "navegacion"> | "silenciosa";

export interface OpcionesFetch extends RequestInit {
  actividad?: ActividadPeticion;
}

function tipoDe(actividad: ActividadPeticion, metodo: string): TipoActividad | null {
  if (actividad === "silenciosa") return null;
  if (actividad !== "auto") return actividad;
  return metodo === "GET" || metodo === "HEAD" ? "carga" : "guardado";
}

/** El mensaje de error del servidor ({ error }) sin consumir la respuesta (la sigue leyendo quien llamó). */
async function motivoDe(res: Response): Promise<string> {
  try {
    const j = (await res.clone().json()) as { error?: unknown };
    if (typeof j?.error === "string" && j.error) return j.error;
  } catch { /* no era JSON */ }
  return `Error ${res.status}`;
}

/** GET con la sesión que devuelve el JSON; lanza con el mensaje del servidor ({ error }) si falla. Para las recargas en vivo
 *  (components/EnVivo.tsx) va con `actividad: "silenciosa"`. */
export async function pedirJson<T>(url: string, actividad: ActividadPeticion = "auto"): Promise<T> {
  const r = await authedFetch(url, { actividad });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || `Error ${r.status}`);
  return j as T;
}

export async function authedFetch(input: string, init: OpcionesFetch = {}): Promise<Response> {
  const { actividad = "auto", ...resto } = init;
  const tipo = tipoDe(actividad, (resto.method ?? "GET").toUpperCase());
  const terminar = tipo ? empezarActividad(tipo) : null;
  try {
    const token = await getAccessToken();
    if (!token) throw new Error("Sesión no válida. Vuelve a iniciar sesión.");
    const res = await fetch(input, {
      ...resto,
      cache: "no-store",
      headers: { ...(resto.headers ?? {}), Authorization: `Bearer ${token}`, "x-pmo-origen": origenPestana() },
    });
    terminar?.(res.ok ? null : await motivoDe(res));
    return res;
  } catch (e) {
    terminar?.(mensajeDeError(e));
    throw e;
  }
}
