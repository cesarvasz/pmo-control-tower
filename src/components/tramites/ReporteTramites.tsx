"use client";

// Reporte de tiempos de trámites (hoja ROI → files).
// Se monta como pestaña dentro de la página ROI; recibe las filas ya cargadas
// (la carga y el botón Actualizar viven en la página padre) y calcula todo con
// las funciones puras de lib/tramites.ts + lib/horario.ts.
//
// Los files se construyen UNA sola vez por carga; los filtros solo
// seleccionan subconjuntos, así que cambiar un filtro recalcula agregados sobre
// un arreglo ya normalizado.

import { useMemo, useState } from "react";
import { useMe } from "@/context/PermissionsContext";
import { esRolCku } from "@/lib/permissions";
import ResumenDucafast from "@/components/tramites/ResumenDucafast";
import { FilterReset, SectionHeader } from "@/components/ui";
import MultiSelect from "@/components/MultiSelect";
import BuscableSelect from "@/components/tramites/BuscableSelect";
import BarraCiclo from "@/components/tramites/BarraCiclo";
import TimelineMeses from "@/components/tramites/TimelineMeses";
import CostoUnitario, { type BeneficioT0 } from "@/components/tramites/CostoUnitario";
import CapacidadInstalada from "@/components/tramites/CapacidadInstalada";
import ReporteDucafast from "@/components/tramites/ReporteDucafast";
import { fmtHHMMSS, enDiasHabiles } from "@/lib/horario";
import {
  construirExpedientes, opcionesDeFiltro, filtrarExpedientes, hayFiltros,
  calcularIndicadores, composicionCiclo,
  costoTiempo, costoUnitario, costoPorPersona, ventanaDe, ahorroDucafast, ahorroPorTiempos, serieAhorroDucafast,
  horasAsignadasPorFile, repartoPorTramos, ETAPA_KEYS, filtroEsAgunsa, relojAgunsa, beneficioAgunsa,
  proyectarAnio, TARIFA_HORA_DEFECTO,
  exportarCSV,
  rangoEtapas, etiquetaAlcance, recorridoAlcance, etiquetaMes, mesPorDefecto,
  indicadorT0, t0Invertidos, T0,
  METRICA_LABEL, FILTROS_VACIOS, ETAPAS, HITOS,
  type EtapaKey, type Filtros, type Metrica,
} from "@/lib/tramites";
import { construirRegistros, costoClonacionPorOrigen } from "@/lib/clonaciones";
import type { ClonacionRow, RoiRow } from "@/types";

type DimFiltro = "meses" | "usuarios" | "analistas" | "clientes" | "mesas" | "procesos" | "documentos" | "embarques" | "impexp";

// Vista restringida del rol CKU: solo línea de tiempo, tiempos del proceso
// Aduana y costo/beneficio, con estos filtros fijos (solo el periodo y la Mesa se mueven).
const FILTROS_CKU: Filtros = { ...FILTROS_VACIOS, ducafast: "si", procesos: ["Aduana"], metrica: "mediana" };

function Bloque({ titulo, badge, children, nota }: {
  titulo: string; badge?: string; children: React.ReactNode; nota?: string;
}) {
  return (
    <section className="mt-7">
      <SectionHeader title={titulo} badge={badge} />
      {nota && <p className="mb-2.5 text-[0.72rem] text-[var(--text-muted)]">{nota}</p>}
      {children}
    </section>
  );
}

