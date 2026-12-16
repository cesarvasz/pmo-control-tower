"use client";

// Aviso «Instala la app» arriba de cada página, solo en el teléfono y fuera de la app instalada:
//  · Android: botón para descargar el APK desde la misma web y los pasos para instalarlo.
//  · iPhone/iPad: no hay APK; los pasos para instalarla desde Safari (solo instalada recibe avisos push).
// Se cierra con ✕ y vuelve a salir a los 30 días. La lógica de cuándo mostrarlo está en lib/instalarApp.ts.

import { useState } from "react";
import {
  APK_URL, CLAVE_CERRADO, comoInstalar, esReferrerDelApk, navegadorParaInstalar, sigueOculto,
  type ComoInstalar, type Dispositivo, type NavegadorIos,
} from "@/lib/instalarApp";

const EN_EL_APK = "pmo-en-el-apk";

/** El teléfono, visto desde el navegador. Dentro del APK solo la PRIMERA página trae el referrer del APK: se recuerda en
 *  sessionStorage para las siguientes. */
function dispositivoActual(): Dispositivo | null {
  if (typeof window === "undefined") return null;
  let enElApk = false;
  try {
    if (esReferrerDelApk(document.referrer)) sessionStorage.setItem(EN_EL_APK, "1");
    enElApk = sessionStorage.getItem(EN_EL_APK) === "1";
  } catch { /* sin almacenamiento: queda el modo de pantalla */ }
  const instalada = enElApk
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia?.("(display-mode: standalone)").matches === true;
  return { userAgent: navigator.userAgent, toques: navigator.maxTouchPoints ?? 0, instalada };
}

/** iPhone/iPad fuera de la app instalada (la ventana «Avisos» muestra los pasos en vez de «no recibe avisos»). */
export function navegadorActual(): NavegadorIos | null {
  const d = dispositivoActual();
  return d ? navegadorParaInstalar(d) : null;
}

/** Qué hay que instalar en este teléfono (null en computadora o dentro de la app). Lo usa también el menú ⋯. */
export function instalacionActual(): ComoInstalar | null {
  const d = dispositivoActual();
  return d ? comoInstalar(d) : null;
}

/** El ícono de «Compartir» de Safari (cuadro con flecha hacia arriba), para que se reconozca el botón. */
function IconoCompartir() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-label="Compartir" role="img" className="inline-block align-[-2px]"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 10H5v11h14V10h-2" />
    </svg>
  );
}

/** Los pasos para iPhone, según el navegador. También los usa la ventana «Avisos». */
export function PasosInstalarIphone({ navegador }: { navegador: NavegadorIos }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiado(true);
    } catch { /* sin permiso de portapapeles: queda el texto de la dirección */ }
  };
  return (
    <ol className="ml-4 list-decimal space-y-0.5">
      {navegador === "otro" && (
        <li>
          Abre esta página en <b>Safari</b> ({window.location.host}).{" "}
          <button type="button" onClick={copiar} className="font-semibold text-[var(--accent)] underline">
            {copiado ? "Enlace copiado" : "Copiar enlace"}
          </button>
        </li>
      )}
      <li>Toca <b>Compartir</b> <IconoCompartir /> en la barra de Safari.</li>
      <li>Elige <b>Agregar a pantalla de inicio</b> → Agregar.</li>
      <li>Abre <b>PMO CT</b> desde el ícono, inicia sesión y activa los avisos en ⋯ → Avisos.</li>
    </ol>
  );
}

/** El botón de descarga del APK y los pasos para instalarlo. */
export function PasosInstalarAndroid() {
  return (
    <>
      <a href={APK_URL} download="PMO-Control-Tower.apk"
        className="mb-2 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[0.82rem] font-semibold text-white hover:bg-[var(--accent-hover)]">
        📥 Descargar la app (1.4 MB)
      </a>
      <ol className="ml-4 list-decimal space-y-0.5">
        <li>Abre el archivo descargado (en la notificación o en <b>Descargas</b>).</li>
        <li>Si Android lo pide, permite <b>instalar apps de esta fuente</b> y toca <b>Instalar</b>. Si sale «app desconocida», elige <b>Instalar de todas formas</b>.</li>
        <li>Abre <b>PMO CT</b>, inicia sesión y activa los avisos en ⋯ → Avisos.</li>
      </ol>
    </>
  );
}

export default function InstalarApp() {
  // El layout de la app solo se pinta en el navegador (antes muestra «Entrando…» hasta tener sesión), así que aquí ya
  // existe window y se puede leer al iniciar el estado sin diferencias con el HTML del servidor.
  const [como, setComo] = useState<ComoInstalar | null>(() => {
    const c = instalacionActual();
    if (!c) return null;
    try {
      return sigueOculto(localStorage.getItem(CLAVE_CERRADO), Date.now()) ? null : c;
    } catch {
      return c;
    }
  });
  if (!como) return null;

  const cerrar = () => {
    try { localStorage.setItem(CLAVE_CERRADO, String(Date.now())); } catch { /* modo privado: solo se oculta ahora */ }
    setComo(null);
  };

  return (
    <div
      className="relative mb-4 rounded-lg border px-4 py-3 pr-10 text-[0.82rem] print:hidden"
      style={{ background: "var(--bg-accent-soft)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
      role="note"
    >
      <button type="button" onClick={cerrar} aria-label="Cerrar" className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]">
        ✕
      </button>
      <p className="mb-1.5">
        <strong className="text-[var(--text-primary)]">Instala la app en tu {como === "android" ? "Android" : "iPhone"}</strong>{" "}
        para abrirla desde la pantalla de inicio y recibir avisos.
      </p>
      {como === "android" ? <PasosInstalarAndroid /> : <PasosInstalarIphone navegador={como === "iphone-safari" ? "safari" : "otro"} />}
    </div>
  );
}
