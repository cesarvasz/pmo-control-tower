"use client";

// «Editar estructura» de una plantilla: sus grupos y columnas (con su tipo, rol y configuración, con el mismo editor de columnas de los
// tableros). Se trabaja sobre un borrador y se guarda de una vez (versión +1). Los tableros ya creados con la plantilla no cambian.
// Los elementos de la plantilla se conservan; quitar un grupo quita los suyos y quitar una columna quita sus valores.

import { useState } from "react";
import { ErrorBox, Loader } from "@/components/ui";
import type { DefinicionTablero } from "../dominio/definicion";
import {
  agregarGrupo, columnasDeNivel, definicionAColumnas, editarGrupo, elementosDeGrupo, errorEstructura, guardarColumnaDef, moverColumnaDef,
  moverGrupo, quitarColumnaDef, quitarGrupo, type CambiosColumnaDef,
} from "../dominio/estructura-plantilla";
import { errorPasos, FASES_PASO, moverPaso, PASOS_ENTREGABLE_BASE, PASOS_INNOVACION_BASE, PASOS_OTRO_BASE, pasosDe, pasosInnovacionDe, pasosOtroDe, type FasePaso, type PasoEntregable } from "../dominio/pasos-entregable";
import { rolColumna } from "../dominio/roles";
import { esRolProyecto, ROLES_PROYECTO } from "../dominio/roles-proyecto";
import { type Columna, type Nivel } from "../dominio/tablero";
import { tipoColumna } from "../dominio/tipos-columna";
import { Boton, enviar, estiloControl, Nota, Tarjeta, useCarga } from "./comun";
import ColumnaEditor from "./columnas/ColumnaEditor";

const URL_API = "/api/tableros/plantillas";
const flecha = "rounded px-1.5 text-[0.85rem] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:hover:text-[var(--text-muted)]";

export default function EstructuraPlantilla({ plantillaId, nombre, onCerrar, onGuardada }: {
  plantillaId: string; nombre: string; onCerrar(): void; onGuardada(): void | Promise<void>;
}) {
  const { data, error } = useCarga<{ definicion: DefinicionTablero; categoria: string }>(`${URL_API}?id=${plantillaId}`);
  if (!data) return error ? <><ErrorBox msg={error} /><Boton onClick={onCerrar}>Volver</Boton></> : <Loader />;
  return <Editor plantillaId={plantillaId} nombre={nombre} inicial={data.definicion} categoria={data.categoria} onCerrar={onCerrar} onGuardada={onGuardada} />;
}

