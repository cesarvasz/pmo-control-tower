"use client";

// Reporte de Implementación (archivo "Clonacion files" → pestaña
// "implementacion"). Se monta como pestaña dentro de la página ROI, hermana de
// 003 y de Clonación pero con su propio dominio (lib/implementaciones.ts) — no
// comparte código con ellas a propósito.
//
// Vista principal: Clientes en filas y, por mes de facturación, Volumen (cantidad de
// files) y Profit (suma). Los clientes de un grupo (GRUPOS_CLIENTES) son una sola fila,
// con su cumplimiento y su filtro de Cliente, que se expande para ver a cada uno. Los filtros de cliente y de mes (este último con línea de
// tiempo + selector) recortan las filas ANTES de agrupar, así que KPIs, matriz y
// detalle siempre cuadran; la línea de tiempo muestra solo los meses del cliente elegido.
// El botón «Metas» abre un popup para capturar, por cliente, Vol y CM1 (iguales todos
// los meses) y, por mes, el % de la meta a alcanzar; con eso la matriz agrega las
// columnas de la meta y «% Meta» (Profit real ÷ Vol × CM1) por mes, y el detalle agrega
// un semáforo por file (¿su Profit alcanza el CM1 de su cliente?).

import { useEffect, useMemo, useState } from "react";
import { FilterReset, SectionHeader } from "@/components/ui";
import MultiSelect, { type MSOption } from "@/components/MultiSelect";
import { useMe } from "@/context/PermissionsContext";
import { authedFetch, pedirJson } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import { hasAction } from "@/lib/permissions";
import TimelineImplementacion from "@/components/implementacion/TimelineImplementacion";
import TablaClienteMes from "@/components/implementacion/TablaClienteMes";
import TablaDetalleImplementacion from "@/components/implementacion/TablaDetalleImplementacion";
import MetasModal from "@/components/implementacion/MetasModal";
import {
  SIN_FECHA, agruparPorClienteYMes, contarPorCliente, filtrarPorClientes, filtrarPorMeses, fmtImporte, indexarMetas, soloDesdeMedicion,
  serieMensual, totalesImplementacion,
} from "@/lib/implementaciones";
import type { ImplementacionRow, MetaCliente, MetasImplementacionDoc, ObjetivoMes } from "@/types";

function KpiCard({ label, valor, color }: { label: string; valor: string; color?: string }) {
  return (
    <div className="flex flex-col rounded-xl border p-[18px] text-center"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
      <div className="text-[0.85rem] font-bold uppercase tracking-wider text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 tabular-nums text-[1.9rem] font-extrabold leading-none"
        style={{ color: color ?? "var(--card-value-total)" }}>
        {valor}
      </div>
    </div>
  );
}

