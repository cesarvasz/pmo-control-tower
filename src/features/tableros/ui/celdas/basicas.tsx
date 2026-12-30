"use client";

// Editores de celda de los tipos simples: texto, número, fecha, plan (timeline) y casilla.

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { numero, type ConfigNumero } from "../../dominio/tipos-columna/numero";
import { fecha } from "../../dominio/tipos-columna/fecha";
import { timeline, type Rango } from "../../dominio/tipos-columna/timeline";
import type { ConfigTexto } from "../../dominio/tipos-columna/texto";
import Calendario from "@/components/Calendario";
import { tipoDeExtremos } from "@/lib/tipoDia";
import { barraTimeline, type BarraTimeline as BarraDelCpm } from "../../dominio/barra-timeline";
import { hoyLocal } from "../../dominio/formulas";
import { anclaDe, BotonCelda, Popover, vacio, type PropsCelda } from "./comun";
import { fueraDelMarco, textoRango } from "../../dominio/reglas-cpm";

const claseInput = "w-full rounded border px-2 py-1 text-[0.82rem] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";
const estiloInput = { borderColor: "var(--border)", background: "var(--bg-base)" };

/** Editor de una línea que guarda al salir o con Enter, y cancela con Escape. Salir sin haber cambiado nada no guarda: si
 *  mientras estaba abierto otro usuario cambió la celda (llega en vivo), no se le pisa con lo que había antes. */
function EnLinea({ inicial, tipo, onGuardar, onCancelar }: {
  inicial: string; tipo: "text" | "number"; onGuardar(s: string): void; onCancelar(): void;
}) {
  const [borrador, setBorrador] = useState(inicial);
  const [alAbrir] = useState(inicial);
  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") onCancelar();
  };
  return (
    <input
      autoFocus type={tipo} value={borrador} step="any"
      onChange={(e) => setBorrador(e.target.value)} onBlur={() => (borrador === alAbrir ? onCancelar() : onGuardar(borrador))} onKeyDown={tecla}
      className={claseInput} style={estiloInput}
    />
  );
}

export function CeldaTexto({ valor, config, editable, onCambiar }: PropsCelda<string, ConfigTexto>) {
  const [editando, setEditando] = useState(false);
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  /** El texto que tenía al abrir el editor de varias líneas: sin cambios, salir no guarda (ver EnLinea). */
  const [alAbrir, setAlAbrir] = useState<string>("");
  if (config.multilinea) {
    return (
      <>
        <BotonCelda editable={editable} onClick={(e) => { setAncla(anclaDe(e)); setAlAbrir(valor ?? ""); }} title={valor ?? undefined}>{valor || vacio}</BotonCelda>
        {ancla && (
          <Popover ancla={ancla} onCerrar={() => setAncla(null)} ancho={320}>
            <textarea
              autoFocus defaultValue={alAbrir} rows={5} className={claseInput} style={estiloInput}
              onBlur={(e) => {
                const texto = e.target.value;
                setAncla(null);
                const s = texto.trim() || null;
                if (texto !== alAbrir && s !== valor) onCambiar(s);
              }}
            />
          </Popover>
        )}
      </>
    );
  }
  if (editando) {
    return (
      <EnLinea
        inicial={valor ?? ""} tipo="text" onCancelar={() => setEditando(false)}
        onGuardar={(s) => { setEditando(false); if ((s.trim() || null) !== valor) onCambiar(s.trim() || null); }}
      />
    );
  }
  return <BotonCelda editable={editable} onClick={() => setEditando(true)} title={valor ?? undefined}>{valor || vacio}</BotonCelda>;
}

/** Columnas de número que se leen mejor centradas (pedido 2026-12-10: «Hrs. Day»). Las demás, a la derecha. */
const ROLES_NUMERO_CENTRADO = new Set(["horas_dia"]);

export function CeldaNumero({ valor, config, editable, onCambiar, columna }: PropsCelda<number, ConfigNumero>) {
  const [editando, setEditando] = useState(false);
  const alineacion = columna.rol && ROLES_NUMERO_CENTRADO.has(columna.rol) ? "text-center" : "text-right";
  if (editando) {
    return (
      <EnLinea
        inicial={valor === null ? "" : String(valor)} tipo="number" onCancelar={() => setEditando(false)}
        onGuardar={(s) => {
          setEditando(false);
          const n = numero.valor.validar(s, config);
          if (n !== valor) onCambiar(n);
        }}
      />
    );
  }
  return (
    <BotonCelda editable={editable} onClick={() => setEditando(true)}>
      <span className={`block ${alineacion}`}>{valor === null ? vacio : numero.valor.texto(valor, config)}</span>
    </BotonCelda>
  );
}