function Editor({ plantillaId, nombre, inicial, categoria, onCerrar, onGuardada }: {
  plantillaId: string; nombre: string; inicial: DefinicionTablero; categoria: string; onCerrar(): void; onGuardada(): void | Promise<void>;
}) {
  const [def, setDef] = useState(inicial);
  const [editorCol, setEditorCol] = useState<{ columna: Columna | null; nivel: Nivel } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  // La lista de tableros solo se pide cuando se abre el editor de una columna (para las de relación y espejo).
  const tableros = useCarga<{ tableros: { id: string; nombre: string }[] }>(editorCol ? "/api/tableros/tableros" : "").data?.tableros ?? [];

  const cambiado = JSON.stringify(def) !== JSON.stringify(inicial);
  const columnas = definicionAColumnas(def);

  /** Aplica un cambio al borrador; si la regla lo rechaza (último grupo, columna en uso…), se avisa y el borrador sigue igual. */
  function aplicar(cambio: () => DefinicionTablero) {
    try { setDef(cambio()); setAviso(null); } catch (e) { setAviso(e instanceof Error ? e.message : "No se pudo"); }
  }

  function cerrar() {
    if (cambiado && !confirm("Hay cambios sin guardar. ¿Salir sin guardarlos?")) return;
    onCerrar();
  }

  async function guardar() {
    const problema = errorEstructura(def) ?? errorPasos(pasos) ?? errorPasos(pasosInnovacion) ?? errorPasos(pasosOtro);
    if (problema) { setAviso(problema); return; }
    setGuardando(true); setAviso(null);
    try {
      await enviar(URL_API, "PATCH", { id: plantillaId, definicion: def });
      await onGuardada();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "Error");
      setGuardando(false);
    }
  }

  function quitarElGrupo(clave: string, titulo: string) {
    const { elementos, subelementos } = elementosDeGrupo(def, clave);
    const detalle = elementos ? ` Se quitan también sus ${elementos} elementos${subelementos ? ` y ${subelementos} subelementos` : ""}.` : "";
    if (confirm(`¿Quitar el grupo «${titulo}»?${detalle}`)) aplicar(() => quitarGrupo(def, clave));
  }

  const listaColumnas = (nivel: Nivel) => columnasDeNivel(def, nivel);
  /** Los pasos del entregable de desarrollo (los de la plantilla o la base); al editarlos se guarda la lista explícita. */
  const pasos = pasosDe(def);
  const cambiarPasos = (lista: PasoEntregable[]) => { setDef({ ...def, pasosEntregable: lista }); setAviso(null); };
  /** Los pasos del entregable de Innovación: los de la plantilla o la base (lista independiente de la de desarrollo). */
  const pasosInnovacion = pasosInnovacionDe(def);
  const cambiarPasosInnovacion = (lista: PasoEntregable[]) => { setDef({ ...def, pasosEntregableInnovacion: lista }); setAviso(null); };
  /** Los pasos del entregable «Otro» (no de desarrollo): los de la plantilla o la base. */
  const pasosOtro = pasosOtroDe(def);
  const cambiarPasosOtro = (lista: PasoEntregable[]) => { setDef({ ...def, pasosEntregableOtro: lista }); setAviso(null); };
  /** Las personas del Directorio (activas) para elegir un responsable fijo de un paso. */
  const personas = (useCarga<{ personas: { nombre: string; activo: boolean }[] }>("/api/tableros/personas").data?.personas ?? []).filter((p) => p.activo).map((p) => p.nombre);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Estructura de «{nombre}»</h2>
        <div className="flex items-center gap-2">
          {cambiado && <span className="text-[0.75rem] text-[var(--warn)]">Cambios sin guardar</span>}
          <Boton onClick={cerrar}>Volver</Boton>
          <Boton primario disabled={!cambiado || guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar estructura"}</Boton>
        </div>
      </div>
      <p className="max-w-3xl text-[0.8rem] text-[var(--text-muted)]">
        Lo que cambies aquí vale para los tableros que se creen DESDE AHORA con esta plantilla; los que ya existen no cambian. Los elementos de la plantilla se conservan:
        quitar un grupo quita los suyos y quitar una columna quita sus valores.
      </p>
      {aviso && <Nota tono="mal">{aviso}</Nota>}

      <Tarjeta titulo={`Grupos (${def.grupos.length})`} accion={<Boton onClick={() => aplicar(() => agregarGrupo(def))}>+ Grupo</Boton>}>
        <div className="flex flex-col gap-1.5">
          {def.grupos.map((g, i) => {
            const { elementos } = elementosDeGrupo(def, g.clave);
            return (
              <div key={g.clave} className="flex flex-wrap items-center gap-1.5">
                <button type="button" className={flecha} disabled={i === 0} onClick={() => aplicar(() => moverGrupo(def, g.clave, -1))} aria-label="Subir">↑</button>
                <button type="button" className={flecha} disabled={i === def.grupos.length - 1} onClick={() => aplicar(() => moverGrupo(def, g.clave, 1))} aria-label="Bajar">↓</button>
                <input type="color" value={g.color ?? "#808080"} onChange={(e) => aplicar(() => editarGrupo(def, g.clave, { color: e.target.value }))}
                  aria-label="Color del grupo" className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent" />
                <input value={g.titulo} maxLength={80} aria-label="Título del grupo" onChange={(e) => aplicar(() => editarGrupo(def, g.clave, { titulo: e.target.value }))}
                  {...estiloControl} className={`${estiloControl.className} min-w-[12rem] flex-1 py-1.5`} />
                <span className="w-24 text-[0.72rem] text-[var(--text-muted)]">{elementos ? `${elementos} elementos` : "sin elementos"}</span>
                <button type="button" className={flecha} onClick={() => quitarElGrupo(g.clave, g.titulo)} aria-label="Quitar grupo">✕</button>
              </div>
            );
          })}
        </div>
      </Tarjeta>

      {(["item", "sub"] as const).map((nivel) => {
        const lista = listaColumnas(nivel);
        return (
          <Tarjeta key={nivel} titulo={`${nivel === "item" ? "Columnas del elemento" : "Columnas de los subelementos"} (${lista.length})`}
            accion={<Boton onClick={() => setEditorCol({ columna: null, nivel })}>+ Columna</Boton>}>
            {lista.length === 0 ? <p className="text-[0.8rem] text-[var(--text-muted)]">Sin columnas.</p> : (
              <div className="flex flex-col gap-1">
                {lista.map((c, i) => {
                  const tipo = tipoColumna(c.tipo);
                  return (
                    <div key={c.clave} className="flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1" style={{ borderColor: "var(--border-subtle)" }}>
                      <button type="button" className={flecha} disabled={i === 0} onClick={() => aplicar(() => moverColumnaDef(def, c.clave, -1))} aria-label="Subir">↑</button>
                      <button type="button" className={flecha} disabled={i === lista.length - 1} onClick={() => aplicar(() => moverColumnaDef(def, c.clave, 1))} aria-label="Bajar">↓</button>
                      <span className="min-w-[10rem] flex-1 text-[0.82rem] font-medium text-[var(--text-primary)]">{tipo?.icono} {c.titulo}</span>
                      <span className="text-[0.72rem] text-[var(--text-muted)]">{tipo?.etiqueta ?? c.tipo}</span>
                      {c.rol && <span className="text-[0.72rem] text-[var(--accent)]">● {rolColumna(c.rol)?.etiqueta ?? c.rol}</span>}
                      {c.oculta && <span className="text-[0.72rem] text-[var(--text-disabled)]">oculta</span>}
                      <Boton onClick={() => setEditorCol({ columna: columnas.find((x) => x.id === c.clave) ?? null, nivel })}>Editar</Boton>
                    </div>
                  );
                })}
              </div>
            )}
          </Tarjeta>
        );
      })}

      <TarjetaPasos
        personas={personas} titulo="Pasos del entregable de desarrollo" pasos={pasos} base={PASOS_ENTREGABLE_BASE} onCambiar={cambiarPasos} sinPasos="el entregable de desarrollo se crea sin subelementos."
        explicacion={<>Al elegir el Tipo «Entregable» en un item de un tablero de esta plantilla y responder <strong>de desarrollo</strong>, el entregable recibe estos pasos como subelementos, en este orden.
          Vale para los entregables que se creen desde ahora, también en tableros ya existentes; los entregables ya creados no cambian (cada uno ordena y agrega sus pasos por su cuenta).</>}
      />
      <TarjetaPasos
        personas={personas} titulo="Pasos del entregable de innovación" pasos={pasosInnovacion} base={PASOS_INNOVACION_BASE} onCambiar={cambiarPasosInnovacion}
        sinPasos="el entregable de innovación se crea sin subelementos."
        explicacion={<>Si al elegir «Entregable» se responde <strong>Innovación</strong>, recibe estos pasos. Por defecto son los 3 del prototipo
          (Presentación Prototipo, Fixes al Prototipo, Visto bueno del prototipo) y luego los de desarrollo, pero es una lista aparte: cambiar la de desarrollo no la toca.
          Como desarrollo, también agrega su subelemento en los items de beneficio del Cierre.</>}
      />
      <TarjetaPasos
        personas={personas} titulo="Pasos del entregable «Otro» (no es de desarrollo)" pasos={pasosOtro} base={PASOS_OTRO_BASE} onCambiar={cambiarPasosOtro} sinPasos="el entregable «Otro» se crea sin subelementos."
        explicacion={<>Si al elegir «Entregable» se responde <strong>Otro</strong>, el entregable recibe estos pasos. Por defecto, solo «Lecciones aprendidas con el equipo».</>}
      />

      {editorCol && (
        <ColumnaEditor
          columna={editorCol.columna} nivel={editorCol.nivel} columnas={columnas} tableros={tableros} ligados={{}} categoria={categoria}
          onGuardar={async (c: CambiosColumnaDef) => { setDef((d) => guardarColumnaDef(d, editorCol.columna?.id ?? null, c)); setAviso(null); }}
          onArchivar={editorCol.columna ? async () => { const clave = editorCol.columna!.id; aplicar(() => quitarColumnaDef(def, clave)); } : undefined}
          onCerrar={() => setEditorCol(null)}
        />
      )}
    </div>
  );
}

