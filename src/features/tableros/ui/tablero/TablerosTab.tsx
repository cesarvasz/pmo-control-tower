"use client";

// Pestaña Tableros: la lista de tableros que el usuario puede ver, crear uno nuevo y abrirlo. Un Admin archiva DE LA LISTA los que ya no se
// trabajan (2026-12-21): salen de aquí pero siguen en el dashboard y las métricas; el botón «Archivados» los muestra para desarchivarlos.
// Cada proyecto tiene su botón «🤝 Backup» (2026-12-23): su PM (o un Admin) elige un PM de backup, y al backup la tarjeta le sale en azul.

import { useMemo, useState } from "react";
import { useMe } from "@/context/PermissionsContext";
import { useData } from "@/context/DataContext";
import { EmptyRow, ErrorBox, Loader } from "@/components/ui";
import Modal from "@/components/Modal";
import { ACCION_PUENTE, tieneAccionTableros } from "../../dominio/acciones";
import { categoriaTablero, CATEGORIA_DEFECTO } from "../../dominio/categorias";
import { rolColumna } from "../../dominio/roles";
import {
  buscarTableros, estaArchivado, filtrarPorArchivo, filtrarPorPm, ordenarTableros, pmsDeLaLista, rolesDeTablero, type RolesDeBoard,
} from "../../dominio/lista-tableros";
import type { TableroResumen } from "../../datos/tableros";
import { Boton, enviar, estiloControl, Nota, useCarga } from "../comun";
import TableroVista from "./TableroVista";
import { idBoardDeTablero } from "@/lib/reporteProyecto";
import type { PlantillaResumen } from "../../datos/plantillas";
import { BotonBackup, COLOR_BACKUP, MarcaBackup, quienAsigna, soyBackup, useBackups } from "../BackupPm";
import { puedeAsignarBackupTablero } from "../../dominio/backups-pm";

const URL_API = "/api/tableros/tableros";
const CATEGORIAS_CON_PAGINA = ["iniciativas", "estrategia"];
const fmtFecha = (iso: string) => new Date(iso).toLocaleDateString("es-GT", { day: "2-digit", month: "short", year: "numeric" });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un parámetro de la URL. En el servidor no hay URL: null (la pestaña se pinta después de cargar la sesión, en el cliente). */
function paramDeEnlace(nombre: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(nombre) || null;
}

/** El tablero que pide la URL (?abrir=<id>), si hay uno válido. */
function idDeEnlace(): string | null {
  const id = paramDeEnlace("abrir");
  return id && UUID_RE.test(id) ? id : null;
}

