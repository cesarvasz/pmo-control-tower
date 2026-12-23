"use client";

// Pestaña «Aprobadas» de /tableros (2026-12-09; antes en Calidad & Cumplimiento): las Iniciativas ya aprobadas. Al aprobar una iniciativa en la pestaña Iniciativas ya no se
// pregunta la Clase: queda «Aprobada» y aquí un Admin (acción «edit_clasificacion») elige una PLANTILLA; la plantilla ya trae su Clase A, B o C
// (se le pone en Tableros → Plantillas → Editar). Eso mueve el Status de la iniciativa a PM "A"/"B"/"C" (POST /api/iniciativas/clase). Por defecto se ven las que faltan por clasificar; la Clase de una ya clasificada también se puede corregir.
// Sin el permiso, la lista se ve igual pero sin el dropdown.

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/context/DataContext";
import { useMe } from "@/context/PermissionsContext";
import { authedFetch, type ActividadPeticion } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import type { ClaseAsignable } from "@/lib/claseProyecto";
import { filasAprobadas, pasaFiltroAprobadas, type FilaAprobada, type FiltroAprobadas } from "@/lib/aprobadas";
import { hasAction } from "@/lib/permissions";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";
import DatosFaltantesModal from "@/components/DatosFaltantesModal";
import CrearProyectoModal from "@/components/CrearProyectoModal";
import RevisionIniciativaModal from "@/components/RevisionIniciativaModal";
import type { DecisionRevision } from "@/features/tableros/dominio/acciones-iniciativa";
import MultiSelect, { type MSOption } from "@/components/MultiSelect";
import { EmptyRow, FilterReset, StatCard } from "@/components/ui";
import type { IniItem } from "@/types";

const FILTROS: [FiltroAprobadas, string][] = [["sin-clase", "Por clasificar"], ["todas", "Todas"], ["A", "Clase A"], ["B", "Clase B"], ["C", "Clase C"]];
const FILTRO_INICIAL: FiltroAprobadas = "sin-clase";

type Dimension = "pm" | "cku" | "sponsor";
const SIN_FILTROS: Record<Dimension, string[]> = { pm: [], cku: [], sponsor: [] };

interface PlantillaConClase { id: string; nombre: string; clase: ClaseAsignable }
/** El proyecto que la app creó para una iniciativa al clasificarla. */
interface ProyectoIni { id: string; codigo: string; nombre: string }
interface PlantillasYProyectos { plantillas: PlantillaConClase[]; proyectos: Record<string, ProyectoIni> }

/** Las plantillas con Clase y los proyectos ya creados desde una iniciativa (GET /api/iniciativas/clase). */
async function leerPlantillasYProyectos(actividad?: ActividadPeticion): Promise<PlantillasYProyectos> {
  const r = await authedFetch("/api/iniciativas/clase", { actividad });
  const j = (await r.json().catch(() => ({}))) as Partial<PlantillasYProyectos> & { error?: string };
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return { plantillas: j.plantillas ?? [], proyectos: j.proyectos ?? {} };
}

const sinDato = <span className="text-[var(--text-disabled)]">—</span>;