/** El paso con otra fase (o sin ella), conservando lo demás (responsable). */
function sinFase(p: PasoEntregable, fase: FasePaso | ""): PasoEntregable {
  const { fase: _f, ...resto } = p; // eslint-disable-line @typescript-eslint/no-unused-vars
  return fase ? { ...resto, fase } : resto;
}

/** Una lista editable de pasos (nombres de subelementos que recibe un entregable): ordenar, renombrar, agregar, quitar y volver a la lista de origen. */
function TarjetaPasos({ titulo, pasos, base, onCambiar, sinPasos, explicacion, personas }: {
  personas: string[]; titulo: string; pasos: PasoEntregable[]; base: readonly PasoEntregable[]; onCambiar(lista: PasoEntregable[]): void; sinPasos: string; explicacion: React.ReactNode;
}) {
  return (
    <Tarjeta titulo={`${titulo} (${pasos.length})`}
      accion={<div className="flex gap-1.5">
        <Boton onClick={() => onCambiar([...pasos, { nombre: "" }])} disabled={pasos.length >= 30}>+ Paso</Boton>
        <Boton onClick={() => onCambiar(base.map((p) => ({ ...p })))}>Restaurar los de origen</Boton>
      </div>}>
      <p className="mb-2 text-[0.78rem] text-[var(--text-muted)]">{explicacion}</p>
      {pasos.length === 0 ? <p className="text-[0.8rem] text-[var(--text-muted)]">Sin pasos: {sinPasos}</p> : (
        <div className="flex flex-col gap-1">
          {pasos.map((p, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <button type="button" className={flecha} disabled={i === 0} onClick={() => onCambiar(moverPaso(pasos, i, -1))} aria-label="Subir">↑</button>
              <button type="button" className={flecha} disabled={i === pasos.length - 1} onClick={() => onCambiar(moverPaso(pasos, i, 1))} aria-label="Bajar">↓</button>
              <span className="w-5 text-right text-[0.72rem] text-[var(--text-muted)]">{i + 1}</span>
              <input value={p.nombre} maxLength={255} aria-label={`Paso ${i + 1}`} placeholder="Nombre del paso"
                onChange={(e) => onCambiar(pasos.map((x, k) => (k === i ? { ...x, nombre: e.target.value } : x)))}
                {...estiloControl} className={`${estiloControl.className} min-w-[16rem] flex-1 py-1.5`} />
              <select
                value={p.rol ? `rol:${p.rol}` : p.persona ? `persona:${p.persona}` : ""} aria-label={`Responsable del paso ${i + 1}`}
                title="Quién es el responsable del subelemento al crearlo: un rol del proyecto (PM, CKU) o una persona fija"
                onChange={(e) => onCambiar(pasos.map((x, k) => {
                  if (k !== i) return x;
                  const { rol: _r, persona: _p, ...resto } = x; // eslint-disable-line @typescript-eslint/no-unused-vars
                  const v = e.target.value;
                  const rol = v.startsWith("rol:") ? v.slice(4) : "";
                  return esRolProyecto(rol) ? { ...resto, rol } : v.startsWith("persona:") ? { ...resto, persona: v.slice(8) } : resto;
                }))}
                {...estiloControl} className={`${estiloControl.className} w-44 py-1.5`}>
                <option value="">Sin responsable</option>
                {ROLES_PROYECTO.map((r) => <option key={r.clave} value={`rol:${r.clave}`}>Rol: {r.etiqueta}</option>)}
                {[...new Set([...personas, ...(p.persona ? [p.persona] : [])])].map((n) => <option key={n} value={`persona:${n}`}>{n}</option>)}
              </select>
              <select value={p.fase ?? ""} aria-label={`Fase del paso ${i + 1}`} title="Fase con la que nace el subelemento (columna «Fase»)"
                onChange={(e) => onCambiar(pasos.map((x, k) => (k === i ? sinFase(x, e.target.value as FasePaso | "") : x)))}
                {...estiloControl} className={`${estiloControl.className} w-24 py-1.5`}>
                <option value="">Sin fase</option>
                {FASES_PASO.map((f) => <option key={f} value={f}>Fase {f}</option>)}
              </select>
              <button type="button" className={flecha} onClick={() => onCambiar(pasos.filter((_, k) => k !== i))} aria-label="Quitar paso">✕</button>
            </div>
          ))}
        </div>
      )}
    </Tarjeta>
  );
}
