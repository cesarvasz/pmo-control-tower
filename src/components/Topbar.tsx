"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useData } from "@/context/DataContext";
import AsuetosModal from "@/components/AsuetosModal";
import CalcHabilesModal from "@/components/CalcHabilesModal";
import Modal from "@/components/Modal";
import AvisosPushModal from "@/components/AvisosPushModal";
import { instalacionActual } from "@/components/InstalarApp";
import { APK_URL } from "@/lib/instalarApp";
import { CambiarPasswordForm } from "@/components/CuentaPantallas";
import { IndicadorActividad } from "@/components/Actividad";

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Control Tower", subtitle: "Resumen de portafolios PMO" },
  "/iniciativas": { title: "Iniciativas", subtitle: "Board de iniciativas PMO · Monday.com" },
  "/req": { title: "PML", subtitle: "Requerimientos VALOR Lite · Monday.com" },
  "/proyectos": { title: "Proyectos", subtitle: "Portafolios de proyectos · Monday.com" },
  "/usuarios": { title: "Usuarios", subtitle: "Gestión de usuarios y asignación de roles" },
  "/roles": { title: "Roles", subtitle: "Roles, permisos y grupos" },
  "/grupos": { title: "Grupos", subtitle: "Organiza las páginas del menú lateral" },
};

const THEME_KEY = "pmo-theme";

type Theme = "dark" | "light" | "c807" | "rose" | "ironman";
const THEMES: Theme[] = ["dark", "light", "c807", "rose", "ironman"];
const THEME_META: Record<Theme, { icon: string; label: string }> = {
  dark: { icon: "🌙", label: "Oscuro" },
  light: { icon: "☀️", label: "Claro" },
  c807: { icon: "🌿", label: "C807 (VALOR)" },
  rose: { icon: "🌸", label: "Rose" },
  ironman: { icon: "🦾", label: "Iron Man" },
};

interface TopbarProps {
  onMenuClick?: () => void;
}