/** Alto aproximado del calendario con su leyenda y pie, para abrirlo hacia arriba si abajo no cabe. */
const ALTO_CALENDARIO = 420;

export function CeldaFecha({ valor, editable, onCambiar }: PropsCelda<string>) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  const elegir = (iso: string | null) => { setAncla(null); const v = iso === null ? null : fecha.valor.validar(iso, {}); if (v !== valor) onCambiar(v); };
  return (
    <div>
      <BotonCelda editable={editable} onClick={(e) => setAncla(anclaDe(e))}>{valor ? fecha.valor.texto(valor, {}) : vacio}</BotonCelda>
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAncla(null)} ancho={304} alto={ALTO_CALENDARIO}>
          <Calendario valor={valor} onElegir={elegir} onVaciar={valor ? () => elegir(null) : undefined} />
        </Popover>
      )}
    </div>
  );
}

/** La píldora del CPM como la de Monday: el texto corto («dic 21 - 24») con el color del Status; en «Working On It» la parte pintada es el
 *  tiempo transcurrido y el resto queda del mismo color, apagado (ver dominio/barra-timeline.ts). */
function BarraTimeline({ barra }: { barra: BarraDelCpm }) {
  const pista = barra.modo === "progreso" && barra.color ? `color-mix(in srgb, ${barra.color} 32%, var(--barra-fondo))` : undefined;
  return (
    <span className="barra-cpm" style={pista ? { background: pista } : undefined}>
      {barra.color && barra.progreso > 0 && (
        <span className="barra-cpm__relleno" data-modo={barra.modo} style={{ width: `${Math.round(barra.progreso * 100)}%`, background: barra.color }} />
      )}
      <span className="barra-cpm__texto">
        {barra.hecho && (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
        <span className="truncate">{barra.texto}</span>
      </span>
    </span>
  );
}

export function CeldaTimeline({ valor, editable, onCambiar, elementoId, entorno, columna }: PropsCelda<Rango>) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [paso, setPaso] = useState<"desde" | "hasta">("desde"); // cuál de las dos fechas se está eligiendo
  /** Por qué no se guardó lo elegido (se sale de las reglas del CPM); se muestra en el mismo calendario. */
  const [error, setError] = useState<string | null>(null);
  const tono = valor ? tipoDeExtremos(valor.desde, valor.hasta) : null; // festivo (rojo) manda sobre fin de semana (azul)
  const status = (elementoId && entorno?.statusDe?.(elementoId)) || null;
  // Reglas del CPM (dominio/reglas-cpm.ts, 2026-12-30): solo la columna del CPM (rol «plan»).
  const reglas = columna.rol === "plan" && elementoId ? entorno?.cpmDe?.(elementoId) ?? null : null;
  const marco = reglas?.marco ?? null;
  const aviso = reglas?.aviso ?? null;
  const barra = valor ? barraTimeline(valor, hoyLocal(), status) : null;
  const titulo = valor && barra ? [
    aviso ? `⚠ ${aviso}` : "",
    timeline.valor.texto(valor, {}),
    status ? status.texto : "Sin Status",
    barra.modo === "progreso"
      ? (barra.progreso === 0 ? "aún no empieza" : `${Math.round(barra.progreso * 100)} % del tiempo transcurrido${barra.progreso === 1 && valor.hasta < hoyLocal() ? " (ya pasó el fin)" : ""}`)
      : "",
    tono === "festivo" ? "El inicio o el fin cae en un día festivo" : tono === "finde" ? "El inicio o el fin cae en fin de semana" : "",
  ].filter(Boolean).join(" · ") : aviso ? `⚠ ${aviso}` : undefined;
  const setAbierto = (v: false) => setAncla(v || null);
  const abrir = (e: MouseEvent<HTMLElement>) => { setDesde(valor?.desde ?? ""); setHasta(valor?.hasta ?? ""); setPaso("desde"); setError(null); setAncla(anclaDe(e)); };
  /** Guarda si cumple las reglas del CPM; si no, deja el calendario abierto con el porqué. */
  const guardarRango = (v: Rango | null) => {
    if (JSON.stringify(v) === JSON.stringify(valor)) { setAbierto(false); return; }
    const motivo = marco ? fueraDelMarco(v, marco) : null;
    if (motivo) { setError(motivo); return; }
    setAbierto(false);
    onCambiar(v);
  };
  const guardar = () => guardarRango(timeline.valor.validar({ desde, hasta: hasta || desde }, {}));
  /** Días que se pueden elegir: un subelemento, dentro del CPM de su entregable; un entregable, sin dejar fuera a sus subelementos. */
  const limites = marco?.dentroDe
    ? { min: marco.dentroDe.desde, max: marco.dentroDe.hasta }
    : marco?.cubrir ? (paso === "desde" ? { max: marco.cubrir.desde } : { min: marco.cubrir.hasta }) : undefined;
  const pista = marco?.dentroDe
    ? `Dentro del CPM del entregable: ${textoRango(marco.dentroDe)}`
    : marco?.cubrir ? `Debe cubrir sus subelementos: ${textoRango(marco.cubrir)}` : null;
  const vaciar = <button type="button" className="text-[0.75rem] text-[var(--text-muted)] hover:underline" onClick={() => guardarRango(null)}>Vaciar</button>;
  const avisoError = error && <p className="mb-2 rounded-md px-2 py-1.5 text-[0.75rem] font-medium" style={{ background: "var(--bad-bg)", color: "var(--bad)" }} role="alert">{error}</p>;
  return (
    <div className={aviso ? "cpm-mal" : undefined}>
      <BotonCelda editable={editable} onClick={abrir} tono={tono} title={titulo}>
        {barra ? <BarraTimeline barra={barra} /> : vacio}
      </BotonCelda>
      {aviso && <><span className="cpm-mal__icono" aria-hidden>!</span><span className="sr-only">{aviso}</span></>}
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAbierto(false)} ancho={304} alto={ALTO_CALENDARIO + 80}>
          {marco?.faltaPadre ? (
            // Un subelemento cuyo entregable no tiene CPM: primero se le pone al entregable.
            <>
              <p className="mb-3 text-[0.8rem] text-[var(--text-primary)]">
                Ponle primero el CPM a <strong>«{marco.faltaPadre}»</strong>: el CPM de sus subelementos debe quedar dentro del suyo.
              </p>
              <div className="flex justify-between">
                {valor ? vaciar : <span />}
                <button type="button" className="rounded px-2 py-0.5 text-[0.75rem] font-semibold text-white" style={{ background: "var(--accent)" }} onClick={() => setAbierto(false)}>Entendido</button>
              </div>
            </>
          ) : marco?.unDia ? (
            // Un Hito: un solo día (se guarda al elegirlo).
            <>
              <p className="mb-2 text-[0.75rem] text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Hito:</strong> un solo día. {valor && valor.desde !== valor.hasta ? "Hoy dura varios días: elige el día del Hito." : "Elige el día."}
              </p>
              {pista && <p className="mb-2 text-[0.72rem] text-[var(--text-muted)]">{pista}</p>}
              {avisoError}
              <Calendario
                valor={valor?.hasta ?? null} mesInicial={marco.dentroDe?.desde ?? null} limites={limites} sinPie
                onElegir={(iso) => guardarRango({ desde: iso, hasta: iso })}
              />
              <div className="flex justify-start">{valor && vaciar}</div>
            </>
          ) : (
            <>
              <div className="mb-2 grid grid-cols-2 gap-1.5" role="tablist" aria-label="Fecha que se elige">
                {([["desde", "Desde", desde], ["hasta", "Hasta", hasta]] as const).map(([clave, titulo, v]) => (
                  <button
                    key={clave} type="button" role="tab" aria-selected={paso === clave} onClick={() => setPaso(clave)}
                    className="rounded-lg border px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: paso === clave ? "var(--accent)" : "var(--border)", background: paso === clave ? "var(--bg-accent-soft)" : undefined }}
                  >
                    <span className="block text-[0.62rem] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{titulo}</span>
                    <span className="block text-[0.82rem] font-medium text-[var(--text-primary)]">{v ? fecha.valor.texto(v, {}) : vacio}</span>
                  </button>
                ))}
              </div>
              {pista && <p className="mb-2 text-[0.72rem] text-[var(--text-muted)]">{pista}</p>}
              {avisoError}
              <Calendario
                key={paso} valor={paso === "desde" ? desde || null : hasta || null}
                mesInicial={paso === "hasta" ? hasta || desde || null : marco?.dentroDe?.desde ?? null}
                rango={{ desde: desde || null, hasta: hasta || null }} sinPie limites={limites}
                onElegir={(iso) => { setError(null); if (paso === "desde") { setDesde(iso); setPaso("hasta"); } else setHasta(iso); }}
              />
              <div className="flex justify-between">
                {vaciar}
                <button type="button" className="rounded px-2 py-0.5 text-[0.75rem] font-semibold text-white" style={{ background: "var(--accent)" }} onClick={guardar}>Listo</button>
              </div>
            </>
          )}
        </Popover>
      )}
    </div>
  );
}

export function CeldaCheckbox({ valor, editable, onCambiar }: PropsCelda<boolean>) {
  return (
    <span className="flex min-h-[30px] items-center justify-center">
      <input type="checkbox" checked={valor === true} disabled={!editable} onChange={(e) => onCambiar(e.target.checked ? true : null)} aria-label="Marcar" />
    </span>
  );
}
