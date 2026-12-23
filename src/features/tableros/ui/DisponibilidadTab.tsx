"use client";

// Pestaña «Disponibilidad» de /tableros (pedido 2026-12-23): cuántas tareas abiertas tiene cada persona en un periodo y semana por
// semana, para ver quién está disponible antes de asignar. Una tarea = item o subitem de un proyecto con Responsable y CPM que sigue
// abierto (reglas en dominio/carga.ts). Solo se cuentan tareas, sin horas. Disponible = ninguna tarea en el periodo.
// Vacaciones y ausencias: después, de una fuente externa.

import { Fragment, useMemo, useState } from "react";
import { ErrorBox, Loader } from "@/components/ui";
import { hoyLocal } from "../dominio/formulas";
import { claveNombre } from "../dominio/personas";
import {
  masDias, nTareas, semanasLaborales, tareasEnPeriodo, textoFecha, lunesDe, type Asignacion,
} from "../dominio/carga";
import { estiloControl, useCarga } from "./comun";
import { ListaTareas } from "./tablero/AvisoCarga";

interface PersonaDisp { id: string; nombre: string; activo: boolean; rol: string | null; grupo: string | null; tld: string | null }

/** Tope de semanas que se muestran como columnas. */
const MAX_SEMANAS = 12;
/** Periodo por defecto: esta semana y las 3 siguientes. */
const SEMANAS_DEFECTO = 4;

const roles = (p: PersonaDisp) => (p.rol ?? "").split(",").map((r) => r.trim()).filter(Boolean);

