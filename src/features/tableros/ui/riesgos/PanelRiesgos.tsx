"use client";

// Panel de arriba de la pestaña Riesgos (2026-12-29): la matriz Probabilidad × Impacto (cuántos riesgos abiertos hay en cada
// casilla, pintada por nivel de criticidad) y la tabla de niveles del PMIS (Alta 6–9 · Media 3–4 · Baja 1–2, con lo que pide cada
// uno y una barra con cuántos hay), más los avisos de las reglas: mitigación vencida, Alta sin plan y materializados. Un clic en
// una casilla o en un nivel filtra la tabla de abajo. Los colores son los de estado del tema (--bad / --warn / --ok).

import {
  codigoRiesgo, NIVELES_CRITICIDAD, NIVELES_IMPACTO, NIVELES_PROBABILIDAD, nivelCriticidad,
  type Nivel, type NivelCriticidad, type ResumenRiesgos, type Riesgo,
} from "../../dominio/riesgos";
import { COLOR_CRITICIDAD, tintaCriticidad } from "./piezas";

export type FiltroRiesgos = { tipo: "celda"; probabilidad: Nivel; impacto: Nivel } | { tipo: "nivel"; nivel: NivelCriticidad } | null;

const COLOR = COLOR_CRITICIDAD;
/** Fondo de una casilla: el color lleno si tiene riesgos; si está vacía, un tinte que deja ver la zona (Alta, Media, Baja) sin competir. */
const fondo = (n: NivelCriticidad, lleno: boolean) => (lleno ? COLOR[n] : `color-mix(in srgb, ${COLOR[n]} 20%, transparent)`);

const NIVELES: Nivel[] = [1, 2, 3];
const TITULO = "text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]";

function Matriz({ resumen, filtro, onFiltro }: { resumen: ResumenRiesgos<Riesgo>; filtro: FiltroRiesgos; onFiltro: (f: FiltroRiesgos) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={TITULO}>Matriz de riesgos abiertos</span>
      <div className="flex items-stretch gap-1.5">
        <span className="flex items-center text-[0.68rem] font-semibold text-[var(--text-muted)] [writing-mode:vertical-rl] rotate-180">Probabilidad</span>
        <div className="grid grid-cols-[auto_repeat(3,minmax(52px,64px))] gap-[3px]">
          {[...NIVELES].reverse().map((p) => (
            <div key={p} className="contents">
              <span className="flex items-center justify-end pr-1.5 text-[0.7rem] text-[var(--text-secondary)]">{NIVELES_PROBABILIDAD[p]}</span>
              {NIVELES.map((i) => {
                const lista = resumen.matriz[p][i];
                const valor = p * i;
                const nivel = nivelCriticidad(valor);
                const elegida = filtro?.tipo === "celda" && filtro.probabilidad === p && filtro.impacto === i;
                const detalle = lista.length ? lista.map((r) => `${codigoRiesgo(r.numero)} ${r.nombre}`).join("\n") : "Sin riesgos abiertos";
                return (
                  <button key={i} type="button" disabled={!lista.length}
                    onClick={() => onFiltro(elegida ? null : { tipo: "celda", probabilidad: p, impacto: i })}
                    title={`Probabilidad ${NIVELES_PROBABILIDAD[p]} × Impacto ${NIVELES_IMPACTO[i]} = ${valor} (${nivel})\n${detalle}`}
                    aria-label={`Probabilidad ${NIVELES_PROBABILIDAD[p]}, impacto ${NIVELES_IMPACTO[i]}: ${lista.length} riesgos`}
                    aria-pressed={elegida}
                    className="relative flex h-[46px] items-center justify-center rounded-md transition-shadow enabled:cursor-pointer enabled:hover:shadow-md disabled:cursor-default"
                    style={{
                      background: fondo(nivel, lista.length > 0),
                      border: `1px solid color-mix(in srgb, ${COLOR[nivel]} ${lista.length ? 100 : 45}%, transparent)`,
                      boxShadow: elegida ? "0 0 0 2px var(--bg-surface), 0 0 0 4px var(--text-primary)" : undefined,
                    }}>
                    <span className="absolute left-1 top-0.5 text-[0.6rem] font-semibold" style={{ color: lista.length ? tintaCriticidad(nivel) : "var(--text-secondary)" }}>{valor}</span>
                    <span className="text-[1.05rem] font-extrabold" style={{ color: lista.length ? tintaCriticidad(nivel) : "transparent" }}>{lista.length || "·"}</span>
                  </button>
                );
              })}
            </div>
          ))}
          <span />
          {NIVELES.map((i) => <span key={i} className="pt-0.5 text-center text-[0.7rem] text-[var(--text-secondary)]">{NIVELES_IMPACTO[i]}</span>)}
          <span />
          <span className="col-span-3 text-center text-[0.68rem] font-semibold text-[var(--text-muted)]">Impacto</span>
        </div>
      </div>
    </div>
  );
}