export default function TablerosTab() {
  const { me } = useMe();
  const puedeCrear = tieneAccionTableros(me?.permissions, "tableros_crear");
  const esAdmin = !!me?.permissions.actions?.[ACCION_PUENTE];
  const { data, error, recargar } = useCarga<{ tableros: TableroResumen[] }>(URL_API);
  // Un enlace /tableros?abrir=<id> (p. ej. desde «Datos faltantes» de Aprobadas) abre ese tablero directo.
  const [abierto, setAbierto] = useState<string | null>(() => idDeEnlace());
  // /tableros?proyecto=<board del dashboard> (la campanita) abre el tablero de ese proyecto: el id de Monday si vino de allá, o el del
  // tablero (ver idBoardDeTablero). Se resuelve cuando llega la lista.
  const [proyectoPedido, setProyectoPedido] = useState<string | null>(() => paramDeEnlace("proyecto"));
  // /tableros?pml=1 (Control Tower y la campanita; antes iban a /portafolio → «PML») abre el tablero del PML.
  const [pmlPedido, setPmlPedido] = useState(() => paramDeEnlace("pml") === "1");
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState("");
  const [fallo, setFallo] = useState<string | null>(null);
  const [plantillaId, setPlantillaId] = useState("");
  const [busca, setBusca] = useState("");
  // Filtros: de qué depende (clic en la leyenda roja / verde) y PM del proyecto. PM, CKU y Sponsor salen del dashboard (lo mismo que
  // muestra Control Tower): así no hay una segunda regla de quién es quién.
  // /tableros?pm=<nombre> (la tarjeta del PM en Control Tower) entra con ese PM elegido.
  const [pm, setPm] = useState(() => paramDeEnlace("pm") ?? "");
  const [verArchivados, setVerArchivados] = useState(false);
  const [archivando, setArchivando] = useState<string | null>(null);
  const [falloArchivo, setFalloArchivo] = useState<string | null>(null);
  const { dataTodo } = useData();
  const backups = useBackups();
  const asigna = quienAsigna(backups.data);
  const pmPorBoard = useMemo(() => new Map<string, RolesDeBoard>((dataTodo?.projBoards ?? []).map((b) => [b.id, b])), [dataTodo]);
  // El pop-up de «Nuevo tablero» (la lista de plantillas se pide al abrirlo).
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const plantillas = useCarga<{ plantillas: PlantillaResumen[] }>(puedeCrear && nuevoAbierto ? "/api/tableros/plantillas" : "").data?.plantillas ?? [];

  const pedido = abierto || !data ? null
    : proyectoPedido ? data.tableros.find((t) => idBoardDeTablero(t) === proyectoPedido)?.id ?? null
    : pmlPedido ? data.tableros.find((t) => t.categoria === "pml")?.id ?? null
    : null;
  const vista = abierto ?? pedido;
  if (vista) return <TableroVista id={vista} onVolver={() => { setAbierto(null); setProyectoPedido(null); setPmlPedido(false); void recargar(); }} />;
  if (!data) return error ? <ErrorBox msg={error} /> : <Loader />;

  async function crear() {
    if (!nombre.trim()) { setFallo("El tablero necesita un nombre."); return; }
    setCreando(true); setFallo(null);
    try {
      const { id } = await enviar<{ id: string }>(URL_API, "POST", { nombre, codigo, plantillaId: plantillaId || undefined });
      cerrarNuevo();
      setAbierto(id);
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
    } finally {
      setCreando(false);
    }
  }

  /** Archiva o desarchiva un tablero DE LA LISTA (solo Admin); sigue en el dashboard y las métricas. */
  async function archivar(t: TableroResumen, oculto: boolean) {
    setArchivando(t.id); setFalloArchivo(null);
    try {
      await enviar(`${URL_API}/${t.id}`, "POST", { op: "tablero.ocultar", oculto });
      await recargar();
    } catch (e) {
      setFalloArchivo(e instanceof Error ? e.message : "Error");
    } finally {
      setArchivando(null);
    }
  }

  /** Cierra el pop-up y lo deja limpio para la próxima vez. */
  function cerrarNuevo() {
    setNuevoAbierto(false);
    setNombre(""); setCodigo(""); setPlantillaId(""); setFallo(null);
  }

  // Sin plantilla el tablero nace «Libre» (la categoría ya no se elige: la trae la plantilla).
  // Iniciativas y Estrategia tienen su propio lugar (pestaña Iniciativas, página /estrategia): aquí no se listan.
  // La API sigue devolviéndolos porque otras pantallas los usan (p. ej. columnas «Vínculo a tablero»).
  // En orden numérico (PM-001 … PM-2707) y filtrados por el buscador (nombre o código).
  // Los archivados de la lista no salen, salvo con «Archivados» (que muestra solo esos).
  const vigentes = ordenarTableros(data.tableros.filter((t) => !CATEGORIAS_CON_PAGINA.includes(t.categoria)));
  const nArchivados = filtrarPorArchivo(vigentes, true).length;
  const todos = filtrarPorArchivo(vigentes, verArchivados);
  const opcionesPm = pmsDeLaLista(todos, pmPorBoard);
  const pmElegido = opcionesPm.includes(pm) ? pm : "";
  const lista = filtrarPorPm(buscarTableros(todos, busca), pmElegido, pmPorBoard);
  const filtrando = !!busca.trim() || !!pmElegido;
  const pide = categoriaTablero(CATEGORIA_DEFECTO)?.columnasIniciales ?? [];
  const plantilla = plantillas.find((p) => p.id === plantillaId);

  return (
    <div className="flex flex-col gap-4">
      {puedeCrear && nuevoAbierto && (
        <Modal open onClose={() => { if (!creando) cerrarNuevo(); }} width={560} label="Nuevo tablero">
          <form className="flex flex-col gap-3 p-5" onSubmit={(e) => { e.preventDefault(); void crear(); }}>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Nuevo tablero</h2>
            <label className="flex flex-col gap-1 text-[0.75rem] font-semibold text-[var(--text-secondary)]">Nombre
              <input autoFocus value={nombre} maxLength={255} onChange={(e) => setNombre(e.target.value)} {...estiloControl} className={`${estiloControl.className} py-1.5`} />
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-[0.75rem] font-semibold text-[var(--text-secondary)]">Código
                <input value={codigo} maxLength={30} placeholder="PM-020" onChange={(e) => setCodigo(e.target.value)} {...estiloControl} className={`${estiloControl.className} w-32 py-1.5`} />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-[0.75rem] font-semibold text-[var(--text-secondary)]">Crear desde
                <select value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)} {...estiloControl} className={`${estiloControl.className} py-1.5`}>
                  <option value="">Libre (en blanco)</option>
                  {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </label>
            </div>
            <p className="text-[0.75rem] text-[var(--text-muted)]">
              {plantilla
                ? <>Nace igual que la plantilla: {plantilla.resumen.grupos} grupos, {plantilla.resumen.columnas + plantilla.resumen.columnasSub} columnas{plantilla.resumen.elementos ? `, ${plantilla.resumen.elementos} elementos y ${plantilla.resumen.subelementos} subelementos` : ""}.</>
                : <>Nace con un grupo{pide.length ? <> y las columnas {pide.map((r) => rolColumna(r)?.etiqueta ?? r).join(", ")}</> : ""}.</>}
            </p>
            {fallo && <Nota tono="mal">{fallo}</Nota>}
            <div className="flex justify-end gap-2">
              <Boton type="button" onClick={cerrarNuevo} disabled={creando}>Cancelar</Boton>
              <Boton primario type="submit" disabled={creando}>{creando ? "Creando…" : "Crear tablero"}</Boton>
            </div>
          </form>
        </Modal>
      )}

      {(puedeCrear || vigentes.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {puedeCrear && <Boton primario onClick={() => setNuevoAbierto(true)}>+ Nuevo tablero</Boton>}
          {vigentes.length > 0 && <>
          <input
            type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nombre o código…"
            aria-label="Buscar tableros por nombre o código" {...estiloControl} className={`${estiloControl.className} w-72 py-1.5`}
          />
          {opcionesPm.length > 0 && (
            <select value={pmElegido} onChange={(e) => setPm(e.target.value)} aria-label="Filtrar por PM" {...estiloControl} className={`${estiloControl.className} py-1.5`}>
              <option value="">Todos los PM</option>
              {opcionesPm.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          )}
          <span className="text-[0.75rem] tabular-nums text-[var(--text-muted)]">
            {filtrando ? `${lista.length} de ${todos.length}` : `${todos.length}`} tablero{todos.length === 1 ? "" : "s"}{verArchivados ? " archivado" + (todos.length === 1 ? "" : "s") : ""}
          </span>
          {(nArchivados > 0 || verArchivados) && (
            <button
              type="button" aria-pressed={verArchivados} onClick={() => setVerArchivados(!verArchivados)}
              title={verArchivados ? "Volver a los que se trabajan hoy" : "Ver los tableros archivados de la lista (siguen contando en el dashboard)"}
              className="rounded-md border px-2 py-1 text-[0.72rem] transition-colors"
              style={{
                borderColor: verArchivados ? "var(--accent)" : "var(--border)", background: "var(--bg-surface)",
                color: verArchivados ? "var(--text-primary)" : "var(--text-muted)", fontWeight: verArchivados ? 600 : 400,
              }}
            >
              🗄 Archivados ({nArchivados})
            </button>
          )}
          </>}
        </div>
      )}

      {falloArchivo && <Nota tono="mal">{falloArchivo}</Nota>}
      {todos.length === 0 ? <EmptyRow msg={verArchivados ? "No hay tableros archivados." : "Todavía no hay tableros."} /> : lista.length === 0 ? <EmptyRow msg="Ningún tablero con esos filtros." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((t) => {
            const roles = rolesDeTablero(t, pmPorBoard);
            const personas = ([
              ["PM", roles.pms], [roles.ckus.length > 1 ? "CKUs" : "CKU", roles.ckus], ["Sponsor", roles.sponsors],
            ] as const).filter(([, n]) => n.length > 0);
            const archivado = estaArchivado(t);
            const esProyecto = t.categoria === "proyecto";
            const objetivo = { tipo: "tablero", id: t.id } as const;
            const deBackup = esProyecto && soyBackup(backups.data, objetivo);
            return (
              <div key={t.id} className="group relative">
              <button
                type="button" onClick={() => setAbierto(t.id)}
                className={`h-full w-full rounded-xl border p-4 text-left transition-transform hover:-translate-y-0.5 ${archivado ? "opacity-70" : ""} ${esAdmin ? "pr-24" : ""} ${esProyecto && backups.data ? "pb-10" : ""}`}
                style={{
                  background: deBackup ? `color-mix(in srgb, ${COLOR_BACKUP} 8%, var(--bg-surface))` : "var(--bg-surface)",
                  borderColor: deBackup ? COLOR_BACKUP : "var(--border)", ...(deBackup ? { boxShadow: `inset 4px 0 0 ${COLOR_BACKUP}` } : {}),
                }}
                title={deBackup ? "Eres el backup del PM: lo ves y lo editas como el PM" : undefined}
              >
                <div className="flex items-baseline gap-2">
                  {t.codigo && <span className="text-[0.75rem] font-semibold text-[var(--accent)]">{t.codigo}</span>}
                  <span className="truncate text-[0.95rem] font-semibold text-[var(--text-primary)]">{t.nombre}</span>
                </div>
                <div className="mt-1.5 text-[0.75rem] text-[var(--text-muted)]">
                  {categoriaTablero(t.categoria)?.etiqueta ?? t.categoria} · {t.elementos} elemento{t.elementos === 1 ? "" : "s"} · actualizado {fmtFecha(t.actualizadoAt)}
                </div>
                {personas.length > 0 && (
                  <div className="mt-1 truncate text-[0.7rem] text-[var(--text-muted)]" title={personas.map(([r, n]) => `${r}: ${n.join(", ")}`).join("\n")}>
                    {personas.map(([rol, n], i) => (
                      <span key={rol}>
                        {i > 0 && <span aria-hidden className="mx-1.5 opacity-50">·</span>}
                        <span className="opacity-70">{rol}</span> <span className="text-[var(--text-secondary)]">{n.join(", ")}</span>
                      </span>
                    ))}
                  </div>
                )}
                {roles.estrategia && (
                  <div className="mt-0.5 truncate text-[0.7rem] text-[var(--text-muted)]" title={`Estrategia: ${roles.estrategia}`}>
                    <span className="opacity-70">Estrategia</span> <span className="text-[var(--text-secondary)]">{roles.estrategia}</span>
                  </div>
                )}
                {archivado && <span className="sr-only">Archivado de la lista</span>}
              </button>
              {esProyecto && backups.data && (
                <div className="pointer-events-none absolute bottom-3 left-4 right-3 flex items-center justify-end gap-2 [&>*]:pointer-events-auto">
                  {deBackup && <span className="mr-auto"><MarcaBackup pm={roles.pms.join(", ")} /></span>}
                  <BotonBackup
                    objetivo={objetivo} datos={backups.data} nombre={`${t.codigo ? `${t.codigo} · ` : ""}${t.nombre}`} pmNombre={roles.pms.join(", ")}
                    puedeAsignar={puedeAsignarBackupTablero(asigna, t.id)} alGuardar={backups.recargar}
                    excluir={backups.data.pms.filter((p) => roles.pms.includes(p.nombre)).map((p) => p.id)}
                  />
                </div>
              )}
              {esAdmin && (
                <button
                  type="button" disabled={archivando === t.id}
                  onClick={() => { if (archivado || confirm(`¿Archivar «${t.nombre}» de la lista? Sigue contando en el dashboard y las métricas.`)) void archivar(t, !archivado); }}
                  title={archivado ? "Vuelve a la lista de los que se trabajan hoy" : "Lo saca de la lista; sigue en el dashboard y las métricas"}
                  className="absolute right-2 top-2 rounded-md border px-2 py-0.5 text-[0.68rem] text-[var(--text-muted)] opacity-70 transition-opacity hover:opacity-100 focus:opacity-100 disabled:opacity-40"
                  style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}
                >
                  {archivando === t.id ? "…" : archivado ? "Desarchivar" : "🗄 Archivar"}
                </button>
              )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
