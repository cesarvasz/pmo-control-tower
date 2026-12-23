"use client";

// Pestaña «Iniciativas»: la lista de todas, agrupadas por status (primero New, Meeting 1 y Meeting 2; luego las demás etapas) y, dentro de cada grupo, las más nuevas arriba, con IN-ID, Nombre, PM, Sponsor, CKU,
// Proceso, Status (On Track / Off Track / Plan Futuro) y Próxima acción (la fecha de lo que sigue). Solo lectura: al dar clic en una fila se abre su pop-up (timeline, datos y bitácora).
// Filtros (dominio/filtro-iniciativas): Etapa — al entrar solo «Nueva Iniciativa» y «Plan Futuro»; las demás, marcándolas —, buscar por nombre
// o IN-ID, y PM / Sponsor / CKU por nombre. «Vista inicial» vuelve a ese filtro de entrada.
// Columna «Backup» (2026-12-23): el PM de la iniciativa (o un Admin) le elige un PM de backup con el botón «🤝 Backup»; al backup su fila le
// sale marcada en azul («🤝 Eres backup de …»).

import type { PersonaCorta } from "../celdas";
import { textoCelda, type Columna, type Elemento } from "../../dominio/tablero";
import StatusIniciativa from "./StatusIniciativa";
import { tipoColumna } from "../../dominio/tipos-columna";
import { etiquetaStatus, type ConfigStatus } from "../../dominio/tipos-columna/status";
import { camposQueLlena, columnasNuevaIni, faltantes, pideDatosCompletos, porIniIdDesc } from "../../dominio/nueva-iniciativa";
import { claseDeAprobacion } from "@/lib/ini";
import { Fragment, useState } from "react";
import { estiloControl } from "../comun";
import MultiSelect from "@/components/MultiSelect";
import { BotonBackup, COLOR_BACKUP, FONDO_BACKUP, MarcaBackup, quienAsigna, soyBackup, useBackups } from "../BackupPm";
import { puedeAsignarBackupIniciativa } from "../../dominio/backups-pm";
import {
  FILTRO_INICIATIVAS_POR_DEFECTO, GRUPO_APROBADAS, GRUPO_NUEVA, GRUPO_PLAN_FUTURO, GRUPO_REGRESADA, GRUPO_SIN_STATUS, difiereDelPorDefecto,
  grupoDeEtapa, hayFiltroIniciativas, nombresDeCelda, opcionesPersona, pasaFiltroIniciativas,
  type ColumnaPersonaIni, type FiltroIniciativas, type IniParaFiltro,
} from "../../dominio/filtro-iniciativas";

const th = "px-3 py-2 text-left text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-secondary)]";
const td = "px-3 py-2 text-[0.82rem] text-[var(--text-primary)]";