/** Fecha y hora corta, como en el Detalle. */
const fmtFechaCorta = (d: Date | null) => (d ? d.toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" }) : "—");
/** hh:mm:ss con signo menos para diferencias negativas (fmtHHMMSS las deja en 0). */
const fmtConSigno = (s: number | null) => (s == null ? "—" : s < 0 ? `−${fmtHHMMSS(-s)}` : fmtHHMMSS(s));

function IndicadorCard({ label, sub, valor, dias, variacion, cobertura, n, aparte = false }: {
  label: string; sub: string; valor: number | null; dias: number | null;
  variacion: number | null; cobertura: number; n: number;
  /** Se mide fuera de la cadena (T0): borde punteado para que no se lea como parte del Total. */
  aparte?: boolean;
}) {
  const cobColor = cobertura >= 0.9 ? "var(--ok)" : cobertura >= 0.7 ? "var(--warn)" : "var(--bad)";
  const varColor = variacion == null ? undefined : variacion > 0 ? "var(--bad)" : variacion < 0 ? "var(--ok)" : "var(--text-muted)";
  return (
    <div className="flex flex-col rounded-xl border p-[18px] text-center"
      title={aparte ? "Se mide aparte: no entra al Total ni a los costos" : undefined}
      style={{ background: "var(--bg-surface)", borderColor: "var(--border)", borderStyle: aparte ? "dashed" : "solid" }}>
      <div className="text-[0.66rem] font-bold uppercase tracking-wider text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 tabular-nums text-[1.4rem] font-extrabold leading-none text-[var(--card-value-total)]">
        {fmtHHMMSS(valor)}
      </div>
      <div className="mt-1 truncate text-[0.66rem] text-[var(--text-muted)]" title={sub}>{sub}</div>
      <div className="mt-0.5 text-[0.7rem] text-[var(--text-muted)]">
        {dias == null ? "—" : `${dias.toFixed(1)} días háb.`}
      </div>
      {variacion != null && (
        <div className="mt-1 text-[0.72rem] font-semibold" style={{ color: varColor }}>
          {variacion > 0 ? "▲" : variacion < 0 ? "▼" : "="} {Math.abs(Math.round(variacion * 100))}% vs. global
        </div>
      )}
      <div className="mt-auto pt-2 text-[0.68rem]" style={{ color: cobColor }}>
        cobertura {Math.round(cobertura * 100)}% · n={n.toLocaleString("es-GT")}
      </div>
    </div>
  );
}

type PersonaRoi = "victoria" | "javier";
const PERSONAS_ROI: Record<PersonaRoi, { tiempo: [EtapaKey, EtapaKey]; descripcion: string }> = {
  victoria: { tiempo: ["t1", "t3"], descripcion: "Solo T1 → T3" },
  javier: { tiempo: ["t4", "t5"], descripcion: "Solo T0 (Clonación) y T4 → T5" },
};

export default function ReporteTramites({ rows, clonacion }: {
  rows: RoiRow[];
  /** Hoja de Clonación de Files (carga aparte en la página ROI) — de ahí sale el Beneficio T0. */
  clonacion: { rows: ClonacionRow[] | null; error: string | null };
}) {
  const { me } = useMe();
  const esCku = esRolCku(me?.roleName);

  const todos = useMemo(() => construirExpedientes(rows), [rows]);
  const opciones = useMemo(() => opcionesDeFiltro(todos), [todos]);
  // CKU: el volumen por mes de la línea de tiempo y las Mesas a elegir salen de su recorte fijo
  // (Ducafast · Aduana), no de todos los Files.
  const opcionesCku = useMemo(
    () => (esCku ? opcionesDeFiltro(filtrarExpedientes(todos, FILTROS_CKU)) : null),
    [esCku, todos],
  );
  const mesesTimeline = opcionesCku?.meses ?? opciones.meses;

  // Al entrar se ve el mes en curso (o el más reciente que traiga la hoja), no todo el histórico.
  const [fUsuario, setF] = useState<Filtros>(() => {
    const mes = mesPorDefecto(mesesTimeline.map((m) => m.value));
    return { ...FILTROS_VACIOS, meses: mes ? [mes] : [] };
  });
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [etapaActiva, setEtapaActiva] = useState<EtapaKey | null>(null);
  const [tarifaUsuario, setTarifa] = useState(TARIFA_HORA_DEFECTO);
  const [informe, setInforme] = useState(false);
  // Vista por persona (solo la pestaña completa): Victoria Escobar = T1→T3; Javier Juarez = T0 + T4→T5.
  // Elegir una fija el tramo de «Tiempo» (T1→T3 / T4→T5) y recorta el beneficio a sus tramos.
  const [persona, setPersona] = useState<PersonaRoi | null>(null);
  const f = useMemo<Filtros>(() => {
    if (esCku) return { ...FILTROS_CKU, meses: fUsuario.meses, mesas: fUsuario.mesas };
    if (!persona) return fUsuario;
    const t = PERSONAS_ROI[persona].tiempo;
    return { ...fUsuario, etapaDesde: t[0], etapaHasta: t[1] };
  }, [esCku, fUsuario, persona]);
  const tarifa = esCku ? TARIFA_HORA_DEFECTO : tarifaUsuario;

  // Recorte filtrado — de aquí cuelgan TODAS las secciones, para que cuadren.
  const exps = useMemo(() => filtrarExpedientes(todos, f), [todos, f]);
  // El ahorro compara Files con vs. sin Ducafast: con el filtro fijo de la vista
  // CKU (solo Ducafast) no habría contra qué comparar, así que ahí se calcula
  // sobre el mismo recorte pero sin ese filtro.
  const expsBeneficio = useMemo(
    () => (esCku ? filtrarExpedientes(todos, { ...f, ducafast: "todos" }) : exps),
    [esCku, todos, f, exps],
  );
  const conFiltros = hayFiltros(f);
  const porDia = f.meses.length === 1;

  // Filtro global de "Tiempo": tramo contiguo T_i→T_j que se quiere ver. Con
  // T1→T5 (por defecto) es "todas las etapas" y nada cambia. Reacciona en la
  // barra del ciclo, los indicadores, Capacidad instalada y Costo por
  // expediente — TODOS con el mismo `alcance`, para que cuadren entre sí (las
  // demás secciones que también lo usaban se quitaron temporalmente: Costo del
  // tiempo → Plantilla y carga, se recalculan con nuevas reglas).
  const alcance = useMemo(() => rangoEtapas(f.etapaDesde, f.etapaHasta), [f.etapaDesde, f.etapaHasta]);
  const tramoLabel = etiquetaAlcance(alcance); // "" si son todas

  const comp = useMemo(() => composicionCiclo(exps, f.metrica, alcance), [exps, f.metrica, alcance]);
  const indicadores = useMemo(() => calcularIndicadores(exps, f.metrica, alcance), [exps, f.metrica, alcance]);
  const globales = useMemo(() => calcularIndicadores(todos, f.metrica, alcance), [todos, f.metrica, alcance]);
  // T0 (Solicitud → Creado) se mide APARTE de la cadena T1–T5: no entra al Total ni a
  // los costos, y no responde al filtro de «Tiempo» (ver T0 en lib/tramites.ts).
  // Sin la columna Solicitud en la hoja (caché viejo) no se muestra nada de T0.
  const hayT0 = useMemo(() => todos.some((e) => e.solicitud != null), [todos]);
  const t0 = useMemo(() => indicadorT0(exps, f.metrica), [exps, f.metrica]);
  const t0Global = useMemo(() => indicadorT0(todos, f.metrica), [todos, f.metrica]);
  const revisarT0 = useMemo(() => t0Invertidos(exps), [exps]);
  // Capacidad instalada: horas REALES por persona (unión de intervalos, sin
  // sumar traslapes — ver costoPorPersona en lib/tramites.ts) dentro del tramo
  // de "Tiempo" elegido, contra su disponibilidad de 44 h/semana escalada a la
  // ventana del recorte.
  const ventana = useMemo(() => ventanaDe(exps, alcance), [exps, alcance]);
  const personas = useMemo(() => costoPorPersona(exps, tarifa, ventana, alcance), [exps, tarifa, ventana, alcance]);
  // Costo por File: MISMO alcance que Capacidad instalada (antes estaba
  // fijo a Ducafast T1–T3; ahora sigue el filtro global de "Tiempo" completo),
  // para que "personas que hoy participan" cuadre exactamente con el tile
  // "Personas" de Capacidad instalada. Sigue siendo un segundo pase completo
  // sobre el mismo recorte, no un recorte del anterior: las horas reales salen
  // de unir intervalos, y unir un tramo no se deduce de otro.
  const costoUnit = useMemo(
    () => costoTiempo(exps, tarifa, porDia, false, alcance), [exps, tarifa, porDia, alcance]);
  const unitario = useMemo(() => costoUnitario(costoUnit), [costoUnit]);
  // Reloj de cada persona repartido entre TODOS los Files del origen (no solo los del filtro): el
  // costo de un File no debe depender de los filtros ni de cuántos Files tenga su grupo. Los
  // filtros solo eligen qué Files se suman — ver horasAsignadasPorFile en lib/tramites.ts. Solo
  // se recalcula al cambiar los datos (o el tramo de "Tiempo"), no con cada filtro.
  const repartoTodos = useMemo(() => repartoPorTramos(todos), [todos]);
  const relojTodos = useMemo(
    () => (alcance.length === ETAPA_KEYS.length ? repartoTodos.total : horasAsignadasPorFile(todos, alcance)),
    [todos, alcance, repartoTodos],
  );
  // Ahorro real de Ducafast: parte el MISMO recorte `exps` por e.ducafast, con
  // la misma tarifa y el mismo alcance — ver ahorroDucafast en lib/tramites.ts.
  const ahorro = useMemo(() => ahorroDucafast(expsBeneficio, tarifa, alcance, relojTodos), [expsBeneficio, tarifa, alcance, relojTodos]);
  // Ahorro por tiempos, fijo e independiente del filtro de "Tiempo": T1–T3 y
  // T4–T5 son un REPARTO del total T1–T5 (suman exacto, sin horas ni
  // licencias duplicadas) — ver ahorroPorTiempos en lib/tramites.ts.
  const ahorroTiempos = useMemo(() => ahorroPorTiempos(expsBeneficio, tarifa, repartoTodos), [expsBeneficio, tarifa, repartoTodos]);
  // Beneficio T0: el "Ahorro $" de Clonación de Files — mismo cálculo que esa
  // pestaña (todos los registros, sin filtros), con la tarifa de aquí.
  const registrosClon = useMemo(() => (clonacion.rows ? construirRegistros(clonacion.rows) : null), [clonacion.rows]);
  const beneficioT0 = useMemo<BeneficioT0>(
    () => registrosClon
      ? { estado: "ok", contrafactual: costoClonacionPorOrigen(registrosClon, tarifa).contrafactual }
      : { estado: clonacion.error ? "error" : "cargando" },
    [registrosClon, tarifa, clonacion.error],
  );
  // Excepción AGUNSA: con el filtro de Cliente en ese único cliente, su beneficio es la baja del costo por File
  // desde el 7 de nov (T0–T3) — ver beneficioAgunsa en lib/tramites.ts. «Antes» ignora el filtro de meses: es la referencia fija.
  const esAgunsa = filtroEsAgunsa(f.clientes);
  const relojAg = useMemo(() => (esAgunsa ? relojAgunsa(todos) : null), [esAgunsa, todos]);
  const beneficioAg = useMemo(
    () => (relojAg
      ? beneficioAgunsa(filtrarExpedientes(todos, { ...f, meses: [], ...(esCku ? { ducafast: "todos" as const } : {}) }), expsBeneficio, relojAg, tarifa)
      : null),
    [relojAg, todos, f, esCku, expsBeneficio, tarifa],
  );
  // Mismo ahorro, mes a mes (o día a día con un solo mes elegido) — la línea
  // de tiempo bajo "Costo por File".
  const serieAhorro = useMemo(
    () => serieAhorroDucafast(expsBeneficio, tarifa, porDia, alcance, relojTodos), [expsBeneficio, tarifa, porDia, alcance, relojTodos]);
  // La proyección arranca de la última actividad medida, no de la fecha del
  // navegador: si los datos van atrasados, proyectar desde "hoy" mentiría.
  const proyeccion = useMemo(
    () => (porDia || costoUnit.ventana.fin === 0
      ? []
      : proyectarAnio(costoUnit.serie, new Date(costoUnit.ventana.fin))),
    [costoUnit.serie, costoUnit.ventana.fin, porDia],
  );

  // Resumen de una pantalla: Files con / sin Ducafast (cuenta simple).
  const filesCon = useMemo(() => expsBeneficio.filter((e) => e.ducafast).length, [expsBeneficio]);
  const filesSin = expsBeneficio.length - filesCon;
  const periodoLabel = f.meses.length === 0 ? "Todo el histórico"
    : f.meses.length === 1 ? etiquetaMes(f.meses[0])
      : `${f.meses.length} meses`;
  // Filtros activos aparte del periodo (la línea de tiempo siempre está a la vista).
  const nFiltrosOcultos = [f.usuarios, f.analistas, f.clientes, f.mesas, f.procesos, f.documentos, f.embarques, f.impexp]
    .filter((v) => v.length > 0).length
    + (f.ducafast !== "todos" ? 1 : 0) + (tramoLabel ? 1 : 0) + (tarifa !== TARIFA_HORA_DEFECTO ? 1 : 0);

  const set = (p: Partial<Filtros>) => setF((x) => ({ ...x, ...p }));
  const alternar = (k: DimFiltro, v: string) =>
    setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));

  const descargarCSV = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + exportarCSV(exps)], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tramites-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const msSelect = (k: DimFiltro, label: string, opts: { value: string; label: string; count: number }[]) => (
    <MultiSelect
      label={label}
      options={opts}
      selected={f[k]}
      onToggle={(v, ch) => setF((x) => ({ ...x, [k]: ch ? [...x[k].filter((y) => y !== v), v] : x[k].filter((y) => y !== v) }))}
      onToggleAll={() => set({ [k]: [] } as Partial<Filtros>)}
    />
  );

  // El reporte sustituye al tablero en lugar de abrirse encima: se presenta a
  // dirección y va sobre TODOS los Files (Mesa 2), no sobre el recorte de filtros.
  if (informe && !esCku) return <ReporteDucafast exps={todos} onCerrar={() => setInforme(false)} />;

  return (
    <div>
      <SectionHeader
        title="Tiempos de trámites"
        badge={`${exps.length.toLocaleString("es-GT")} de ${todos.length.toLocaleString("es-GT")} Files`}
      >
        {!esCku && (
          <button onClick={() => setInforme(true)}
            className="ml-auto rounded-lg border px-3.5 py-1.5 text-[0.78rem] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--accent)", color: "var(--accent-light)" }}>
            📄 Reporte Ducafast
          </button>
        )}
      </SectionHeader>

      {esCku && opcionesCku && (
        <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
          {msSelect("mesas", "Mesa", opcionesCku.mesas)}
          {f.mesas.length > 0 && <FilterReset onClick={() => set({ mesas: [] })} />}
          <p className="min-w-[16rem] flex-1 text-[0.74rem] text-[var(--text-muted)]">
            Filtros fijos: <strong>Ducafast</strong> · Proceso <strong>Aduana</strong> · <strong>{METRICA_LABEL.mediana}</strong>.
            El ahorro se calcula contra los Files sin Ducafast del mismo periodo{f.mesas.length > 0 ? " y de la misma Mesa" : ""}.
          </p>
        </div>
      )}

      {/* ── Filtros (plegables: el periodo se elige en la línea de tiempo) ── */}
      {!esCku && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setFiltrosAbiertos((v) => !v)} aria-expanded={filtrosAbiertos}
            className="rounded-lg border px-3 py-1.5 text-[0.78rem] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: nFiltrosOcultos ? "var(--accent)" : "var(--border)", color: nFiltrosOcultos ? "var(--accent-light)" : "var(--text-secondary)" }}>
            {filtrosAbiertos ? "▴ Ocultar filtros" : "▾ Filtros"}{nFiltrosOcultos > 0 && ` (${nFiltrosOcultos} activos)`}
          </button>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[0.7rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Vista</span>
            <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)" }}>
              {([[null, "Todos"], ["victoria", "Victoria Escobar"], ["javier", "Javier Juarez"]] as const).map(([v, l]) => (
                <button key={l} onClick={() => setPersona(v)}
                  title={v ? PERSONAS_ROI[v].descripcion : "Todos los tramos"}
                  className="px-3 py-1.5 text-[0.78rem] font-semibold transition-colors"
                  style={{
                    background: persona === v ? "var(--bg-accent-soft)" : "var(--bg-surface)",
                    color: persona === v ? "var(--accent-light)" : "var(--text-secondary)",
                  }}>{l}</button>
              ))}
            </div>
            {persona && <span className="text-[0.72rem] text-[var(--text-muted)]">{PERSONAS_ROI[persona].descripcion}</span>}
          </div>
          {(conFiltros || persona) && <FilterReset onClick={() => { setPersona(null); setF({ ...FILTROS_VACIOS, metrica: f.metrica }); }} />}
        </div>
      )}
      {!esCku && filtrosAbiertos && <div className="mb-6">
        {/* Fila 1: Filtros principales */}
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <BuscableSelect label="Cliente" options={opciones.clientes} selected={f.clientes}
            onChange={(v) => set({ clientes: v })} minWidth={200} />
          <BuscableSelect label="Usuario"
            options={opciones.usuarios.map((p) => ({ ...p, marca: p.automatizado ? "⚙" : undefined }))}
            selected={f.usuarios} onChange={(v) => set({ usuarios: v })} minWidth={190} />
          <BuscableSelect label="Analista"
            options={opciones.analistas.map((p) => ({ ...p, marca: p.automatizado ? "⚙" : undefined }))}
            selected={f.analistas} onChange={(v) => set({ analistas: v })} minWidth={190} />
          {msSelect("mesas", "Mesa", opciones.mesas)}
          {msSelect("procesos", "Proceso", opciones.procesos)}
        </div>

        {/* Fila 2: Filtros secundarios y configuración */}
        <div className="flex flex-wrap items-end gap-3">
          {msSelect("documentos", "Documento", opciones.documentos)}
          {msSelect("embarques", "Embarque", opciones.embarques)}
          {msSelect("impexp", "Impexp", opciones.impexp)}

          <div className="flex flex-col gap-1.5">
            <label className="text-[0.7rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Ducafast</label>
            <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)" }}>
              {([["todos", "Todos"], ["si", "Sí"], ["no", "No"]] as const).map(([v, l]) => (
                <button key={v} onClick={() => set({ ducafast: v })}
                  className="px-3 py-2 text-[0.78rem] font-semibold transition-colors"
                  style={{
                    background: f.ducafast === v ? "var(--bg-accent-soft)" : "var(--bg-surface)",
                    color: f.ducafast === v ? "var(--accent-light)" : "var(--text-secondary)",
                  }}>{l}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[0.7rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Métrica</label>
            <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)" }}>
              {(["mediana", "promedio", "p90"] as Metrica[]).map((m) => (
                <button key={m} onClick={() => set({ metrica: m })}
                  className="px-3 py-2 text-[0.78rem] font-semibold transition-colors"
                  style={{
                    background: f.metrica === m ? "var(--bg-accent-soft)" : "var(--bg-surface)",
                    color: f.metrica === m ? "var(--accent-light)" : "var(--text-secondary)",
                  }}>{METRICA_LABEL[m]}</button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[0.7rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Tarifa (USD/h)</span>
            <input
              type="number" min={0} step={0.5} value={tarifa}
              onChange={(e) => setTarifa(Math.max(0, Number(e.target.value) || 0))}
              className="w-24 rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <label className="text-[0.7rem] font-medium uppercase tracking-wide text-[var(--text-muted)]" title="Tramo de la cadena Creado→Firma que se quiere medir">
              Tiempo
            </label>
            <div className="flex items-center gap-1.5">
              <select value={f.etapaDesde} disabled={!!persona} onChange={(e) => set({ etapaDesde: e.target.value as EtapaKey })}
                className="rounded-lg border px-2.5 py-2 text-[0.78rem] font-semibold outline-none"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-secondary)" }}>
                {ETAPAS.map((e) => <option key={e.key} value={e.key}>{e.corto}</option>)}
              </select>
              <span className="text-[0.72rem] text-[var(--text-muted)]">→</span>
              <select value={f.etapaHasta} disabled={!!persona} onChange={(e) => set({ etapaHasta: e.target.value as EtapaKey })}
                className="rounded-lg border px-2.5 py-2 text-[0.78rem] font-semibold outline-none"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-secondary)" }}>
                {ETAPAS.map((e) => <option key={e.key} value={e.key}>{e.corto}</option>)}
              </select>
            </div>
          </div>
        </div>

        {tramoLabel && (
          <p className="mt-2 text-[0.68rem] text-[var(--text-muted)]">
            Tramo: {recorridoAlcance(alcance)}
          </p>
        )}
      </div>}

      {/* Línea de tiempo (slicer de periodo).
          SIN envoltorio: `position: sticky` no puede salir de su contenedor
          padre, así que un div del alto del propio timeline lo despegaría de
          inmediato. Su padre tiene que ser el contenedor del reporte entero. */}
      <TimelineMeses meses={mesesTimeline} seleccion={f.meses} onChange={(v) => set({ meses: v })} />

      {/* ── Resumen de una pantalla: Files y costo con / sin Ducafast y beneficio ── */}
      <ResumenDucafast periodo={periodoLabel} filesCon={filesCon} filesSin={filesSin} ahorro={ahorro} tarifa={tarifa} agunsa={beneficioAg} />

      {f.metrica === "promedio" && (
        <div className="mb-4 rounded-lg border px-4 py-2.5 text-[0.78rem]"
          style={{ background: "var(--pill-parahoy-bg)", borderColor: "var(--pill-parahoy-br)", color: "var(--pill-parahoy-fg)" }}>
          Las distribuciones están muy sesgadas: la mediana del ciclo ronda las 3 h y el promedio supera las 18 h.
          El promedio por sí solo no describe el comportamiento típico — contrástalo con la mediana y el P90.
        </div>
      )}

      {/* ── Barra del ciclo ── */}
      <BarraCiclo comp={comp} metricaLabel={METRICA_LABEL[f.metrica]} activa={etapaActiva} onActivar={setEtapaActiva} tramo={tramoLabel} />

      {/* ── Indicadores por etapa ── */}
      {/* T0 (aparte, borde punteado) + una tarjeta por etapa (solo las del tramo elegido) + el Total */}
      <div className={`mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 ${hayT0 ? "lg:grid-cols-4 xl:grid-cols-7" : "lg:grid-cols-6"}`}>
        {hayT0 && (
          <IndicadorCard label={T0.corto} sub={T0.label} valor={t0.valor} dias={enDiasHabiles(t0.valor)} aparte
            variacion={conFiltros && t0Global.valor != null && t0Global.valor > 0 && t0.valor != null ? (t0.valor - t0Global.valor) / t0Global.valor : null}
            cobertura={t0.cobertura} n={t0.n} />
        )}
        {indicadores.map((i) => {
          const g = globales.find((x) => x.key === i.key)?.valor ?? null;
          const variacion = conFiltros && g != null && g > 0 && i.valor != null ? (i.valor - g) / g : null;
          return (
            <IndicadorCard key={i.key} label={i.corto} sub={i.label} valor={i.valor}
              dias={enDiasHabiles(i.valor)} variacion={variacion} cobertura={i.cobertura} n={i.n} />
          );
        })}
      </div>
      <p className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
        {METRICA_LABEL[f.metrica]} en horario hábil (L–J 08:00–13:00 y 14:00–18:00 · V hasta 17:00; almuerzo y
        fin de semana no cuentan). Cadena{tramoLabel ? ` (tramo ${tramoLabel})` : ""}: {ETAPAS.filter((e) => alcance.includes(e.key)).map((e) => `${e.corto} ${e.label}`).join(" · ")}. El Total se
        calcula por File y solo incluye los que recorrieron las {alcance.length} etapas — por eso su cobertura es menor.
        {hayT0 && <> {T0.corto} ({T0.label}) se mide aparte con el mismo horario: no entra al Total ni a los costos, y
          los Files con la Solicitud después de Creado no cuentan en T0 (se listan en «Files a revisar»).</>}
      </p>

      {/* ── Costo por File (acordeón) ── */}
      <div className="mt-5">
        <CostoUnitario
          costo={costoUnit} unitario={unitario} ahorro={ahorro} ahorroTiempos={ahorroTiempos} beneficioT0={beneficioT0} serieAhorro={serieAhorro} proyeccion={proyeccion}
          onSeleccionarPeriodo={(clave) => { if (!porDia) alternar("meses", clave); }}
          abiertoInicial={esCku || !!persona} soloCostoBeneficio={esCku} persona={esCku ? null : persona}
        />
      </div>

      {!esCku && <>
      {/* ── Capacidad instalada ── */}
      <Bloque titulo="Capacidad instalada" badge={tramoLabel ? `$${tarifa}/h · ${tramoLabel}` : `$${tarifa}/h`}>
        <CapacidadInstalada
          personas={personas}
          ventana={ventana}
          tarifa={tarifa}
          tramo={tramoLabel}
          onFiltrarPersona={(clave, rol) => {
            if (rol === "usuario") set({ usuarios: [clave] });
            else set({ analistas: [clave] });
          }}
        />
      </Bloque>

      {/* ── T0: Solicitud después de Creado ── */}
      {hayT0 && (
        <Bloque titulo="Files a revisar: Solicitud después de Creado"
          badge={revisarT0.length ? revisarT0.length.toLocaleString("es-GT") : undefined}
          nota="No cuentan en T0. Ordenados de la diferencia más grande a la más chica (horas hábiles).">
          {revisarT0.length === 0 ? (
            <div className="rounded-xl border px-4 py-5 text-center text-[0.8rem] text-[var(--text-muted)]"
              style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}>
              No hay Files con la Solicitud después de Creado con estos filtros.
            </div>
          ) : (
            <>
              <div className="table-wrap" style={{ maxHeight: 420 }}>
                <table className="pmo">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Solicitud</th>
                      <th>Creado</th>
                      <th>Usuario</th>
                      <th>Cliente</th>
                      <th style={{ textAlign: "right" }}>Diferencia hábil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revisarT0.slice(0, 200).map((e) => (
                      <tr key={e.file}>
                        <td className="ini-id">{e.file}</td>
                        <td className="whitespace-nowrap text-[var(--text-secondary)]">{fmtFechaCorta(e.solicitud)}</td>
                        <td className="whitespace-nowrap text-[var(--text-secondary)]">{fmtFechaCorta(e.creado)}</td>
                        <td className="max-w-[180px] truncate text-[var(--text-secondary)]" title={e.usuarios.join(" · ")}>{e.usuarios.join(" · ")}</td>
                        <td className="max-w-[220px] truncate text-[var(--text-secondary)]" title={e.clientes.join(" · ")}>{e.clientes.join(" · ")}</td>
                        <td className="whitespace-nowrap text-right tabular-nums font-semibold" style={{ color: "var(--bad)" }}>
                          {fmtConSigno(e.t0Diferencia)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {revisarT0.length > 200 && (
                <p className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
                  Se muestran los primeros 200 de {revisarT0.length.toLocaleString("es-GT")}. El CSV del Detalle los marca todos (columna T0_revisar).
                </p>
              )}
            </>
          )}
        </Bloque>
      )}

      {/* ── Detalle y exportación ── */}
      <Bloque titulo="Detalle" badge={`${exps.length.toLocaleString("es-GT")} Files`}>
        <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
          <button onClick={descargarCSV}
            className="rounded-lg border px-3.5 py-2 text-[0.78rem] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--accent)", color: "var(--accent-light)" }}>
            ↓ Exportar CSV
          </button>
          <span className="text-[0.72rem] text-[var(--text-muted)]">
            Exporta el recorte filtrado completo, con los tiempos en hh:mm:ss y también en segundos.
          </span>
        </div>
        <div className="table-wrap">
          <table className="pmo">
            <thead>
              <tr>
                <th>File</th>
                <th>Creado</th>
                <th>Cliente</th>
                <th>Analista</th>
                <th>Mesa</th>
                {hayT0 && <th style={{ textAlign: "center" }} title={`${T0.label} · fuera del Total`}>{T0.corto}</th>}
                {ETAPAS.map((e) => <th key={e.key} style={{ textAlign: "center" }}>{e.corto}</th>)}
                <th style={{ textAlign: "center" }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {exps.slice(0, 200).map((e) => (
                <tr key={e.file}>
                  <td className="ini-id">{e.file}</td>
                  <td className="text-[var(--text-secondary)]">
                    {e.creado ? e.creado.toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" }) : "—"}
                  </td>
                  <td className="max-w-[220px] truncate text-[var(--text-secondary)]" title={e.clientes.join(" · ")}>
                    {e.clientes.join(" · ")}
                  </td>
                  <td className="max-w-[180px] truncate text-[var(--text-secondary)]" title={e.analistas.join(" · ")}>
                    {e.analistas.join(" · ")}
                  </td>
                  <td className="text-[var(--text-secondary)]">{e.mesas.join(" · ")}</td>
                  {hayT0 && (
                    <td className="tabular-nums text-center"
                      title={e.t0Invertido ? "Solicitud después de Creado: no cuenta en T0" : undefined}
                      style={{ color: e.t0Invertido ? "var(--bad)" : e.t0 == null ? "var(--text-disabled)" : "var(--text-secondary)" }}>
                      {e.t0Invertido ? fmtConSigno(e.t0Diferencia) : e.t0 == null ? "—" : fmtHHMMSS(e.t0)}
                    </td>
                  )}
                  {ETAPAS.map((et) => (
                    <td key={et.key} className="tabular-nums text-center"
                      style={{ color: e.etapas[et.key] == null ? "var(--text-disabled)" : "var(--text-secondary)" }}>
                      {e.etapas[et.key] == null ? "—" : fmtHHMMSS(e.etapas[et.key])}
                    </td>
                  ))}
                  <td className="tabular-nums text-center font-semibold"
                    style={{ color: e.total == null ? "var(--text-disabled)" : undefined }}>
                    {e.total == null ? "—" : fmtHHMMSS(e.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {exps.length > 200 && (
          <p className="mt-2 text-[0.72rem] text-[var(--text-muted)]">
            Se muestran los primeros 200 de {exps.length.toLocaleString("es-GT")} Files. La exportación incluye todos.
          </p>
        )}
        <p className="mt-1 text-[0.7rem] text-[var(--text-muted)]">
          Hitos disponibles en el origen: {HITOS.map((h) => h.label).join(" · ")}.
        </p>
      </Bloque>
      </>}
    </div>
  );
}