export default function Topbar({ onMenuClick }: TopbarProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { data } = useData();
  const meta = PAGE_META[pathname] ?? { title: "PMO Dashboard", subtitle: "" };

  const [theme, setTheme] = useState<Theme>("dark");
  const [showAsuetos, setShowAsuetos] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showAvisos, setShowAvisos] = useState(false);
  // Teléfono: las acciones secundarias van en un menú «⋯» para que la barra no desborde.
  const [menuMovil, setMenuMovil] = useState(false);
  // Android en el navegador (no dentro del APK): el menú ofrece descargar la app (ver components/InstalarApp).
  const [androidSinApp] = useState(() => instalacionActual() === "android");

  // Inicializa el tema desde localStorage/preferencia del sistema al montar.
  // localStorage solo existe en el cliente, por eso debe leerse en un efecto
  // (no en el inicializador de useState, que correría también en SSR).
  useEffect(() => {
    const saved = localStorage.getItem(THEME_KEY) as Theme | null;
    const sys = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    const initial = saved && THEMES.includes(saved) ? saved : sys;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincronización inicial desde un sistema externo (localStorage)
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  // Cicla entre los temas: Oscuro → Claro → C807 → Rose → Iron Man → Oscuro…
  const cycleTheme = () => {
    const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(THEME_KEY, next);
  };

  const lastUpdate = data?.fetchedAt
    ? `Actualizado: ${data.fetchedAt.toLocaleString("es-GT", {
        dateStyle: "short",
        timeStyle: "medium",
      })}`
    : "";

  return (
    <header
      className="sticky top-0 z-50 flex items-center justify-between gap-2 border-b bg-[var(--bg-surface)] px-3 py-2.5 transition-colors md:px-8 md:py-4"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {/* Hamburger — solo móvil */}
        <button
          onClick={onMenuClick}
          title="Menú"
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] md:hidden"
          style={{ borderColor: "var(--border)" }}
        >
          ☰
        </button>
        <div className="min-w-0">
          <div className="truncate text-[1rem] font-semibold text-[var(--text-primary)] md:text-[1.15rem]">
            {meta.title}
          </div>
          <div className="hidden text-[0.78rem] text-[var(--text-muted)] sm:block">{meta.subtitle}</div>
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 text-[0.8rem] text-[var(--text-muted)] md:gap-3">
        {/* «Guardando… → ✓ Guardado / ✕ No se guardó» y «Cargando…» de toda la app (lib/actividad.ts). */}
        <IndicadorActividad />
        {lastUpdate && (
          <span className="hidden text-[var(--text-muted)] md:inline">{lastUpdate}</span>
        )}
        {user?.email && (
          <span className="hidden text-[var(--text-secondary)] sm:inline">{user.email}</span>
        )}
        <button
          onClick={() => setShowCalc(true)}
          title="Calculadora de días hábiles"
          className="hidden h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
          style={{ borderColor: "var(--border)" }}
        >
          🧮
        </button>
        <button
          onClick={() => setShowAsuetos(true)}
          title="Asuetos oficiales de Guatemala 2026"
          className="hidden h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
          style={{ borderColor: "var(--border)" }}
        >
          🌴
        </button>
        <button
          onClick={cycleTheme}
          title={`Tema: ${THEME_META[theme].label} · clic para cambiar`}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
          style={{ borderColor: "var(--border)" }}
        >
          {THEME_META[theme].icon}
        </button>
        <button
          onClick={() => window.location.reload()}
          title="Recarga la página completa (igual que F5)"
          aria-label="Actualizar"
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[0.9rem] text-white transition-colors hover:bg-[var(--accent-hover)] md:h-auto md:w-auto md:rounded-md md:px-3.5 md:py-1.5 md:text-[0.8rem]"
        >
          ↻<span className="hidden md:inline">&nbsp;Actualizar</span>
        </button>
        <button
          onClick={() => setShowAvisos(true)}
          title="Avisos en este dispositivo (fechas por aprobar, respuestas, tu turno en la Reunión Diaria)"
          className="hidden h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
          style={{ borderColor: "var(--border)" }}
        >
          📲
        </button>
        <button
          onClick={() => setShowPassword(true)}
          title="Cambiar contraseña"
          className="hidden h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
          style={{ borderColor: "var(--border)" }}
        >
          🔑
        </button>
        <button
          onClick={() => logout()}
          className="hidden rounded-md border px-3 py-1.5 text-[0.8rem] text-[var(--text-secondary)] transition-colors hover:border-[#ef4444] hover:text-[#ef4444] md:block"
          style={{ borderColor: "var(--border)" }}
        >
          Salir
        </button>
        {/* Teléfono: menú con las acciones secundarias. */}
        <div className="relative md:hidden">
          <button
            onClick={() => setMenuMovil((v) => !v)}
            aria-label="Más opciones"
            aria-expanded={menuMovil}
            className="flex h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[1.1rem] leading-none text-[var(--text-secondary)]"
            style={{ borderColor: "var(--border)" }}
          >
            ⋯
          </button>
          {menuMovil && (
            <>
              <div className="fixed inset-0 z-[60]" onClick={() => setMenuMovil(false)} />
              <div
                role="menu"
                className="absolute right-0 top-10 z-[61] w-60 overflow-hidden rounded-xl border py-1 shadow-2xl"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}
              >
                {user?.email && (
                  <div className="truncate border-b px-3.5 py-2 text-[0.75rem] text-[var(--text-muted)]" style={{ borderColor: "var(--border)" }}>
                    {user.email}
                  </div>
                )}
                {[
                  { icono: "🧮", texto: "Calculadora de días hábiles", accion: () => setShowCalc(true) },
                  { icono: "🌴", texto: "Asuetos de Guatemala", accion: () => setShowAsuetos(true) },
                  { icono: THEME_META[theme].icon, texto: `Tema: ${THEME_META[theme].label}`, accion: cycleTheme, sigueAbierto: true },
                  { icono: "📲", texto: "Avisos", accion: () => setShowAvisos(true) },
                  ...(androidSinApp ? [{ icono: "📥", texto: "Descargar la app (Android)", accion: () => { window.location.href = APK_URL; } }] : []),
                  { icono: "🔑", texto: "Cambiar contraseña", accion: () => setShowPassword(true) },
                  { icono: "⎋", texto: "Salir", accion: () => logout() },
                ].map((o) => (
                  <button
                    key={o.texto}
                    role="menuitem"
                    onClick={() => { o.accion(); if (!o.sigueAbierto) setMenuMovil(false); }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[0.85rem] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    <span className="w-5 text-center">{o.icono}</span>
                    {o.texto}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {showAsuetos && <AsuetosModal onClose={() => setShowAsuetos(false)} />}
      {showCalc && <CalcHabilesModal onClose={() => setShowCalc(false)} />}
      {showAvisos && <AvisosPushModal onClose={() => setShowAvisos(false)} />}
      <Modal open={showPassword} onClose={() => setShowPassword(false)} width={420} label="Cambiar contraseña">
        <div className="p-6">
          <div className="mb-4 text-base font-semibold text-[var(--text-primary)]">Cambiar contraseña</div>
          <CambiarPasswordForm onListo={() => setShowPassword(false)} />
        </div>
      </Modal>
    </header>
  );
}
