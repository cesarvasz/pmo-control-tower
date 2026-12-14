"use client";

// REGISTRO de editores de CONFIG de columna (etiquetas de un status, opciones de una lista…).
// Un tipo sin entrada aquí simplemente no tiene nada que configurar.

import type { ComponentType } from "react";
import { CATEGORIAS_STATUS, categoriaStatus } from "../../dominio/estados";
import type { ConfigStatus } from "../../dominio/tipos-columna/status";
import type { ConfigDropdown } from "../../dominio/tipos-columna/dropdown";
import type { ConfigNumero } from "../../dominio/tipos-columna/numero";
import type { ConfigCostoCpm } from "../../dominio/tipos-columna/costo-cpm";
import type { ConfigTexto } from "../../dominio/tipos-columna/texto";
import type { ConfigPersona } from "../../dominio/tipos-columna/persona";
import { estiloControl } from "../comun";
import { ConfigAppEd, ConfigEspejoEd, ConfigFormulaEd, ConfigRelacionEd, type ContextoConfig } from "./configCalculadas";

/** `contexto` solo lo usan los que miran otras columnas o tableros (fórmula, espejo, relación). */
interface PropsConfig<C> { config: C; onCambiar(c: C): void; contexto: ContextoConfig }

const nuevoId = (ids: string[]) => String(ids.reduce((m, id) => Math.max(m, Number(id) || 0), 0) + 1);
const quitar = "rounded px-1.5 text-[0.85rem] text-[var(--text-muted)] hover:text-[#ef4444]";
const agregar = "mt-1 text-[0.78rem] font-semibold text-[var(--accent)] hover:underline";

function ConfigStatusEd({ config, onCambiar }: PropsConfig<ConfigStatus>) {
  const set = (i: number, cambio: Partial<ConfigStatus["etiquetas"][number]>) =>
    onCambiar({ etiquetas: config.etiquetas.map((e, j) => (j === i ? { ...e, ...cambio } : e)) });
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[0.72rem] text-[var(--text-muted)]">La categoría es lo que leen las métricas (hecho, en curso…), no el texto.</div>
      {config.etiquetas.map((e, i) => (
        <div key={e.id} className="flex items-center gap-1.5">
          <input type="color" value={e.color} onChange={(x) => set(i, { color: x.target.value })} aria-label="Color" className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent" />
          <input value={e.texto} onChange={(x) => set(i, { texto: x.target.value })} aria-label="Texto" {...estiloControl} className={`${estiloControl.className} flex-1`} />
          <select value={e.categoria} onChange={(x) => set(i, { categoria: x.target.value })} aria-label="Categoría" {...estiloControl}>
            {CATEGORIAS_STATUS.map((c) => <option key={c.clave} value={c.clave}>{c.etiqueta}</option>)}
          </select>
          <button type="button" className={quitar} onClick={() => onCambiar({ etiquetas: config.etiquetas.filter((_, j) => j !== i) })} aria-label="Quitar">✕</button>
        </div>
      ))}
      <button
        type="button" className={`${agregar} self-start`}
        onClick={() => onCambiar({ etiquetas: [...config.etiquetas, { id: nuevoId(config.etiquetas.map((e) => e.id)), texto: "Nueva", color: categoriaStatus("en_curso")!.color, categoria: "en_curso" }] })}
      >
        + Etiqueta
      </button>
    </div>
  );
}

function ConfigDropdownEd({ config, onCambiar }: PropsConfig<ConfigDropdown>) {
  return (
    <div className="flex flex-col gap-1.5">
      {config.opciones.map((o, i) => (
        <div key={o.id} className="flex items-center gap-1.5">
          <input
            value={o.texto} aria-label="Opción" {...estiloControl} className={`${estiloControl.className} flex-1`}
            onChange={(x) => onCambiar({ ...config, opciones: config.opciones.map((p, j) => (j === i ? { ...p, texto: x.target.value } : p)) })}
          />
          <button type="button" className={quitar} onClick={() => onCambiar({ ...config, opciones: config.opciones.filter((_, j) => j !== i) })} aria-label="Quitar">✕</button>
        </div>
      ))}
      <button type="button" className={`${agregar} self-start`} onClick={() => onCambiar({ ...config, opciones: [...config.opciones, { id: nuevoId(config.opciones.map((o) => o.id)), texto: "Nueva opción" }] })}>
        + Opción
      </button>
      <label className="flex items-center gap-1.5 text-[0.8rem] text-[var(--text-secondary)]">
        <input type="checkbox" checked={config.multiple} onChange={(x) => onCambiar({ ...config, multiple: x.target.checked })} /> Permitir varias
      </label>
    </div>
  );
}

