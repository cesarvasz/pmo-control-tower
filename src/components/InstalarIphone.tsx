"use client";

// Aviso «Instala la app en tu iPhone» (solo en iPhone/iPad, fuera de la app instalada): en iOS no hay APK; la app se
// instala desde Safari y solo instalada recibe avisos push. Se cierra con ✕ y vuelve a salir a los 30 días.
// La lógica de cuándo mostrarlo está en lib/instalarIphone.ts.

import { useState } from "react";
import { CLAVE_CERRADO, navegadorParaInstalar, sigueOculto, type NavegadorIos } from "@/lib/instalarIphone";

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

/** Cómo se detecta el teléfono (solo en el navegador). */
export function navegadorActual(): NavegadorIos | null {
  if (typeof window === "undefined") return null;
  const instalada = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia?.("(display-mode: standalone)").matches === true;
  return navegadorParaInstalar({ userAgent: navigator.userAgent, toques: navigator.maxTouchPoints ?? 0, instalada });
}

/** Los pasos, según el navegador. También los usa la ventana «Avisos» cuando el iPhone no recibe avisos. */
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

export default function InstalarIphone() {
  // El layout de la app solo se pinta en el navegador (antes muestra «Entrando…» hasta tener sesión), así que aquí ya
  // existe window y se puede leer al iniciar el estado sin diferencias con el HTML del servidor.
  const [navegador, setNavegador] = useState<NavegadorIos | null>(() => {
    const n = navegadorActual();
    if (!n) return null;
    try {
      return sigueOculto(localStorage.getItem(CLAVE_CERRADO), Date.now()) ? null : n;
    } catch {
      return n;
    }
  });
  if (!navegador) return null;

  const cerrar = () => {
    try { localStorage.setItem(CLAVE_CERRADO, String(Date.now())); } catch { /* modo privado: solo se oculta ahora */ }
    setNavegador(null);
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
        <strong className="text-[var(--text-primary)]">Instala la app en tu iPhone</strong> para abrirla desde la pantalla de inicio y recibir avisos.
      </p>
      <PasosInstalarIphone navegador={navegador} />
    </div>
  );
}
