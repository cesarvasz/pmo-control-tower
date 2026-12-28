"use client";

// Pestaña Plantillas: las plantillas guardadas (desde "Guardar como plantilla" en un tablero), con
// su estructura, para crear tableros iguales o archivarlas.

import { useState } from "react";
import { useMe } from "@/context/PermissionsContext";
import { EmptyRow, ErrorBox, Loader } from "@/components/ui";
import { tieneAccionTableros } from "../dominio/acciones";
import { CLASES_ASIGNABLES } from "@/lib/claseProyecto";
import { categoriaTablero } from "../dominio/categorias";
import { rolColumna } from "../dominio/roles";
import { tipoColumna } from "../dominio/tipos-columna";
import type { PlantillaResumen } from "../datos/plantillas";
import { Boton, enviar, estiloControl, Nota, Tarjeta, useCarga } from "./comun";
import EstructuraPlantilla from "./EstructuraPlantilla";
import ActualizarTablerosModal from "./ActualizarTablerosModal";

const URL_API = "/api/tableros/plantillas";

export default function PlantillasTab() {
  const { me } = useMe();
  const puedeCrear = tieneAccionTableros(me?.permissions, "tableros_crear");
  const puedeAdministrar = tieneAccionTableros(me?.permissions, "plantillas_administrar");
  const { data, error, recargar } = useCarga<{ plantillas: PlantillaResumen[] }>(URL_API);
  const [creandoDe, setCreandoDe] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nota, setNota] = useState<{ tono: "ok" | "mal"; texto: string } | null>(null);
  // Edición de una plantilla (nombre, descripción y Clase). La Clase es la que toma una iniciativa aprobada al elegirla en Aprobadas.
  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState({ nombre: "", descripcion: "", clase: "", cpmBloqueado: false });
  const [guardando, setGuardando] = useState(false);
  // La plantilla cuya estructura (grupos y columnas) se está editando: ocupa toda la pestaña.
  const [estructura, setEstructura] = useState<PlantillaResumen | null>(null);
  // La plantilla cuyos tableros se están actualizando a su versión más reciente (popup).
  const [actualizando, setActualizando] = useState<PlantillaResumen | null>(null);

  if (!data) return error ? <ErrorBox msg={error} /> : <Loader />;

  if (estructura) {
    return (
      <EstructuraPlantilla
        plantillaId={estructura.id} nombre={estructura.nombre} onCerrar={() => setEstructura(null)}
        onGuardada={async () => {
          await recargar();
          setNota({ tono: "ok", texto: `Estructura de «${estructura.nombre}» guardada (versión nueva). Los tableros que se creen con ella ya la usan.` });
          setEstructura(null);
        }}
      />
    );
  }

  function editar(p: PlantillaResumen) {
    setEditando(editando === p.id ? null : p.id); setCreandoDe(null); setNota(null);
    setBorrador({ nombre: p.nombre, descripcion: p.descripcion ?? "", clase: p.clase ?? "", cpmBloqueado: p.cpmBloqueado });
  }

  async function guardar(p: PlantillaResumen) {
    if (!borrador.nombre.trim()) { setNota({ tono: "mal", texto: "La plantilla necesita un nombre." }); return; }
    setGuardando(true);
    try {
      await enviar(URL_API, "PATCH", { id: p.id, nombre: borrador.nombre, descripcion: borrador.descripcion, clase: borrador.clase || null, cpmBloqueado: borrador.cpmBloqueado });
      await recargar();
      setEditando(null);
      setNota({ tono: "ok", texto: `Plantilla «${borrador.nombre.trim()}» guardada${borrador.clase ? ` con Clase ${borrador.clase}` : " sin Clase"}.` });
    } catch (e) {
      setNota({ tono: "mal", texto: e instanceof Error ? e.message : "Error" });
    } finally {
      setGuardando(false);
    }
  }

  async function crear(p: PlantillaResumen) {
    if (!nombre.trim()) { setNota({ tono: "mal", texto: "El tablero necesita un nombre." }); return; }
    try {
      await enviar("/api/tableros/tableros", "POST", { nombre, codigo, plantillaId: p.id });
      setNota({ tono: "ok", texto: `Tablero «${nombre}» creado desde «${p.nombre}». Lo encuentras en la pestaña Tableros.` });
      setCreandoDe(null); setNombre(""); setCodigo("");
    } catch (e) {
      setNota({ tono: "mal", texto: e instanceof Error ? e.message : "Error" });
    }
  }

  async function archivar(p: PlantillaResumen) {
    if (!confirm(`¿Archivar la plantilla «${p.nombre}»? Los tableros creados con ella no cambian.`)) return;
    try { await enviar(`${URL_API}?id=${p.id}`, "DELETE"); await recargar(); } catch (e) { setNota({ tono: "mal", texto: e instanceof Error ? e.message : "Error" }); }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-[0.82rem] text-[var(--text-muted)]">
        Una plantilla es la estructura de un tablero (grupos, columnas con sus roles y, si se quiere, sus elementos) para crear
        tableros iguales. Se guarda desde un tablero con <strong>Guardar como plantilla</strong>; con <strong>Editar</strong> cambias su nombre,
        descripción y Clase, con <strong>Estructura</strong> sus grupos y columnas, y con <strong>Actualizar tableros</strong> llevas lo nuevo a los
        tableros que ya se crearon con ella.
      </p>
      {nota && <Nota tono={nota.tono}>{nota.texto}</Nota>}
      {data.plantillas.length === 0 ? <EmptyRow msg="Todavía no hay plantillas. Abre un tablero y usa «Guardar como plantilla»." /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.plantillas.map((p) => (
            <Tarjeta
              key={p.id}
              titulo={<>
                {p.nombre} <span className="text-[0.72rem] font-normal text-[var(--text-muted)]">v{p.version} · {categoriaTablero(p.categoria)?.etiqueta ?? p.categoria}</span>
                {p.clase
                  ? <span className="ml-2 rounded-full border px-2 py-0.5 text-[0.72rem] font-semibold text-[var(--accent)]" style={{ borderColor: "var(--accent)" }}
                      title="Una iniciativa aprobada que elija esta plantilla toma esta Clase">Clase {p.clase}</span>
                  : <span className="ml-2 text-[0.72rem] font-normal text-[var(--text-disabled)]" title="Sin Clase: no aparece al clasificar iniciativas aprobadas">sin Clase</span>}
                {p.cpmBloqueado && (
                  <span className="ml-2 rounded-full border px-2 py-0.5 text-[0.72rem] font-semibold text-[var(--warn)]" style={{ borderColor: "var(--warn)" }}
                    title="En los tableros de esta plantilla, solo un Admin escribe a mano las fechas CPM">🔒 CPM bloqueado</span>
                )}
              </>}
              accion={
                <div className="flex flex-wrap justify-end gap-1.5">
                  {puedeCrear && <Boton primario onClick={() => { setCreandoDe(creandoDe === p.id ? null : p.id); setEditando(null); setNota(null); }}>Crear tablero</Boton>}
                  {puedeAdministrar && <Boton onClick={() => editar(p)}>Editar</Boton>}
                  {puedeAdministrar && <Boton onClick={() => { setNota(null); setEstructura(p); }}>Estructura</Boton>}
                  {puedeAdministrar && <Boton title="Trae lo nuevo de esta plantilla a los tableros creados con ella (revisa primero; no borra nada)" onClick={() => { setNota(null); setActualizando(p); }}>Actualizar tableros</Boton>}
                  {puedeAdministrar && <Boton onClick={() => archivar(p)}>Archivar</Boton>}
                </div>
              }
            >
              {p.descripcion && <p className="mb-2 text-[0.8rem] text-[var(--text-secondary)]">{p.descripcion}</p>}
              <p className="mb-2 text-[0.75rem] text-[var(--text-muted)]">
                {p.resumen.grupos} grupos · {p.resumen.columnas} columnas{p.resumen.columnasSub ? ` + ${p.resumen.columnasSub} de subelementos` : ""}
                {p.resumen.elementos ? ` · ${p.resumen.elementos} elementos y ${p.resumen.subelementos} subelementos` : ""}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {p.columnas.map((c, i) => (
                  <span key={i} className="rounded-full border px-2 py-0.5 text-[0.72rem] text-[var(--text-secondary)]" style={{ borderColor: "var(--border)" }}
                    title={c.rol ? `Rol: ${rolColumna(c.rol)?.etiqueta ?? c.rol}` : "Sin rol"}>
                    {tipoColumna(c.tipo)?.icono} {c.titulo}{c.rol && <span className="ml-1 text-[var(--accent)]">●</span>}
                  </span>
                ))}
              </div>
              {editando === p.id && (
                <div className="mt-3 flex flex-col gap-2 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
                  <label className="flex flex-col gap-1 text-[0.72rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Nombre
                    <input autoFocus value={borrador.nombre} maxLength={255} onChange={(e) => setBorrador({ ...borrador, nombre: e.target.value })}
                      {...estiloControl} className={`${estiloControl.className} py-1.5 normal-case`} />
                  </label>
                  <label className="flex flex-col gap-1 text-[0.72rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Descripción
                    <textarea rows={2} value={borrador.descripcion} maxLength={1000} onChange={(e) => setBorrador({ ...borrador, descripcion: e.target.value })}
                      {...estiloControl} className={`${estiloControl.className} py-1.5 normal-case`} />
                  </label>
                  <label className="flex flex-col gap-1 text-[0.72rem] font-medium uppercase tracking-wide text-[var(--text-muted)]">Clase
                    <select value={borrador.clase} onChange={(e) => setBorrador({ ...borrador, clase: e.target.value })}
                      {...estiloControl} className={`${estiloControl.className} w-56 py-1.5 normal-case`}>
                      <option value="">Sin Clase</option>
                      {CLASES_ASIGNABLES.map((c) => <option key={c} value={c}>Clase {c}</option>)}
                    </select>
                  </label>
                  <p className="text-[0.72rem] text-[var(--text-muted)]">
                    Al aprobar una iniciativa, el Admin elige una plantilla en Calidad y Cumplimiento → Aprobadas y la iniciativa toma esta Clase.
                    Solo aparecen allí las plantillas con Clase.
                  </p>
                  <label className="flex cursor-pointer items-start gap-2 text-[0.8rem] text-[var(--text-secondary)]">
                    <input type="checkbox" className="mt-0.5" checked={!borrador.cpmBloqueado} onChange={(e) => setBorrador({ ...borrador, cpmBloqueado: !e.target.checked })} />
                    <span>
                      <strong>Fechas CPM editables</strong>
                      <span className="block text-[0.72rem] text-[var(--text-muted)]">
                        Apagada: en los tableros de esta plantilla solo un Admin escribe a mano las fechas CPM; los demás las ven. Aplica también a los
                        tableros que ya existen.
                      </span>
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <Boton primario disabled={guardando} onClick={() => guardar(p)}>{guardando ? "Guardando…" : "Guardar"}</Boton>
                    <Boton onClick={() => setEditando(null)}>Cancelar</Boton>
                  </div>
                </div>
              )}
              {creandoDe === p.id && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
                  <input autoFocus placeholder="Nombre del tablero" value={nombre} maxLength={255} onChange={(e) => setNombre(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void crear(p); }} {...estiloControl} className={`${estiloControl.className} w-60 py-1.5`} />
                  <input placeholder="Código" value={codigo} maxLength={30} onChange={(e) => setCodigo(e.target.value)} {...estiloControl} className={`${estiloControl.className} w-24 py-1.5`} />
                  <Boton primario onClick={() => crear(p)}>Crear</Boton>
                </div>
              )}
            </Tarjeta>
          ))}
        </div>
      )}
      <p className="text-[0.72rem] text-[var(--text-muted)]"><span className="text-[var(--accent)]">●</span> = columna con rol para las métricas.</p>
      {actualizando && <ActualizarTablerosModal plantilla={actualizando} onCerrar={() => setActualizando(null)} />}
    </div>
  );
}