export default function AprobadasTab({ ini }: { ini: IniItem[] }) {
  const { me } = useMe();
  const { setClaseIni, refresh } = useData();
  const puedeClase = hasAction(me?.permissions, "edit_clasificacion");

  const [filtro, setFiltro] = useState<FiltroAprobadas>(FILTRO_INICIAL);
  const [sel, setSel] = useState<Record<Dimension, string[]>>(SIN_FILTROS);
  /** Las que se clasificaron en esta visita: se quedan en «Por clasificar» (marcadas) para poder corregir un clic equivocado. */
  const [recien, setRecien] = useState<Set<string>>(new Set());
  const [guardando, setGuardando] = useState<string | null>(null);
  const [error, setError] = useState("");
  /** Las plantillas con Clase (null = cargando). La Clase de una iniciativa sale de la plantilla que se elige. */
  const [plantillas, setPlantillas] = useState<PlantillaConClase[] | null>(null);
  /** Los proyectos que la app creó desde iniciativas (por Ini ID): se miden desde la app, no desde Monday. */
  const [proyectos, setProyectos] = useState<Record<string, ProyectoIni>>({});
  const [aviso, setAviso] = useState("");
  const [faltantes, setFaltantes] = useState<FilaAprobada | null>(null);
  /** La iniciativa a la que se le eligió plantilla y todavía no tiene proyecto: espera que se confirme crearlo (popup). */
  const [pendiente, setPendiente] = useState<{ fila: FilaAprobada; plantillaId: string } | null>(null);
  /** La iniciativa que el Admin está rechazando o regresando (popup con el motivo opcional). */
  const [revisando, setRevisando] = useState<{ fila: FilaAprobada; decision: DecisionRevision } | null>(null);
  /** Las que se rechazaron o regresaron en esta visita: dejan de verse al instante (ya no están «Aprobada»). */
  const [revisadas, setRevisadas] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!puedeClase) return;
    let vivo = true;
    leerPlantillasYProyectos()
      .then((d) => { if (vivo) { setPlantillas(d.plantillas); setProyectos(d.proyectos); } })
      .catch((e) => { if (vivo) { setPlantillas([]); setError(`No se pudieron cargar las plantillas: ${e instanceof Error ? e.message : "error"}`); } });
    return () => { vivo = false; };
  }, [puedeClase]);
  // En vivo: si otro Admin crea el proyecto de una iniciativa (o cambia una plantilla), se ve aquí sin recargar.
  useRecargaEnVivo<PlantillasYProyectos>({
    url: puedeClase ? "/api/iniciativas/clase" : null,
    cargar: () => leerPlantillasYProyectos("silenciosa"),
    aplicar: (d) => { setPlantillas(d.plantillas); setProyectos(d.proyectos); },
  });

  const filas = useMemo(() => filasAprobadas(ini).filter((f) => !revisadas.has(f.id)), [ini, revisadas]);

  // Los números de cada filtro cuentan lo que quedaría con los OTROS filtros puestos.
  const pasaDim = (f: FilaAprobada, ignorar?: Dimension) => (["pm", "cku", "sponsor"] as const).every((d) => ignorar === d || !sel[d].length || sel[d].includes(f[d]));
  const pasaClase = (f: FilaAprobada, v: FiltroAprobadas) => pasaFiltroAprobadas(f, v) || (v === "sin-clase" && recien.has(f.id));

  const opciones = (d: Dimension): MSOption[] => {
    const base = filas.filter((f) => pasaClase(f, filtro) && pasaDim(f, d));
    return [...new Set(filas.map((f) => f[d]).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "es"))
      .map((v) => ({ value: v, label: v, count: base.filter((f) => f[d] === v).length }));
  };
  const toggle = (d: Dimension) => (v: string, ch: boolean) =>
    setSel((s) => ({ ...s, [d]: ch ? [...s[d].filter((y) => y !== v), v] : s[d].filter((y) => y !== v) }));
  const limpiar = (d: Dimension) => () => setSel((s) => ({ ...s, [d]: [] }));

  const baseDim = filas.filter((f) => pasaDim(f));
  const cuenta = (v: FiltroAprobadas) => baseDim.filter((f) => pasaClase(f, v)).length;
  const visibles = baseDim.filter((f) => pasaClase(f, filtro));
  const porClasificar = filas.filter((f) => f.clase === null).length;
  const hayFiltro = filtro !== FILTRO_INICIAL || Object.values(sel).some((v) => v.length > 0);

  // Crear un proyecto no se deshace: se confirma en un popup antes, con su código (si ya nació uno de esta iniciativa, solo se corrige su Clase y
  // no se pregunta nada).
  const elegirPlantilla = (f: FilaAprobada, plantillaId: string) => {
    if (guardando || !plantillas?.some((p) => p.id === plantillaId)) return;
    if (proyectos[f.id]) { void clasificar(f, plantillaId); return; }
    setPendiente({ fila: f, plantillaId });
  };

  // Optimista: la Clase cambia al instante; si el servidor la rechaza, se muestra por qué y se vuelve a cargar lo real.
  const clasificar = async (f: FilaAprobada, plantillaId: string, codigo?: string) => {
    const plantilla = plantillas?.find((p) => p.id === plantillaId);
    if (!plantilla || guardando) return;
    setError(""); setAviso(""); setGuardando(f.id);
    setClaseIni(f.id, plantilla.clase);
    setRecien((r) => new Set(r).add(f.id));
    try {
      const res = await authedFetch("/api/iniciativas/clase", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ iniId: f.id, plantillaId, ...(codigo ? { codigo } : {}) }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; proyecto?: (ProyectoIni & { creado: boolean }) | null };
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      if (j.proyecto?.creado) {
        setProyectos((p) => ({ ...p, [f.id]: j.proyecto! }));
        setAviso(`Se creó el proyecto ${j.proyecto.codigo} · ${j.proyecto.nombre} desde la plantilla «${plantilla.nombre}». Revisa sus datos faltantes para que se mida bien; entra a las métricas en la próxima actualización (Actualizar, arriba).`);
      }
    } catch (e) {
      setRecien((r) => { const n = new Set(r); n.delete(f.id); return n; });
      setError(`No se pudo asignar la Clase de ${f.id}: ${e instanceof Error ? e.message : "error"}`);
      await refresh();
    } finally {
      setGuardando(null);
    }
  };

  // Rechazar / Regresar: la iniciativa sale de esta lista (queda «No aprobada» o «Regresada»). Si el servidor lo rechaza, el popup muestra por qué.
  const revisar = async (f: FilaAprobada, decision: DecisionRevision, motivo: string) => {
    const res = await authedFetch("/api/iniciativas/revision", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ iniId: f.id, decision, ...(motivo ? { motivo } : {}) }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
    setRevisando(null);
    setRevisadas((r) => new Set(r).add(f.id));
    setError("");
    setAviso(decision === "regresar"
      ? `${f.id} se regresó al PM${f.pm ? ` (${f.pm})` : ""}: le aparece en Tableros → Iniciativas como «Regresada» con la opción de volver a aprobarla.`
      : `${f.id} quedó como «No aprobada»: se cerró y ya no cuenta en ninguna métrica.`);
    void refresh();
  };

  return (
    <div>
      <p className="mb-4 text-[0.82rem] text-[var(--text-muted)]">
        Iniciativas ya aprobadas. Al aprobarlas en la pestaña Iniciativas no se pide la Clase: aquí un Admin elige una plantilla y la iniciativa toma la Clase de esa plantilla.
        Si todavía no tiene proyecto, la app lo crea desde la plantilla y se mide como proyecto según su Clase; con «Datos faltantes» ves qué le falta para medirse bien.
        Si no la apruebas, puedes <strong>Regresarla</strong> al PM (la ve y puede volver a aprobarla) o <strong>Rechazarla</strong> (queda «No aprobada»).
        {!puedeClase && " No tienes permiso para asignar la Clase."}
      </p>
      {puedeClase && plantillas?.length === 0 && !error && (
        <div className="mb-3 rounded-lg border px-3 py-2 text-[0.82rem]" style={{ borderColor: "var(--warn)", color: "var(--warn)" }}>
          Todavía no hay plantillas con Clase. Ábrelas en Tableros → Plantillas, usa «Editar» y asígnales la Clase A, B o C.
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-4 sm:max-w-md">
        <StatCard value={porClasificar} label="Por clasificar" color="var(--warn)" borderColor="var(--warn)"
          active={filtro === "sin-clase"} onClick={() => setFiltro("sin-clase")} />
        <StatCard value={filas.length} label="Aprobadas" active={filtro === "todas"} onClick={() => setFiltro("todas")} />
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3.5">
        <div className="flex flex-col gap-1.5">
          <span className="text-[0.7rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Clase</span>
          <div role="group" aria-label="Filtrar por clase" className="inline-flex flex-wrap rounded-lg border p-0.5"
            style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
            {FILTROS.map(([v, label]) => (
              <button key={v} type="button" onClick={() => setFiltro(v)} aria-pressed={filtro === v}
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
                style={filtro === v ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-secondary)" }}>
                {label}
                <span className="text-xs tabular-nums opacity-70">({cuenta(v)})</span>
              </button>
            ))}
          </div>
        </div>

        <MultiSelect label="PM" options={opciones("pm")} selected={sel.pm} onToggle={toggle("pm")} onToggleAll={limpiar("pm")} />
        <MultiSelect label="CKU" options={opciones("cku")} selected={sel.cku} onToggle={toggle("cku")} onToggleAll={limpiar("cku")} />
        <MultiSelect label="Sponsor" options={opciones("sponsor")} selected={sel.sponsor} onToggle={toggle("sponsor")} onToggleAll={limpiar("sponsor")} />

        {hayFiltro && <FilterReset onClick={() => { setSel(SIN_FILTROS); setFiltro(FILTRO_INICIAL); }} />}
      </div>

      {error && <div className="mb-3 rounded-lg border px-3 py-2 text-[0.82rem]" style={{ borderColor: "var(--bad)", color: "var(--bad)" }}>{error}</div>}
      {aviso && <div className="mb-3 rounded-lg border px-3 py-2 text-[0.82rem]" style={{ borderColor: "var(--ok)", color: "var(--ok)" }}>{aviso}</div>}

      {visibles.length === 0 ? (
        <EmptyRow msg={filtro === "sin-clase" && !hayFiltro ? "No hay iniciativas aprobadas por clasificar." : undefined} />
      ) : (
        <div className="table-wrap">
          <table className="pmo">
            <thead>
              <tr><th>ID</th><th>Nombre</th><th>PM</th><th>CKU</th><th>Sponsor</th><th>Clase</th><th>Proyecto</th></tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.id}>
                  <td className="ini-id" style={{ fontWeight: 600 }}>{f.id}</td>
                  <td className="max-w-[360px] truncate text-[var(--text-secondary)]" title={f.nombre}>{f.nombre || sinDato}</td>
                  <td className="pm-name">{f.pm || sinDato}</td>
                  <td style={{ color: "var(--text-secondary)" }}>{f.cku || sinDato}</td>
                  <td style={{ color: "var(--text-secondary)" }}>{f.sponsor || sinDato}</td>
                  <td>
                    {puedeClase ? (
                      <div className="flex items-center gap-2">
                        {f.clase && <span className="whitespace-nowrap text-[0.8rem] font-semibold text-[var(--text-secondary)]">Clase {f.clase}</span>}
                        <select
                          value="" onChange={(e) => elegirPlantilla(f, e.target.value)} disabled={guardando === f.id || !plantillas?.length}
                          aria-label={`Plantilla de ${f.id}`}
                          className="max-w-[240px] rounded-lg border px-2 py-1 text-[0.78rem] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-60"
                          style={{ borderColor: f.clase ? "var(--border)" : "var(--warn)", background: "var(--bg-base)" }}
                        >
                          <option value="" disabled>{plantillas === null ? "Cargando…" : f.clase ? "Cambiar plantilla…" : "Elige la plantilla…"}</option>
                          {(plantillas ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre} · Clase {p.clase}</option>)}
                        </select>
                        {recien.has(f.id) && f.clase && <span className="whitespace-nowrap text-[0.72rem] font-semibold text-[var(--ok)]">✓ Guardada</span>}
                        {!f.clase && (
                          <>
                            <button type="button" onClick={() => setRevisando({ fila: f, decision: "regresar" })} disabled={guardando === f.id}
                              title="Regresarla al PM para que la vuelva a aprobar"
                              className="whitespace-nowrap rounded-lg border px-2 py-1 text-[0.74rem] font-semibold disabled:opacity-60" style={{ borderColor: "var(--warn)", color: "var(--warn)", background: "var(--bg-surface)" }}>
                              Regresar
                            </button>
                            <button type="button" onClick={() => setRevisando({ fila: f, decision: "rechazar" })} disabled={guardando === f.id}
                              title="Rechazarla: queda como No aprobada"
                              className="whitespace-nowrap rounded-lg border px-2 py-1 text-[0.74rem] font-semibold disabled:opacity-60" style={{ borderColor: "var(--bad)", color: "var(--bad)", background: "var(--bg-surface)" }}>
                              Rechazar
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                      <span className="whitespace-nowrap text-[0.8rem] font-semibold" style={{ color: f.clase ? "var(--text-secondary)" : "var(--warn)" }}>
                        {f.clase ? `Clase ${f.clase}` : "Por clasificar"}
                      </span>
                    )}
                  </td>
                  <td>
                    {proyectos[f.id] ? (
                      <div className="flex items-center gap-2">
                        <span className="whitespace-nowrap text-[0.8rem] font-semibold text-[var(--accent)]" title={proyectos[f.id].nombre}>{proyectos[f.id].codigo}</span>
                        <button type="button" onClick={() => setFaltantes(f)}
                          className="whitespace-nowrap rounded-lg border px-2 py-1 text-[0.74rem] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}>
                          Datos faltantes
                        </button>
                      </div>
                    ) : sinDato}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pendiente && (() => {
        const p = plantillas?.find((x) => x.id === pendiente.plantillaId);
        return p ? (
          <CrearProyectoModal
            titulo={`${pendiente.fila.id} · ${pendiente.fila.nombre}`} plantilla={p.nombre} clase={p.clase}
            onCerrar={() => setPendiente(null)}
            onConfirmar={(codigo) => { const { fila, plantillaId } = pendiente; setPendiente(null); void clasificar(fila, plantillaId, codigo); }}
          />
        ) : null;
      })()}
      {revisando && (
        <RevisionIniciativaModal
          decision={revisando.decision} titulo={`${revisando.fila.id} · ${revisando.fila.nombre}`}
          onCerrar={() => setRevisando(null)} onConfirmar={(motivo) => revisar(revisando.fila, revisando.decision, motivo)}
        />
      )}
      {faltantes && (
        <DatosFaltantesModal url={`/api/iniciativas/proyecto?iniId=${encodeURIComponent(faltantes.id)}`} etiqueta={`${faltantes.id} · ${faltantes.nombre}`} puedeAbrirTablero={tieneAccionTableros(me?.permissions, "tableros_ver")} onCerrar={() => setFaltantes(null)} />
      )}
    </div>
  );
}
