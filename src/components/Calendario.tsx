"use client";

// Calendario de un mes para elegir una fecha (se usa dentro de un Popover). Solo presentación: el valor y lo que pasa al elegir lo manejan quienes
// lo usan; aquí solo se guarda qué mes se está viendo y qué día tiene el foco del teclado. Lunes primero, así los fines de semana quedan juntos
// a la derecha. Fines de semana en azul y festivos en rojo (con su nombre al pasar el mouse), hoy con un aro y el elegido relleno.
// Colores en variables CSS (globals.css, bloque CALENDARIO) para que sigan el tema claro y el oscuro.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ASUETOS_POR_ANIO } from "@/lib/holidays";

const SEMANA = ["L", "M", "M", "J", "V", "S", "D"];
const SEMANA_LARGA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const ASUETOS = new Map(ASUETOS_POR_ANIO.flatMap((g) => g.asuetos.map((a) => [a.date, a] as const)));

const dos = (n: number) => String(n).padStart(2, "0");
const aIso = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const deIso = (s: string | null | undefined): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const nombreMes = (d: Date) => d.toLocaleDateString("es-GT", { month: "long" });

export interface PropsCalendario {
  /** Fecha elegida (yyyy-mm-dd). */
  valor: string | null;
  onElegir(iso: string): void;
  /** Con esto aparece «Vaciar» abajo. */
  onVaciar?(): void;
  /** Rango a resaltar (el CPM): los días de en medio llevan una barrita. */
  rango?: { desde: string | null; hasta: string | null };
  /** Mes que se ve al abrir si no hay valor (yyyy-mm-dd); sin él, el mes de hoy. */
  mesInicial?: string | null;
  /** Oculta los botones «Hoy» / «Vaciar» (cuando quien lo usa ya tiene los suyos). */
  sinPie?: boolean;
  /** Solo se eligen días dentro de estos límites (yyyy-mm-dd, incluidos); los de fuera se ven apagados y no se pueden elegir. */
  limites?: { min?: string | null; max?: string | null };
}