export default function ListaIniciativas({ columnas, elementos, personas, valorDe, onAbrir, puedeEliminar, onEliminarVarias }: {
  columnas: Columna[];
  /** Las iniciativas (sin subelementos). */
  elementos: Elemento[];
  personas: PersonaCorta[];
  valorDe(e: Elemento, c: Columna): unknown;
  onAbrir(elementoId: string): void;
  /** Solo para un Admin: con estas dos la lista deja marcar iniciativas y eliminarlas de una vez. `puedeEliminar` descarta las que no se pueden (p. ej. las de Monday). */
  puedeEliminar?(e: Elemento): boolean;
  onEliminarVarias?(ids: string[]): Promise<void>;
}) {
  const k = columnasNuevaIni(columnas);
  const backups = useBackups();
  const asigna = quienAsigna(backups.data);
  // Grupos colapsados (acordeón); todos abiertos al entrar
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());
  /** Iniciativas marcadas con la casilla (solo si quien mira puede eliminar). */
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [eliminando, setEliminando] = useState(false);
  const alternar = (g: string) => setCerrados((s) => { const n = new Set(s); if (!n.delete(g)) n.add(g); return n; });
  const ctx = { nombrePersona: (id: string) => personas.find((p) => p.id === id)?.nombre };
  const texto = (e: Elemento, c?: Columna) => (c ? textoCelda(c, valorDe(e, c), ctx) : "");
  const todas = porIniIdDesc(elementos, (e) => (k.iniId ? valorDe(e, k.iniId) : null));

  // La etapa real (New, Meeting 1…): solo para saber si está en Plan Futuro
  const configStatus = k.status ? (tipoColumna("status")!.config.validar(k.status.config) as ConfigStatus) : null;
  const etapa = (e: Elemento) => {
    const v = k.status ? valorDe(e, k.status) : null;
    return configStatus && typeof v === "string" ? etiquetaStatus(configStatus, v) ?? null : null;
  };
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" });
  // Datos obligatorios que le faltan (solo a las del embudo o en Plan Futuro: las aprobadas, en espera y Cambio estrategia se dejan como están)
  const obligatorios = camposQueLlena(k);
  const faltan = (e: Elemento) => (pideDatosCompletos(etapa(e)?.texto)
    ? faltantes(e.nombre, obligatorios, Object.fromEntries(obligatorios.map((c) => [c.id, valorDe(e, c)])))
    : []);

  // Grupos: «Nueva Iniciativa» (New, Meeting 1 y Meeting 2) primero; luego las demás etapas en el orden del Status; todas las aprobadas
  // (PM "A", "B", "C") juntas en «Aprobadas»; sin status al final. Qué grupo le toca a cada etapa: grupoDeEtapa.
  const clave = (s: string) => s.trim().toLowerCase();
  const ordenEtapa = (texto: string) => {
    if (!texto) return 10_000;
    if (grupoDeEtapa(texto) === GRUPO_NUEVA) return 0;
    if (grupoDeEtapa(texto) === GRUPO_REGRESADA) return 1; // las regresadas van justo después: el PM las tiene que atender
    const j = configStatus?.etiquetas.findIndex((x) => clave(x.texto) === clave(texto)) ?? -1;
    return 100 + (j >= 0 ? j : 5_000);
  };
  const nombreGrupo = (g: string) => {
    if (g === GRUPO_SIN_STATUS) return "Sin status";
    if (g === GRUPO_NUEVA) return "Nueva Iniciativa";
    if (g === GRUPO_APROBADAS) return "Aprobadas";
    if (g === GRUPO_PLAN_FUTURO) return "Plan Futuro";
    if (g === GRUPO_REGRESADA) return "Regresadas (volver a aprobar)";
    return clave(g) === "sin valor def" ? "Sin Beneficio Definido" : g;
  };
  /** El color de la etiqueta del Status de esa etapa (el de su pastilla); Aprobadas en verde; sin etiqueta, el de acento. */
  const colorGrupo = (g: string) => {
    if (g === GRUPO_APROBADAS) return "var(--ok)";
    const texto = g === GRUPO_NUEVA ? "New" : g === GRUPO_PLAN_FUTURO ? "Plan Futuro" : g;
    return configStatus?.etiquetas.find((x) => clave(x.texto) === clave(texto))?.color || "var(--accent)";
  };
  /** Agrupa por etapa y ordena los grupos (y, en Aprobadas, de Clase A a Clase C). */
  const agrupar = (lista: Elemento[]) => {
    const porGrupo = new Map<string, { items: Elemento[]; orden: number }>();
    for (const e of lista) {
      const texto = etapa(e)?.texto ?? "";
      const g = grupoDeEtapa(texto);
      const previo = porGrupo.get(g);
      porGrupo.set(g, { items: [...(previo?.items ?? []), e], orden: Math.min(previo?.orden ?? Infinity, ordenEtapa(texto)) });
    }
    return [...porGrupo.entries()].sort((x, y) => x[1].orden - y[1].orden || x[0].localeCompare(y[0], "es")).map(([g, v]) => [
      g,
      // Aprobadas: de Clase A a Clase C (a igual clase, las más nuevas primero: el sort es estable)
      g === GRUPO_APROBADAS ? [...v.items].sort((p, q) => (claseDeAprobacion(etapa(p)?.texto ?? "") ?? "0").localeCompare(claseDeAprobacion(etapa(q)?.texto ?? "") ?? "0")) : v.items,
    ] as const);
  };

  // Filtros: etapa (al entrar, solo Nuevas Iniciativas y Plan Futuro), buscar por nombre o IN-ID y elegir PM, Sponsor o CKU
  // por nombre (ver dominio/filtro-iniciativas).
  // /tableros?pestana=iniciativas&pm=<nombre> (la tarjeta del PM en Control Tower y la campanita) entra con ese PM elegido.
  const [filtro, setFiltro] = useState<FiltroIniciativas>(() => {
    const pm = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("pm") ?? "";
    return pm ? { ...FILTRO_INICIATIVAS_POR_DEFECTO, pm } : FILTRO_INICIATIVAS_POR_DEFECTO;
  });
  const personasDe = (e: Elemento, c?: Columna) => (c ? nombresDeCelda(valorDe(e, c), texto(e, c), ctx.nombrePersona) : []);
  const paraFiltro = new Map<string, IniParaFiltro>(todas.map((e) => [e.id, {
    nombre: e.nombre, iniId: texto(e, k.iniId), grupo: grupoDeEtapa(etapa(e)?.texto ?? ""),
    pm: personasDe(e, k.pm), sponsor: personasDe(e, k.sponsor), cku: personasDe(e, k.cku),
  }]));
  const resueltas = [...paraFiltro.values()];
  const filas = hayFiltroIniciativas(filtro) ? todas.filter((e) => pasaFiltroIniciativas(paraFiltro.get(e.id)!, filtro)) : todas;
  const grupos = agrupar(filas);
  const conCasillas = !!onEliminarVarias;
  const marcable = (e: Elemento) => conCasillas && (puedeEliminar ? puedeEliminar(e) : true);
  /** Solo cuentan las marcadas que se ven con los filtros de ahora (lo que está oculto no se elimina por sorpresa). */
  const visiblesMarcadas = filas.filter((e) => marcadas.has(e.id) && marcable(e));
  const marcables = filas.filter(marcable);
  const alternarMarca = (ids: string[], poner: boolean) => setMarcadas((s) => { const n = new Set(s); for (const id of ids) { if (poner) n.add(id); else n.delete(id); } return n; });
  async function eliminarMarcadas() {
    if (!onEliminarVarias || eliminando || !visiblesMarcadas.length) return;
    const lista = visiblesMarcadas.map((e) => `${texto(e, k.iniId) ? `${texto(e, k.iniId)} · ` : ""}${e.nombre}`);
    const muestra = lista.slice(0, 8).map((x) => `  • ${x}`).join("\n") + (lista.length > 8 ? `\n  … y ${lista.length - 8} más` : "");
    if (!confirm(`¿Eliminar ${lista.length} iniciativa${lista.length === 1 ? "" : "s"}?\n\n${muestra}\n\nDejarán de verse en toda la app. Su bitácora y su historial se conservan.`)) return;
    setEliminando(true);
    try { await onEliminarVarias(visiblesMarcadas.map((e) => e.id)); } finally { setMarcadas(new Set()); setEliminando(false); }
  }
  // Opciones del filtro «Etapa»: todos los grupos que hay, en el orden de la lista y con cuántas iniciativas tiene cada uno.
  const opcionesEtapa = agrupar(todas).map(([g, items]) => ({ value: g, label: nombreGrupo(g), count: items.length }));

  /** La fecha de la próxima acción: en rojo si ya pasó, en negrita si es hoy. */
  function proxima(e: Elemento) {
    const v = k.proximaAccion ? valorDe(e, k.proximaAccion) : null;
    if (typeof v !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)) return <span className="text-[var(--text-muted)]">—</span>;
    const texto = new Date(`${v}T12:00:00`).toLocaleDateString("es-GT", { day: "numeric", month: "short", year: "numeric" });
    if (v < hoy) return <span className="font-semibold text-[var(--bad)]" title="Ya pasó la fecha">{texto}</span>;
    if (v === hoy) return <span className="font-bold text-[var(--text-primary)]" title="Es hoy">{texto} · hoy</span>;
    return <span>{texto}</span>;
  }

  const vacio = <span className="text-[var(--text-muted)]">—</span>;
  const celda = (s: string) => (s ? s : vacio);

  if (!todas.length) {
    return <p className="rounded-xl border px-4 py-8 text-center text-[0.85rem] text-[var(--text-muted)]" style={{ borderColor: "var(--border)" }}>Todavía no hay iniciativas.</p>;
  }

  const selector = (columna: ColumnaPersonaIni, etiqueta: string) => (
    <select
      value={filtro[columna]} onChange={(ev) => setFiltro((f) => ({ ...f, [columna]: ev.target.value }))} aria-label={`Filtrar por ${etiqueta}`}
      {...estiloControl} className={`${estiloControl.className} max-w-[200px] py-1.5`}
      style={{ ...estiloControl.style, ...(filtro[columna] ? { borderColor: "var(--accent)" } : {}) }}
    >
      <option value="">{etiqueta}: todos</option>
      {opcionesPersona(resueltas, columna).map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        {/* Etapa: al entrar, solo Nuevas Iniciativas y Plan Futuro; «Todos» o marcar otras etapas muestra las demás. */}
        <MultiSelect
          label="Etapa" options={opcionesEtapa} selected={filtro.etapas}
          onToggle={(v, marcado) => setFiltro((f) => ({ ...f, etapas: marcado ? [...f.etapas.filter((x) => x !== v), v] : f.etapas.filter((x) => x !== v) }))}
          onToggleAll={() => setFiltro((f) => ({ ...f, etapas: [] }))}
        />
        <input
          type="search" placeholder="Buscar por nombre o IN-ID…" value={filtro.busca} aria-label="Buscar iniciativa por nombre o IN-ID"
          onChange={(ev) => setFiltro((f) => ({ ...f, busca: ev.target.value }))}
          {...estiloControl} className={`${estiloControl.className} w-64 py-1.5`}
        />
        {selector("pm", "PM")}
        {selector("sponsor", "Sponsor")}
        {selector("cku", "CKU")}
        {difiereDelPorDefecto(filtro) && (
          <button type="button" onClick={() => setFiltro(FILTRO_INICIATIVAS_POR_DEFECTO)}
            title="Vuelve a mostrar solo Nuevas Iniciativas y Plan Futuro, sin búsqueda ni personas"
            className="rounded-lg border px-3 py-1.5 text-[0.78rem] text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-light)]"
            style={{ borderColor: "var(--border)" }}>
            ↺ Vista inicial
          </button>
        )}
        <span className="pb-1.5 text-[0.75rem] text-[var(--text-muted)]">
          {filas.length !== todas.length ? `${filas.length} de ${todas.length} iniciativas` : `${todas.length} iniciativas`} · agrupadas por status · las más nuevas primero
        </span>
      </div>
      {conCasillas && visiblesMarcadas.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-[0.82rem]" style={{ borderColor: "var(--accent)", background: "var(--bg-accent-soft)" }}>
          <span className="font-semibold text-[var(--text-primary)]">{visiblesMarcadas.length} iniciativa{visiblesMarcadas.length === 1 ? "" : "s"} seleccionada{visiblesMarcadas.length === 1 ? "" : "s"}</span>
          <span className="flex-1" />
          <button type="button" disabled={eliminando} onClick={() => { void eliminarMarcadas(); }}
            className="rounded-lg border px-3 py-1.5 text-[0.78rem] font-semibold disabled:opacity-50" style={{ borderColor: "var(--bad)", color: "var(--bad)" }}>
            {eliminando ? "Eliminando…" : "Eliminar seleccionadas"}
          </button>
          <button type="button" disabled={eliminando} onClick={() => setMarcadas(new Set())}
            className="rounded-lg border px-3 py-1.5 text-[0.78rem] text-[var(--text-muted)]" style={{ borderColor: "var(--border)" }}>Quitar selección</button>
        </div>
      )}
      {!filas.length ? (
        <p className="rounded-xl border px-4 py-8 text-center text-[0.85rem] text-[var(--text-muted)]" style={{ borderColor: "var(--border)" }}>
          Ninguna iniciativa con estos filtros.
        </p>
      ) : (
      <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border)" }}>
        <table className="w-full min-w-[1100px] border-collapse">
          <thead style={{ background: "var(--bg-base)" }}>
            <tr>
              {conCasillas && (
                <th className={`${th} w-[34px] !px-2 text-center`}>
                  <input
                    type="checkbox" className="cursor-pointer accent-[var(--accent)]" aria-label="Seleccionar todas las iniciativas que se ven"
                    checked={marcables.length > 0 && marcables.every((e) => marcadas.has(e.id))}
                    onChange={(ev) => alternarMarca(marcables.map((e) => e.id), ev.target.checked)}
                  />
                </th>
              )}
              <th className={`${th} w-[90px]`}>IN-ID</th>
              <th className={th}>Nombre</th>
              <th className={th}>PM</th>
              <th className={`${th} w-[130px]`}>Backup</th>
              <th className={th}>Sponsor</th>
              <th className={th}>CKU</th>
              <th className={th}>Proceso</th>
              <th className={`${th} w-[140px]`}>Status</th>
              <th className={`${th} w-[150px]`}>Próxima acción</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map(([etapaTexto, items]) => (
              <Fragment key={etapaTexto || "sin-status"}>
                <tr
                  tabIndex={0} role="button" aria-expanded={!cerrados.has(etapaTexto)} title={cerrados.has(etapaTexto) ? "Expandir" : "Colapsar"}
                  onClick={() => alternar(etapaTexto)} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); alternar(etapaTexto); } }}
                  className="cursor-pointer select-none focus-visible:outline-none focus-visible:brightness-95"
                >
                  <td
                    colSpan={conCasillas ? 10 : 9} className="border-t px-3 py-3 text-[0.95rem] font-bold uppercase tracking-wide"
                    style={{
                      borderColor: "var(--border)", borderLeft: `4px solid ${colorGrupo(etapaTexto)}`,
                      background: `color-mix(in srgb, ${colorGrupo(etapaTexto)} 16%, var(--bg-base))`,
                      color: `color-mix(in srgb, ${colorGrupo(etapaTexto)} 65%, var(--text-primary))`,
                    }}
                  >
                    {conCasillas && items.some(marcable) && (
                      <input
                        type="checkbox" className="mr-2 cursor-pointer align-middle accent-[var(--accent)]" aria-label={`Seleccionar las iniciativas de ${nombreGrupo(etapaTexto)}`}
                        checked={items.filter(marcable).every((e) => marcadas.has(e.id))}
                        onClick={(ev) => ev.stopPropagation()} onKeyDown={(ev) => ev.stopPropagation()}
                        onChange={(ev) => alternarMarca(items.filter(marcable).map((e) => e.id), ev.target.checked)}
                      />
                    )}
                    <span aria-hidden className="mr-2 inline-block w-3 text-[0.8rem] transition-transform" style={{ transform: cerrados.has(etapaTexto) ? "rotate(-90deg)" : "none" }}>▾</span>
                    {nombreGrupo(etapaTexto)} <span className="font-normal opacity-70">· {items.length}</span>
                  </td>
                </tr>
                {!cerrados.has(etapaTexto) && items.map((e) => {
              const objetivo = { tipo: "elemento", id: e.id } as const;
              const deBackup = soyBackup(backups.data, objetivo);
              return (
              <tr
                key={e.id} tabIndex={0} onClick={() => onAbrir(e.id)} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onAbrir(e.id); } }}
                className="cursor-pointer border-t hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none"
                style={{ borderColor: "var(--border-subtle)", ...(deBackup ? { background: FONDO_BACKUP, boxShadow: `inset 4px 0 0 ${COLOR_BACKUP}` } : {}) }}
                title={deBackup ? "Eres el backup del PM: la ves y la editas como el PM" : "Ver la iniciativa (timeline, datos y bitácora)"}
              >
                {conCasillas && (
                  <td className="px-2 text-center" onClick={(ev) => ev.stopPropagation()}>
                    {marcable(e) && (
                      <input
                        type="checkbox" className="cursor-pointer accent-[var(--accent)]" aria-label={`Seleccionar ${e.nombre}`}
                        checked={marcadas.has(e.id)} onChange={(ev) => alternarMarca([e.id], ev.target.checked)} onKeyDown={(ev) => ev.stopPropagation()}
                      />
                    )}
                  </td>
                )}
                <td className={`${td} whitespace-nowrap font-semibold tabular-nums text-[var(--text-secondary)]`}>{celda(texto(e, k.iniId))}</td>
                <td className={`${td} min-w-[220px]`}>
                  {e.nombre || vacio}
                  {deBackup && <span className="ml-2"><MarcaBackup pm={texto(e, k.pm)} /></span>}
                  {faltan(e).length > 0 && (
                    <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-[0.66rem] font-semibold align-middle"
                      style={{ background: "color-mix(in srgb, var(--warn) 16%, transparent)", color: "color-mix(in srgb, var(--warn) 55%, var(--text-primary))" }}
                      title={`Faltan: ${faltan(e).join(", ")}`}>
                      ⚠ Faltan datos
                    </span>
                  )}
                </td>
                <td className={td}>{celda(texto(e, k.pm))}</td>
                <td className={td}>
                  <BotonBackup
                    objetivo={objetivo} datos={backups.data} nombre={e.nombre} pmNombre={texto(e, k.pm)} excluir={e.responsables}
                    puedeAsignar={puedeAsignarBackupIniciativa(asigna, e.responsables)} alGuardar={backups.recargar}
                  />
                </td>
                <td className={td}>{celda(texto(e, k.sponsor))}</td>
                <td className={td}>{celda(texto(e, k.cku))}</td>
                <td className={td}>{celda(texto(e, k.proceso))}</td>
                <td className={td}><StatusIniciativa salud={k.salud ? valorDe(e, k.salud) : null} etapa={etapa(e)} /></td>
                <td className={`${td} whitespace-nowrap`}>{proxima(e)}</td>
              </tr>
              );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