export default function ReporteImplementacion({ rows }: { rows: ImplementacionRow[] }) {
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [clientesElegidos, setClientesElegidos] = useState<string[]>([]);

  // Todos los clientes de la hoja (sin importar ningún filtro), del de más volumen al de
  // menos: alimentan el selector de cliente y el popup de cumplimiento, que edita a todos.
  const clientesTodos = useMemo(() => agruparPorClienteYMes(rows).clientes.map((c) => c.cliente), [rows]);
  // Si al recargar desaparece un cliente que estaba elegido, se descarta (igual que los meses).
  const clientes = useMemo(
    () => clientesElegidos.filter((c) => clientesTodos.includes(c)), [clientesElegidos, clientesTodos]);
  const porCliente = useMemo(() => filtrarPorClientes(rows, clientes), [rows, clientes]);

  // La línea de tiempo y el selector de mes reflejan al cliente elegido: lo que muestran
  // siempre cuadra con lo que se ve abajo.
  const serie = useMemo(() => serieMensual(porCliente), [porCliente]);
  // Meses con fecha de la hoja, sin importar ningún filtro: el popup de cumplimiento edita todos.
  const mesesHoja = useMemo(
    () => serieMensual(rows).filter((p) => p.clave !== SIN_FECHA), [rows]);

  // Metas (Vol y CM1 por cliente, igual para todos los meses; y el % a alcanzar de cada
  // mes): viven en Supabase, no en la hoja. Si no cargan, la tabla sigue funcionando —
  // solo faltan las columnas de meta y de % de meta.
  const { me } = useMe();
  const puedeEditarMetas = hasAction(me?.permissions, "edit_implementacion_metas");
  const [metas, setMetas] = useState<MetaCliente[]>([]);
  const [objetivos, setObjetivos] = useState<ObjetivoMes[]>([]);
  const [errorMetas, setErrorMetas] = useState("");
  const [metasAbierto, setMetasAbierto] = useState(false);

  const aplicarDoc = (doc: Pick<MetasImplementacionDoc, "metas" | "objetivos">) => {
    setMetas(doc.metas);
    setObjetivos(doc.objetivos);
  };

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const res = await authedFetch("/api/roi/implementacion/metas");
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
        const doc = (await res.json()) as MetasImplementacionDoc;
        if (vivo) { setMetas(doc.metas); setObjetivos(doc.objetivos); }
      } catch (err) {
        if (vivo) setErrorMetas(err instanceof Error ? err.message : "No se pudo cargar el cumplimiento");
      }
    })();
    return () => { vivo = false; };
  }, []);
  // En vivo: las metas que otro cambie se ven sin recargar.
  useRecargaEnVivo<MetasImplementacionDoc>({
    url: "/api/roi/implementacion/metas",
    cargar: () => pedirJson<MetasImplementacionDoc>("/api/roi/implementacion/metas", "silenciosa"),
    aplicar: (doc) => { setMetas(doc.metas); setObjetivos(doc.objetivos); setErrorMetas(""); },
  });

  const metasPorCliente = useMemo(() => indexarMetas(metas, objetivos), [metas, objetivos]);

  // Si al recargar (o al cambiar de cliente) desaparece un mes que estaba elegido, se
  // descarta: dejarlo vaciaría la vista sin que haya nada que el usuario pueda quitar.
  const meses = useMemo(() => elegidos.filter((m) => serie.some((p) => p.clave === m)), [elegidos, serie]);
  const filtradas = useMemo(() => filtrarPorMeses(porCliente, meses), [porCliente, meses]);
  // Sin filtro de mes, la matriz muestra a cada cliente solo desde el mes en que empieza a medirse su
  // cumplimiento («Desde»). Si se filtra por mes de facturación, se ve todo lo de esos meses (los
  // anteriores al «Desde» con su conteo y Profit, sin % de cumplimiento).
  const matriz = useMemo(
    () => agruparPorClienteYMes(meses.length > 0 ? filtradas : soloDesdeMedicion(filtradas, metasPorCliente)),
    [filtradas, meses, metasPorCliente],
  );
  const totales = useMemo(() => totalesImplementacion(filtradas), [filtradas]);
  const opcionesMes = useMemo<MSOption[]>(
    () => serie.map((p) => ({ value: p.clave, label: p.label, count: p.volumen })), [serie]);
  // Todos los clientes siempre están en la lista (uno elegido nunca desaparece); el número
  // de cada uno cuenta sus registros de los meses elegidos.
  const opcionesCliente = useMemo<MSOption[]>(() => {
    const cuenta = contarPorCliente(filtrarPorMeses(rows, meses));
    return clientesTodos.map((c) => ({ value: c, label: c, count: cuenta.get(c) ?? 0 }));
  }, [rows, meses, clientesTodos]);

  const alternarMes = (clave: string) =>
    setElegidos(meses.includes(clave) ? meses.filter((m) => m !== clave) : [...meses, clave]);
  const limpiarFiltros = () => { setElegidos([]); setClientesElegidos([]); };

  return (
    <div>
      <SectionHeader
        title="Implementación"
        badge={`${filtradas.length.toLocaleString("es-GT")} de ${rows.length.toLocaleString("es-GT")} registros`}
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <MultiSelect
          label="Cliente"
          options={opcionesCliente}
          selected={clientes}
          onToggle={(v, ch) =>
            setClientesElegidos(ch ? [...clientes.filter((c) => c !== v), v] : clientes.filter((c) => c !== v))}
          onToggleAll={() => setClientesElegidos([])}
        />
        <MultiSelect
          label="Mes de facturación"
          options={opcionesMes}
          selected={meses}
          onToggle={(v, ch) => setElegidos(ch ? [...meses.filter((m) => m !== v), v] : meses.filter((m) => m !== v))}
          onToggleAll={() => setElegidos([])}
        />
        {(meses.length > 0 || clientes.length > 0) && <FilterReset onClick={limpiarFiltros} />}

        <button
          type="button"
          onClick={() => setMetasAbierto(true)}
          className="ml-auto self-end whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: "var(--accent)", color: "var(--accent-light)" }}
          title="Capturar el cumplimiento de cada cliente (Vol × CM1) y el % a alcanzar de cada mes"
        >
          🎯 Cumplimiento{metasPorCliente.clientes.size > 0 ? ` (${metasPorCliente.clientes.size})` : ""}
        </button>
      </div>

      {errorMetas && (
        <div className="-mt-2 mb-4 text-[0.85rem]" style={{ color: "var(--warn)" }}>
          No se pudo cargar el cumplimiento ({errorMetas}); no se mostrará el % de cumplimiento.
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Volumen" valor={filtradas.length.toLocaleString("es-GT")} />
        <KpiCard label="Ingresos facturados" valor={fmtImporte(totales.ingresos)} />
        <KpiCard label="Egresos liquidados" valor={fmtImporte(totales.egresos)} />
        <KpiCard label="Profit" valor={fmtImporte(totales.profit)}
          color={totales.profit < 0 ? "var(--bad)" : "var(--ok)"} />
      </div>

      <div className="mb-5">
        <TimelineImplementacion serie={serie} seleccion={meses} onAlternarMes={alternarMes} />
      </div>

      <section className="mt-7">
        <SectionHeader title="Por cliente y mes"
          badge={`${matriz.clientes.reduce((s, c) => s + (c.miembros?.length ?? 1), 0).toLocaleString("es-GT")} clientes`} />
        <TablaClienteMes matriz={matriz} metas={metasPorCliente} />
      </section>

      <section className="mt-7">
        <SectionHeader title="Detalle" badge={`${filtradas.length.toLocaleString("es-GT")} registros`} />
        <TablaDetalleImplementacion rows={filtradas} metas={metasPorCliente} />
      </section>

      {metasAbierto && (
        <MetasModal
          clientes={clientesTodos}
          meses={mesesHoja}
          metas={metas}
          objetivos={objetivos}
          puedeEditar={puedeEditarMetas}
          onClose={() => setMetasAbierto(false)}
          onGuardado={aplicarDoc}
        />
      )}
    </div>
  );
}