function Niveles({ resumen, filtro, onFiltro }: { resumen: ResumenRiesgos<Riesgo>; filtro: FiltroRiesgos; onFiltro: (f: FiltroRiesgos) => void }) {
  const maximo = Math.max(1, ...Object.values(resumen.porNivel));
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className={TITULO}>Criticidad · qué pide cada nivel</span>
      <div className="flex flex-col">
        {NIVELES_CRITICIDAD.map(({ nivel, puntaje, accion }) => {
          const n = resumen.porNivel[nivel];
          const elegido = filtro?.tipo === "nivel" && filtro.nivel === nivel;
          return (
            <button key={nivel} type="button" disabled={!n} onClick={() => onFiltro(elegido ? null : { tipo: "nivel", nivel })}
              aria-pressed={elegido} aria-label={`${nivel} (${puntaje}): ${n} riesgos abiertos. ${accion}`}
              className="grid grid-cols-[86px_40px_minmax(0,1fr)_minmax(80px,140px)] items-center gap-3 border-b px-2 py-2 text-left text-[0.8rem] last:border-b-0 enabled:cursor-pointer enabled:hover:bg-[var(--bg-accent-soft)] disabled:cursor-default"
              style={{ borderColor: "var(--border)", background: elegido ? "var(--bg-accent-soft)" : undefined }}>
              <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR[nivel] }} aria-hidden />
                {nivel}
              </span>
              <span className="text-[var(--text-muted)]">{puntaje}</span>
              <span className="truncate text-[var(--text-secondary)]" title={accion}>{accion}</span>
              <span className="flex items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: "var(--bg-base)" }}>
                  {n > 0 && <span className="block h-full rounded-full" style={{ width: `${(n / maximo) * 100}%`, background: COLOR[nivel] }} />}
                </span>
                <span className="w-5 text-right font-bold" style={{ color: n ? "var(--text-primary)" : "var(--text-muted)" }}>{n}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Un aviso de las reglas (solo aparece si hay algo que avisar). */
function Aviso({ n, tono, children }: { n: number; tono: "bad" | "warn" | "neutral"; children: string }) {
  if (!n) return null;
  const color = tono === "neutral" ? "var(--text-muted)" : `var(--${tono})`;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.74rem] text-[var(--text-secondary)]"
      style={{ borderColor: color, background: tono === "neutral" ? "var(--bg-base)" : `var(--${tono}-bg)` }}>
      <span className="font-bold" style={{ color }}>{n}</span>
      {children}
    </span>
  );
}

export default function PanelRiesgos({ resumen, filtro, onFiltro }: {
  resumen: ResumenRiesgos<Riesgo>; filtro: FiltroRiesgos; onFiltro: (f: FiltroRiesgos) => void;
}) {
  const { vencidos, sinPlan, materializados, abiertos } = resumen;
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[1.5rem] font-bold leading-none text-[var(--text-primary)]">{abiertos.length}</span>
        <span className="text-[0.82rem] text-[var(--text-secondary)]">{abiertos.length === 1 ? "riesgo abierto" : "riesgos abiertos"}</span>
        <span className="flex flex-1 flex-wrap justify-end gap-1.5">
          <Aviso n={vencidos} tono="bad">{vencidos === 1 ? "mitigación vencida · avisar al responsable y al PM" : "mitigaciones vencidas · avisar al responsable y al PM"}</Aviso>
          <Aviso n={sinPlan} tono="warn">{sinPlan === 1 ? "de criticidad Alta sin plan" : "de criticidad Alta sin plan"}</Aviso>
          <Aviso n={materializados} tono="neutral">{materializados === 1 ? "materializado · se gestiona como incidente" : "materializados · se gestionan como incidentes"}</Aviso>
        </span>
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[auto_minmax(0,1fr)]">
        <Matriz resumen={resumen} filtro={filtro} onFiltro={onFiltro} />
        <Niveles resumen={resumen} filtro={filtro} onFiltro={onFiltro} />
      </div>
    </div>
  );
}
