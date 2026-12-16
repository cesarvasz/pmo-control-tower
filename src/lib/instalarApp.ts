// Aviso «Instala la app»: cuándo mostrarlo y cómo (la parte pura; el aviso está en components/InstalarApp.tsx).
//  · Android: se descarga el APK desde la misma web (public/descargas) y se instala.
//  · iPhone/iPad: no hay APK; la app se instala desde Safari («Agregar a pantalla de inicio») y solo así recibe avisos push
//    (iOS 16.4+).
// Dentro de la app ya instalada (el APK, o el ícono de la pantalla de inicio) no sale nada.

export interface Dispositivo {
  userAgent: string;
  /** navigator.maxTouchPoints: el iPad se presenta como Mac de escritorio, pero con pantalla táctil. */
  toques: number;
  /** Abierta como app: el APK (TWA) o el ícono de la pantalla de inicio. */
  instalada: boolean;
}

export type NavegadorIos = "safari" | "otro";
export type ComoInstalar = "android" | "iphone-safari" | "iphone-otro";

/** Dónde vive el APK (public/descargas). Al sacar una versión nueva del APK se reemplaza este archivo. */
export const APK_URL = "/descargas/pmo-control-tower.apk";

/** Los navegadores de iOS que no son Safari se identifican así en el user agent (Chrome, Firefox, Edge, Opera, la app
 *  de Google y las vistas web dentro de otras apps, que no traen «Safari/»). */
const NO_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo/i;

export function esIos({ userAgent, toques }: Pick<Dispositivo, "userAgent" | "toques">): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && toques > 1; // iPad con iPadOS 13+
}

export const esAndroid = (userAgent: string) => /Android/i.test(userAgent);

/** null = no se muestra el aviso (no es iOS, o ya se abrió desde el ícono). */
export function navegadorParaInstalar(d: Dispositivo): NavegadorIos | null {
  if (d.instalada || !esIos(d)) return null;
  return NO_SAFARI.test(d.userAgent) || !/Safari\//.test(d.userAgent) ? "otro" : "safari";
}

/** null = no hay nada que instalar aquí (computadora, o ya está en la app). */
export function comoInstalar(d: Dispositivo): ComoInstalar | null {
  if (d.instalada) return null;
  const ios = navegadorParaInstalar(d);
  if (ios) return ios === "safari" ? "iphone-safari" : "iphone-otro";
  return esAndroid(d.userAgent) ? "android" : null;
}

/** El APK abre la web con este «referrer» la primera vez (Trusted Web Activity, paquete com.c807.pmo). */
export const esReferrerDelApk = (referrer: string) => referrer.startsWith("android-app://com.c807.pmo");

/** Tras cerrar el aviso, vuelve a salir pasado este tiempo (por si no la instaló). */
export const OCULTO_POR_MS = 30 * 24 * 60 * 60 * 1000;
export const CLAVE_CERRADO = "pmo-instalar-app-cerrado";

export function sigueOculto(cerradoEn: string | null, ahora: number): boolean {
  const t = Number(cerradoEn);
  return Number.isFinite(t) && t > 0 && ahora - t < OCULTO_POR_MS;
}