export default function DisponibilidadTab() {
  const { data, error } = useCarga<{ asignaciones: Asignacion[]; personas: PersonaDisp[] }>("/api/tableros/carga");
  const hoy = hoyLocal();
  const [desde, setDesde] = useState(() => lunesDe(hoy));
  const [hasta, setHasta] = useState(() => masDias(lunesDe(hoy), SEMANAS_DEFECTO * 7 - 3));
  const [busca, setBusca] = useState("");
  const [rol, setRol] = useState("");
  const [grupo, setGrupo] = useState("");
  const [ver, setVer] = useState<"todas" | "disponibles" | "ocupadas">("todas");
  const [abierta, setAbierta] = useState<string | null>(null);

  const periodo = useMemo(() => (desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde }), [desde, hasta]);
  const semanas = useMemo(() => {
    const todas = semanasLaborales(periodo.desde, MAX_SEMANAS);
    return todas.filter((s) => s.desde <= periodo.hasta);
  }, [periodo.desde, periodo.hasta]);

  const personas = useMemo(() => (data?.personas ?? []).filter((p) => p.activo), [data]);
  const opcionesRol = useMemo(() => [...new Set(personas.flatMap(roles))].sort((a, b) => a.localeCompare(b, "es")), [personas]);
  const opcionesGrupo = useMemo(() => [...new Set(personas.map((p) => p.grupo).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b, "es")), [personas]);

  const filas = useMemo(() => {
    const asig = data?.asignaciones ?? [];
    return personas
      .filter((p) => !busca || claveNombre(p.nombre).includes(claveNombre(busca)))
      .filter((p) => !rol || roles(p).includes(rol))
      .filter((p) => !grupo || p.grupo === grupo)
      .map((p) => ({
        persona: p,
        tareas: tareasEnPeriodo(asig, p.id, periodo, hoy),
        porSemana: semanas.map((s) => tareasEnPeriodo(asig, p.id, s, hoy).length),
      }))
      .filter((f) => ver === "todas" || (ver === "disponibles" ? f.tareas.length === 0 : f.tareas.length > 0))
      .sort((a, b) => a.tareas.length - b.tareas.length || a.persona.nombre.localeCompare(b.persona.nombre, "es"));
  }, [data, personas, busca, rol, grupo, ver, periodo, semanas, hoy]);

  if (error) return <ErrorBox msg={error} />;
  if (!data) return <Loader />;

  const disponibles = filas.filter((f) => f.tareas.length === 0).length;
  const maximo = Math.max(1, ...filas.flatMap((f) => f.porSemana));
  /** Fondo de la celda según cuántas tareas tiene esa semana (más tareas, más intenso). */
  const fondo = (n: number) => (n ? `color-mix(in srgb, var(--accent) ${Math.round(12 + (n / maximo) * 45)}%, transparent)` : undefined);

  return (
    <div>
      <p className="mb-3 max-w-3xl text-[0.82rem] text-[var(--text-muted)]">
        Cuántas tareas abiertas tiene cada persona: items y subitems de los proyectos con Responsable y CPM que no están hechos, en pausa ni
        fuera de medición. Una tarea vencida que sigue abierta cuenta hasta hoy. <b>Disponible</b> = sin tareas en el periodo.
      </p>

      <div className="mb-3 flex flex-wrap items-end gap-2.5">
        <label className="flex flex-col text-[0.72rem] font-semibold text-[var(--text-muted)]">
          Desde
          <input type="date" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} {...estiloControl} />
        </label>
        <label className="flex flex-col text-[0.72rem] font-semibold text-[var(--text-muted)]">
          Hasta
          <input type="date" value={hasta} onChange={(e) => e.target.value && setHasta(e.target.value)} {...estiloControl} />
        </label>
        <input placeholder="Buscar persona…" value={busca} onChange={(e) => setBusca(e.target.value)} {...estiloControl} />
        <select value={rol} onChange={(e) => setRol(e.target.value)} {...estiloControl}>
          <option value="">Todos los roles</option>
          {opcionesRol.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={grupo} onChange={(e) => setGrupo(e.target.value)} {...estiloControl}>
          <option value="">Todos los grupos</option>
          {opcionesGrupo.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <select value={ver} onChange={(e) => setVer(e.target.value as typeof ver)} {...estiloControl}>
          <option value="todas">Todas las personas</option>
          <option value="disponibles">Solo disponibles</option>
          <option value="ocupadas">Solo con tareas</option>
        </select>
      </div>

      <p className="mb-2 text-[0.8rem] text-[var(--text-secondary)]">
        {textoFecha(periodo.desde)} → {textoFecha(periodo.hasta)} · <b style={{ color: "var(--ok)" }}>{disponibles} disponibles</b> de {filas.length}
        {semanas.length === MAX_SEMANAS && semanas[semanas.length - 1].hasta < periodo.hasta && ` · se muestran las primeras ${MAX_SEMANAS} semanas`}
      </p>

      <div className="overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
        <table className="w-full border-collapse text-[0.8rem]">
          <thead>
            <tr style={{ background: "var(--bg-base)" }}>
              <th className="px-3 py-2 text-left font-semibold text-[var(--text-secondary)]">Persona</th>
              <th className="px-3 py-2 text-left font-semibold text-[var(--text-secondary)]">Rol</th>
              <th className="px-3 py-2 text-left font-semibold text-[var(--text-secondary)]">En el periodo</th>
              {semanas.map((s) => (
                <th key={s.desde} className="px-2 py-2 text-center font-semibold text-[var(--text-secondary)]" title={`${textoFecha(s.desde)} → ${textoFecha(s.hasta)}`}>
                  {textoFecha(s.desde).replace(/\s*\d{4}$/, "")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!filas.length && <tr><td colSpan={3 + semanas.length} className="px-3 py-6 text-center text-[var(--text-muted)]">Nadie con esos filtros.</td></tr>}
            {filas.map((f) => (
              <Fragment key={f.persona.id}>
                <tr
                  className="cursor-pointer hover:bg-[var(--bg-hover)]" style={{ borderTop: "1px solid var(--border-subtle)" }}
                  onClick={() => setAbierta(abierta === f.persona.id ? null : f.persona.id)}
                  title={f.tareas.length ? "Ver sus tareas en el periodo" : undefined}
                >
                  <td className="px-3 py-1.5 font-semibold text-[var(--text-primary)]">
                    {f.tareas.length > 0 && <span className="mr-1 text-[var(--text-muted)]">{abierta === f.persona.id ? "▾" : "▸"}</span>}
                    {f.persona.nombre}
                  </td>
                  <td className="px-3 py-1.5 text-[var(--text-muted)]">{f.persona.rol ?? ""}</td>
                  <td className="px-3 py-1.5 font-semibold" style={{ color: f.tareas.length ? "var(--text-primary)" : "var(--ok)" }}>
                    {f.tareas.length ? nTareas(f.tareas.length) : "Disponible"}
                  </td>
                  {f.porSemana.map((n, i) => (
                    <td key={semanas[i].desde} className="px-2 py-1.5 text-center font-semibold" style={{ background: fondo(n), color: n ? "var(--text-primary)" : "var(--text-muted)" }}>
                      {n || "·"}
                    </td>
                  ))}
                </tr>
                {abierta === f.persona.id && f.tareas.length > 0 && (
                  <tr>
                    <td colSpan={3 + semanas.length} className="px-6 pb-2.5" style={{ background: "var(--bg-base)" }}>
                      <ListaTareas traslape={{ personaId: f.persona.id, tareas: f.tareas }} hoy={hoy} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