function ConfigNumeroEd({ config, onCambiar }: PropsConfig<ConfigNumero>) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[0.8rem] text-[var(--text-secondary)]">
      <label className="flex items-center gap-1.5">Decimales
        <input type="number" min={0} max={6} value={config.decimales} onChange={(x) => onCambiar({ ...config, decimales: Number(x.target.value) })} {...estiloControl} className={`${estiloControl.className} w-16`} />
      </label>
      <label className="flex items-center gap-1.5">Unidad
        <input value={config.unidad} maxLength={10} placeholder="$, hrs…" onChange={(x) => onCambiar({ ...config, unidad: x.target.value })} {...estiloControl} className={`${estiloControl.className} w-20`} />
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={config.unidadAntes} onChange={(x) => onCambiar({ ...config, unidadAntes: x.target.checked })} /> Unidad antes del número
      </label>
    </div>
  );
}

function ConfigCostoCpmEd({ config, onCambiar, contexto }: PropsConfig<ConfigCostoCpm>) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-1.5 text-[0.8rem] text-[var(--text-secondary)]">Calcula
        <select value={config.modo} onChange={(x) => onCambiar({ ...config, modo: x.target.value === "plan" ? "plan" : "real" })} {...estiloControl} className={estiloControl.className}>
          <option value="real">Con fechas reales (Fecha Done, Nueva fecha límite; rojo si pasa del plan)</option>
          <option value="plan">Solo el plan (CPM)</option>
        </select>
      </label>
      <ConfigNumeroEd config={config} onCambiar={(c) => onCambiar({ ...config, ...c })} contexto={contexto} />
    </div>
  );
}

function ConfigTextoEd({ config, onCambiar }: PropsConfig<ConfigTexto>) {
  return (
    <label className="flex items-center gap-1.5 text-[0.8rem] text-[var(--text-secondary)]">
      <input type="checkbox" checked={config.multilinea} onChange={(x) => onCambiar({ multilinea: x.target.checked })} /> Texto largo (varias líneas)
    </label>
  );
}

function ConfigPersonaEd({ config, onCambiar }: PropsConfig<ConfigPersona>) {
  const roles = ["PM", "CKU", "PKU", "SPONSOR", "DEV", "BI"];
  const rol = config.rol ?? "";
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-[0.8rem] text-[var(--text-secondary)]">
        <input type="checkbox" checked={config.multiple} onChange={(x) => onCambiar({ ...config, multiple: x.target.checked })} /> Permitir varias personas
      </label>
      <label className="flex items-center gap-1.5 text-[0.8rem] text-[var(--text-secondary)]">
        Solo personas con rol
        <select
          value={rol} onChange={(x) => onCambiar(x.target.value ? { ...config, rol: x.target.value } : { multiple: config.multiple })}
          className="rounded border border-[var(--border)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[0.8rem]"
        >
          <option value="">Todas</option>
          {rol && !roles.includes(rol) && <option value={rol}>{rol}</option>}
          {roles.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </label>
    </div>
  );
}

export const EDITORES_CONFIG: Record<string, ComponentType<PropsConfig<never>>> = {
  status: ConfigStatusEd,
  dropdown: ConfigDropdownEd,
  numero: ConfigNumeroEd,
  costo_horas: ConfigNumeroEd,
  costo_cpm: ConfigCostoCpmEd,
  horas_plan: ConfigNumeroEd,
  texto: ConfigTextoEd,
  persona: ConfigPersonaEd,
  formula: ConfigFormulaEd,
  espejo: ConfigEspejoEd,
  relacion: ConfigRelacionEd,
  app: ConfigAppEd,
} as Record<string, ComponentType<PropsConfig<never>>>;

export type { PropsConfig };