export default function Calendario({ valor, onElegir, onVaciar, rango, mesInicial, sinPie, limites }: PropsCalendario) {
  const hoy = aIso(new Date());
  const base = deIso(valor) ?? deIso(mesInicial) ?? new Date();
  const [vista, setVista] = useState({ a: base.getFullYear(), m: base.getMonth() });
  const [foco, setFoco] = useState<string>(valor ?? hoy);
  const rejilla = useRef<HTMLDivElement>(null);
  const moverFoco = useRef(false);

  // Tras moverse con el teclado, el botón del día nuevo recibe el foco (ya está pintado el mes correcto).
  useEffect(() => {
    if (!moverFoco.current) return;
    moverFoco.current = false;
    rejilla.current?.querySelector<HTMLButtonElement>(`[data-iso="${foco}"]`)?.focus();
  }, [foco, vista]);

  const primero = new Date(vista.a, vista.m, 1);
  const vacios = (primero.getDay() + 6) % 7; // lunes = 0
  const diasMes = new Date(vista.a, vista.m + 1, 0).getDate();
  const delMes = (iso: string) => iso.startsWith(`${vista.a}-${dos(vista.m + 1)}-`);
  // Con una sola parada del Tab en la rejilla: el día con foco si es de este mes; si no, el elegido, hoy o el 1.º.
  const tabulable = delMes(foco) ? foco : valor && delMes(valor) ? valor : delMes(hoy) ? hoy : aIso(primero);

  const irMes = (delta: number) => setVista((v) => { const d = new Date(v.a, v.m + delta, 1); return { a: d.getFullYear(), m: d.getMonth() }; });
  const irA = (d: Date) => { moverFoco.current = true; setFoco(aIso(d)); setVista({ a: d.getFullYear(), m: d.getMonth() }); };

  function teclado(e: KeyboardEvent<HTMLButtonElement>, iso: string) {
    const d = deIso(iso)!;
    const mueve = (dias: number) => { e.preventDefault(); irA(new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias)); };
    switch (e.key) {
      case "ArrowLeft": return mueve(-1);
      case "ArrowRight": return mueve(1);
      case "ArrowUp": return mueve(-7);
      case "ArrowDown": return mueve(7);
      case "Home": return mueve(-((d.getDay() + 6) % 7));
      case "End": return mueve(6 - ((d.getDay() + 6) % 7));
      case "PageUp": e.preventDefault(); return irA(new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth(), 0).getDate())));
      case "PageDown": e.preventDefault(); return irA(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate())));
    }
  }

  const fuera = (iso: string) => (!!limites?.min && iso < limites.min) || (!!limites?.max && iso > limites.max);
  const desde = rango?.desde ?? null;
  const hasta = rango?.hasta ?? null;
  const celdas: (number | null)[] = [...Array<null>(vacios).fill(null), ...Array.from({ length: diasMes }, (_, i) => i + 1)];

  return (
    <div role="group" aria-label="Calendario" className="select-none px-1 pb-1 pt-0.5">
      {/* Mes y año */}
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="cal-nav" onClick={() => irMes(-1)} aria-label="Mes anterior" title="Mes anterior">‹</button>
        <div className="text-[0.95rem] leading-none" aria-live="polite">
          <span className="font-semibold capitalize text-[var(--text-primary)]">{nombreMes(primero)}</span>{" "}
          <span className="font-normal text-[var(--text-secondary)]">{vista.a}</span>
        </div>
        <button type="button" className="cal-nav" onClick={() => irMes(1)} aria-label="Mes siguiente" title="Mes siguiente">›</button>
      </div>

      {/* Días de la semana */}
      <div className="mb-1 grid grid-cols-7 gap-1">
        {SEMANA.map((l, i) => (
          <div key={i} className="py-1 text-center text-[0.68rem] font-semibold uppercase tracking-wide text-[var(--text-secondary)]" title={SEMANA_LARGA[i]}>{l}</div>
        ))}
      </div>

      {/* Días */}
      <div ref={rejilla} className="grid grid-cols-7 gap-1">
        {celdas.map((dia, i) => {
          if (dia === null) return <div key={`v${i}`} aria-hidden />;
          const iso = aIso(new Date(vista.a, vista.m, dia));
          const col = i % 7;
          const finde = col >= 5;
          const asueto = ASUETOS.get(iso);
          const elegido = iso === valor;
          const enRango = !!desde && !!hasta && iso >= desde && iso <= hasta;
          const bloqueado = fuera(iso);
          const nombre = asueto ? (asueto.note ? `${asueto.name} · ${asueto.note}` : asueto.name) : null;
          return (
            <button
              key={iso} type="button" className="cal-dia" data-iso={iso}
              data-finde={finde ? "" : undefined} data-festivo={asueto && !asueto.medioDia ? "" : undefined} data-hoy={iso === hoy ? "" : undefined} data-enrango={enRango ? "" : undefined}
              data-borde={col <= 1 ? "izq" : col >= 5 ? "der" : undefined}
              aria-pressed={elegido} tabIndex={iso === tabulable ? 0 : -1} disabled={bloqueado}
              aria-label={`${SEMANA_LARGA[col]} ${dia} de ${nombreMes(primero)} de ${vista.a}${nombre ? `, ${asueto?.medioDia ? "medio día" : "festivo"}: ${nombre}` : finde ? ", fin de semana" : ""}${iso === hoy ? ", hoy" : ""}`}
              onClick={() => { if (bloqueado) return; setFoco(iso); onElegir(iso); }} onKeyDown={(e) => teclado(e, iso)} onFocus={() => setFoco(iso)}
            >
              {dia}
              {nombre && <span className="cal-tip" role="tooltip">{nombre}</span>}
            </button>
          );
        })}
      </div>

      {/* Leyenda */}
      <div className="mt-3 flex items-center justify-center gap-4 text-[0.68rem] text-[var(--text-secondary)]">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[4px]" style={{ background: "var(--cal-finde-fg)" }} />Fin de semana</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[4px]" style={{ background: "var(--cal-fest-fg)" }} />Festivo</span>
      </div>

      {/* Acciones */}
      {!sinPie && (
        <div className="mt-2 flex items-center justify-between border-t pt-2" style={{ borderColor: "var(--border)" }}>
          <button type="button" className="rounded-md px-2 py-1 text-[0.75rem] font-semibold text-[var(--accent-light)] transition-colors hover:bg-[var(--bg-hover)]" onClick={() => onElegir(hoy)}>Hoy</button>
          {onVaciar && <button type="button" className="rounded-md px-2 py-1 text-[0.75rem] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]" onClick={onVaciar}>Vaciar</button>}
        </div>
      )}
    </div>
  );
}
