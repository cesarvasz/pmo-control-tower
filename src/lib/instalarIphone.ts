// Aviso «Instala la app en tu iPhone»: en iPhone/iPad no hay APK; la app se instala desde Safari («Agregar a pantalla de
// inicio») y solo así recibe avisos push (iOS 16.4+). Aquí, la lógica pura de cuándo mostrarlo (ver InstalarIphone.tsx).

export interface Dispositivo {
  userAgent: string;
  /** navigator.maxTouchPoints: el iPad se presenta como Mac de escritorio, pero con pantalla táctil. */
  toques: number;
  /** Abierta desde el ícono de la pantalla de inicio (navigator.standalone o display-mode: standalone). */
  instalada: boolean;
}

export type NavegadorIos = "safari" | "otro";

/** Los navegadores de iOS que no son Safari se identifican así en el user agent (Chrome, Firefox, Edge, Opera, la app
 *  de Google y las vistas web dentro de otras apps, que no traen «Safari/»). */
const NO_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo/i;

export function esIos({ userAgent, toques }: Pick<Dispositivo, "userAgent" | "toques">): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && toques > 1; // iPad con iPadOS 13+
}

/** null = no se muestra el aviso (no es iOS, o ya se abrió desde el ícono). */
export function navegadorParaInstalar(d: Dispositivo): NavegadorIos | null {
  if (d.instalada || !esIos(d)) return null;
  return NO_SAFARI.test(d.userAgent) || !/Safari\//.test(d.userAgent) ? "otro" : "safari";
}

/** Tras cerrar el aviso, vuelve a salir pasado este tiempo (por si no lo instaló). */
export const OCULTO_POR_MS = 30 * 24 * 60 * 60 * 1000;
export const CLAVE_CERRADO = "pmo-instalar-iphone-cerrado";

export function sigueOculto(cerradoEn: string | null, ahora: number): boolean {
  const t = Number(cerradoEn);
  return Number.isFinite(t) && t > 0 && ahora - t < OCULTO_POR_MS;
}
