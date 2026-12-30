"use client";

// Vista Tabla de un tablero: grupos con sus elementos y subelementos, columnas editables y celdas
// que se editan en su lugar. Todo cambio pasa por POST /api/tableros/tableros/[id] (operaciones).
// Qué se puede tocar lo decide el MISMO motor de permisos que usa el servidor.

import { Fragment, useMemo, useState } from "react";
import { ErrorBox, Loader } from "@/components/ui";
import { categoriaTablero, rolesFaltantes, textoRolRequerido } from "../../dominio/categorias";
import { rolColumna } from "../../dominio/roles";
import { cambioElPrincipal } from "../../dominio/responsables";
import { puede, reglaQueAplica, type ReglaPermiso, type UsuarioTableros } from "../../dominio/permisos";
import { columnasDe, porOrden, seMidePorItem, type Columna, type Elemento, type Grupo, type Nivel, type TableroCompleto } from "../../dominio/tablero";
import { Boton, enviar, estiloControl, Nota, useCarga } from "../comun";
import { Celda, type EntornoCelda, type PersonaCorta } from "../celdas";
import type { ArchivoCelda } from "../celdas/comun";
import { calcularTablero, valorDeCelda, type PersonaCalc, type TableroLigado } from "../../dominio/calculos";
import { esEditable, tipoColumna } from "../../dominio/tipos-columna";
import type { ConfigPersona } from "../../dominio/tipos-columna/persona";
import {
  asignacionesDeTablero, CATEGORIA_CON_CARGA, combinarCarga, conteoPorPersona, estaAbierto, periodoDe, personasDe, traslapesDe, type Asignacion,
} from "../../dominio/carga";
import AvisoCarga, { type AvisoDeCarga } from "./AvisoCarga";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import ColumnaEditor, { type CambiosColumna } from "../columnas/ColumnaEditor";
import ElementoPanel from "./ElementoPanel";
import FormularioAlta from "./FormularioAlta";
import NuevaIniciativa from "../iniciativas/NuevaIniciativa";
import ListaIniciativas from "../iniciativas/ListaIniciativas";
import { BotonBackup, MarcaBackup, quienAsigna, useBackups } from "../BackupPm";
import { puedeAsignarBackupTablero } from "../../dominio/backups-pm";
import ColumnasMenu from "./ColumnasMenu";
import MenuAdministrar, { type AccionMenu } from "./MenuAdministrar";
import { altaConFormulario, columnasDelFormulario, grupoInicialId, valoresDeAlta } from "../../dominio/formulario-alta";
import { columnasNuevaIni } from "../../dominio/nueva-iniciativa";
import { AGENDAR_REUNIONES_ACTIVO, puedeAgendarIniciativa } from "../../dominio/reunion-iniciativa";
import GuardarPlantillaModal from "./GuardarPlantillaModal";
import ActualizarPlantillaModal from "./ActualizarPlantillaModal";
import ReasignarRolesModal from "./ReasignarRolesModal";
import RolResponsable from "./RolResponsable";
import { columnaFechaAutomatica } from "../../dominio/fechas-automaticas";
import { hoyLocal } from "../../dominio/formulas";
import PasosEntregableModal from "./PasosEntregableModal";
import { columnaTipoSegunFase, eligioEntregable, type PasoEntregable } from "../../dominio/pasos-entregable";
import { statusDe as statusDelElemento } from "../../dominio/barra-timeline";
import { totalesDeCosto } from "../../dominio/totales-costo";
import type { CostoSoftware } from "../../dominio/costos-software";
import type { ConfigCostoCpm } from "../../dominio/tipos-columna/costo-cpm";
import type { RevisionProyecto } from "../../dominio/revision-proyecto";
import ResumenTablero from "./ResumenTablero";
import CostosSoftwareModal from "./CostosSoftwareModal";
import FechaInicioModal from "./FechaInicioModal";
import PrioridadModal from "./PrioridadModal";
import type { PrioridadDelProyecto } from "../../dominio/prioridades";
import { fecha as tipoFecha } from "../../dominio/tipos-columna/fecha";
import { puedeEditarCpm } from "../../dominio/cpm";
import AlertasModal, { type AvisosDeElemento } from "./AlertasModal";
import DetalleFilaModal, { type AtrasoDelElemento } from "./DetalleFilaModal";
import IniciativaModal from "./IniciativaModal";
import SolicitudFechaModal, { CeldaNuevaFecha, type SolicitudCliente } from "./NuevaFecha";
import { esRolAtraso, marcaDeCelda, nuevaFechaConAprobacion, SIN_NOMBRES_ROL, solicitudesDeCelda, type NombresPorRolAtraso } from "../../dominio/nueva-fecha";
import { fechaValida } from "../../dominio/tipos-columna/tipo";
import { botonMini, NuevoElemento, TextoEditable } from "./piezas";
import { VISTAS } from "../vistas";
import { useMe } from "@/context/PermissionsContext";
import { conActividad } from "@/lib/actividad";
import ReporteProyecto from "@/components/ReporteProyecto";
import MinutasVista from "../minutas/MinutasVista";
import RiesgosVista from "../riesgos/RiesgosVista";
import { tieneRiesgos } from "../../dominio/riesgos";
import ExportarExcelModal from "./ExportarExcelModal";
import { useArrastrarFilas } from "./arrastrar";
import { moverA, renumerar } from "../../dominio/reordenar";
import StatusCardVentana from "@/components/StatusCardVentana";
import { idBoardDeTablero } from "@/lib/reporteProyecto";
import { tieneAccionTableros } from "../../dominio/acciones";
import type { CampoDirectorio } from "../../dominio/directorio-campos";
import { errorCpm, marcoCpm, type Parientes } from "../../dominio/reglas-cpm";
import { pideHaberTrabajado } from "../../dominio/reglas-status";

interface Datos extends TableroCompleto {
  personas: (PersonaCorta & PersonaCalc)[];
  acceso: { usuario: UsuarioTableros; reglas: ReglaPermiso[] };
  ligados: Record<string, TableroLigado>;
  archivos: ArchivoCelda[];
  /** elementoId → cuántas actualizaciones tiene en la bitácora */
  comentarios: Record<string, number>;
  /** Campos propios del directorio (para mostrarlos con un Espejo). */
  camposDirectorio?: CampoDirectorio[];
  /** Columnas «Calculada por la app»: { elementoId: { columnaId: valor } }. */
  valoresApp?: Record<string, Record<string, unknown>>;
  /** Los pasos que lleva un «Entregable» de desarrollo (los de la plantilla del tablero). */
  pasosEntregable?: PasoEntregable[];
  pasosEntregableOtro?: PasoEntregable[];
  pasosEntregableInnovacion?: PasoEntregable[];
  /** Su plantilla bloquea las fechas CPM: solo un Admin las escribe a mano. */
  cpmBloqueado?: boolean;
  /** Costos de software del proyecto (se suman al Plan Cost de arriba); solo en tableros con costo por CPM. */
  costosSoftware?: CostoSoftware[];
  /** Solicitudes de New Limit Date (proyectos de la app: la fecha la aprueba el Sponsor). */
  solicitudesFecha?: SolicitudCliente[];
  /** Quién tiene cada rol (PM, CKU, Sponsor) en el proyecto: para el responsable del atraso de la New Limit Date. */
  nombresRolAtraso?: NombresPorRolAtraso | null;
}

const tdCelda = { padding: 0, borderLeft: "1px solid var(--border-subtle)" } as const;
/** Los títulos de las columnas de datos se parten en varias líneas si no caben (p. ej. «Costo por horas»), en vez de salirse de la columna. */
const thDatos = { padding: "10px 8px", whiteSpace: "normal", lineHeight: 1.2, overflowWrap: "anywhere" } as const;
/** Ancho de la columna del «ojito» (ver toda la fila), al final de cada fila. */
const ANCHO_OJO = 36;
/** Ancho de la primera columna de los items: solo «▸» (ver subelementos), o con el asa «⠿» para arrastrar y reordenar. */
const ANCHO_TOGGLE = 36;
const ANCHO_CON_ASA = 60;
/** El asa «⠿» de arrastrar (items y subelementos): tenue, se marca al pasar el puntero. */
const estiloAsa = "rounded px-1 text-[1rem] leading-none text-[var(--text-muted)] hover:bg-[var(--bg-base)] hover:text-[var(--accent)] focus-visible:text-[var(--accent)]";

/**
 * Ancho (px) de cada columna de datos, para que la tabla quepa SIN scroll horizontal en una pantalla normal (pedido 2026-12-11).
 * Es el ancho justo para leer su contenido (una fecha, un nombre, una etiqueta); si sobra espacio, se reparte entre todas en la misma proporción,
 * y solo con una pantalla muy angosta la tabla se desplaza. Una columna con `ancho` guardado manda sobre esto.
 */

const ANCHO_POR_ROL: Record<string, number> = { responsable: 160, horas_dia: 72, dias_plan: 96 };
// timeline: 168 (118 hasta el 2026-12-22) para que la píldora del CPM se lea completa aun en el caso más largo, un rango que cruza
// de año con su ✓ («dic 29 '26 - ene 4 '27»).
const ANCHO_POR_TIPO: Record<string, number> = {
  status: 96, dropdown: 92, timeline: 168, fecha: 92, formula: 92, persona: 130, numero: 90, checkbox: 70, costo_horas: 96, costo_cpm: 96, horas_plan: 90,
};
const ANCHO_PREDETERMINADO = 100;
const anchoDe = (c: Columna): number => c.ancho ?? (c.rol ? ANCHO_POR_ROL[c.rol] : undefined) ?? ANCHO_POR_TIPO[c.tipo] ?? ANCHO_PREDETERMINADO;

/** Parte del ancho de la tabla que ocupa el nombre; el resto se reparte entre las columnas de datos. */
const PARTE_NOMBRE = 0.23;
/**
 * Tabla de ancho fijo: el nombre ocupa el 23 % del ancho (17 % hasta el 2026-12-14: los nombres largos no se leían) y las columnas de datos se reparten el resto según su ancho (anchoDe).
 * `antes` y `despues`: anchos en px de las columnas de control (casilla, flechas, ojito, «＋») que van antes y después del nombre.
 */
function tablaPareja(cols: Columna[], antes: number[], despues: number[]) {
  const fijos = [...antes, ...despues].reduce((a, b) => a + b, 0);
  return {
    // Sin esto, con muchas columnas quedarían más angostas que una fecha: la tabla se ensancha y se desplaza.
    estilo: { tableLayout: "fixed", minWidth: Math.ceil((cols.reduce((s, c) => s + anchoDe(c), 0) + fijos) / (1 - PARTE_NOMBRE)) } as const,
    colgroup: (
      <colgroup>
        {antes.map((w, i) => <col key={`a${i}`} style={{ width: w }} />)}
        <col style={{ width: `${PARTE_NOMBRE * 100}%` }} />
        {cols.map((c) => <col key={c.id} style={{ width: anchoDe(c) }} />)}
        {despues.map((w, i) => <col key={`d${i}`} style={{ width: w }} />)}
      </colgroup>
    ),
  };
}
/** La tabla y el detalle no muestran columnas «Alertas» (tableros de antes del 2026-12-10): las alertas van en el botón general de arriba. */
const sinAlertas = (cols: Columna[]) => cols.filter((c) => c.tipo !== "alertas");
const NOMBRE = { id: "nombre", rol: "nombre" };

/** Ícono del «ojito» (ver toda la información de la fila). */
function Ojo() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Ícono de la burbujita (bitácora e historial del elemento) con cuántos mensajes tiene su bitácora en un globito encima,
 *  como en Monday (actualizaciones + respuestas, también las que llegaron por correo). Sin mensajes: solo la burbuja gris. */
function Burbuja({ mensajes }: { mensajes: number }) {
  return (
    <span className="relative inline-flex items-center" style={mensajes ? { color: "var(--accent)" } : undefined}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.8-.8L3 20.5l1.4-4.6A8.1 8.1 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z" />
      </svg>
      {mensajes > 0 && (
        <span
          className="absolute -right-2 -top-1.5 flex h-[14px] min-w-[14px] items-center justify-center rounded-full px-[3px] text-[0.6rem] font-bold leading-none text-white"
          style={{ background: "var(--accent)", boxShadow: "0 0 0 1.5px var(--bg-surface)" }}
        >
          {mensajes > 99 ? "99+" : mensajes}
        </span>
      )}
    </span>
  );
}

const tableroLigadosDe = (d: Datos) => Object.keys(d.ligados);

/** `pagina`: un tablero como página propia del menú, sin la barra de Tableros (volver, nombre, categoría…):
 *  Iniciativas (Gestión de Iniciativas) muestra solo la lista y el pop-up; Estrategia, sus vistas normales. */
export default function TableroVista({ id, onVolver = () => {}, pagina = false }: { id: string; onVolver?(): void; pagina?: boolean }) {
  const url = `/api/tableros/tableros/${id}`;
  // En vivo: también le tocan los cambios de los tableros ligados (sus fórmulas y espejos los muestran).
  const { data, error, recargar, setData } = useCarga<Datos>(url, { relacionados: tableroLigadosDe });
  const [fallo, setFallo] = useState<string | null>(null);
  const [editorCol, setEditorCol] = useState<{ columna: Columna | null; nivel: Nivel } | null>(null);
  const [panel, setPanel] = useState<string | null>(null);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const [plegados, setPlegados] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  /** Elementos marcados con el checkbox de la tabla: lo que se cambia en uno de ellos se aplica a todos. */
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [avisoLote, setAvisoLote] = useState<string | null>(null);
  // /tableros?abrir=<este tablero>&vista=riesgos (la campanita, 2026-12-29) entra directo a esa pestaña.
  const [vistaClave, setVistaClave] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const q = new URLSearchParams(window.location.search);
    return q.get("abrir") === id && q.get("vista") === "riesgos" ? "riesgos" : null;
  });
  const [modal, setModal] = useState<"plantilla" | "actualizar" | "alertas" | "software" | "iniciativa" | "roles" | "informe" | "statusCard" | "inicio" | "prioridad" | "excel" | null>(null);
  /** Popup del «ojito» abierto para este elemento (toda la información de su fila). */
  const [detalle, setDetalle] = useState<string | null>(null);
  const [revisando, setRevisando] = useState(false);
  /** Formulario de alta abierto (categorías con altaConFormulario): grupoId null = el grupo por defecto. */
  const [alta, setAlta] = useState<{ grupoId: string | null; existenteId?: string } | null>(null);
  /** Popup «¿Es de desarrollo?» abierto para este item, al que se le acaba de poner el Tipo «Entregable». */
  const [entregable, setEntregable] = useState<{ id: string; nombre: string } | null>(null);
  /** Popup de la New Limit Date (con aprobación del Sponsor) abierto para esta celda. */
  const [nuevaFecha, setNuevaFecha] = useState<{ elementoId: string; columnaId: string } | null>(null);
  /** Aviso de riesgo por sobrecarga (dominio/carga.ts) tras elegir un Responsable o mover el CPM. */
  const [avisoCarga, setAvisoCarga] = useState<AvisoDeCarga | null>(null);
  const { me } = useMe();
  // Carga de los Responsables (2026-12-23): las tareas abiertas de TODOS los proyectos; solo en los tableros de proyecto.
  const conCarga = data?.tablero.categoria === CATEGORIA_CON_CARGA;
  const cargaServidor = useCarga<{ asignaciones: Asignacion[] }>(conCarga ? "/api/tableros/carga" : "", { actividad: "silenciosa" }).data;
  // «Prioridad GG» del proyecto (2026-12-29): la de su iniciativa o la ligada a mano; solo en los tableros de proyecto.
  const prioridadCarga = useCarga<PrioridadDelProyecto>(data?.tablero.categoria === "proyecto" ? `${url}/prioridad` : "", { actividad: "silenciosa" });
  /** Las de este tablero salen de lo que está en pantalla (ya con los cambios recién hechos); las demás, del servidor. */
  const carga = useMemo(() => (data && cargaServidor && data.tablero.categoria === CATEGORIA_CON_CARGA
    ? combinarCarga(cargaServidor.asignaciones, data.tablero.id, asignacionesDeTablero(data), new Set(data.elementos.map((e) => e.id)))
    : undefined), [data, cargaServidor]);

  const alternar = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };

  /** Ejecuta una operación y recarga el tablero. Lanza si falla (para los formularios). Guardar y volver a leer cuentan como
   *  UN guardado: «Guardando…» sigue arriba hasta que el cambio ya se ve en la tabla (no antes). */
  async function op(datos: Record<string, unknown>): Promise<unknown> {
    setFallo(null);
    return conActividad("guardado", async () => {
      try {
        const r = await enviar(url, "POST", datos);
        await recargar();
        return r;
      } catch (e) {
        setFallo(e instanceof Error ? e.message : "Error");
        await recargar();
        throw e;
      }
    });
  }
  const hacer = (datos: Record<string, unknown>) => { op(datos).catch(() => {}); };

  // Arrastrar para reordenar (2026-12-28, reemplaza a las flechas ↑↓): el nuevo orden se ve al instante y se guarda en segundo plano.
  const arrastrar = useArrastrarFilas((_lista, elementoId, posicion) => {
    setData((d) => {
      const e = d?.elementos.find((x) => x.id === elementoId);
      if (!d || !e) return d;
      const hermanos = d.elementos.filter((x) => (e.parentId ? x.parentId === e.parentId : !x.parentId && x.grupoId === e.grupoId));
      const cambios = new Map(renumerar(moverA(hermanos, elementoId, posicion)).map((x) => [x.id, x.orden]));
      return cambios.size ? { ...d, elementos: d.elementos.map((x) => (cambios.has(x.id) ? { ...x, orden: cambios.get(x.id)! } : x)).sort(porOrden) } : d;
    });
    hacer({ op: "elemento.colocar", elementoId, posicion });
  });

  /** Cambio de celda: se ve al instante y se guarda en segundo plano. */
  function cambiarValor(e: Elemento, c: Columna, valor: unknown) {
    guardarValor(e, c, valor).catch(() => {});
  }

  /** Pone un valor en pantalla sin esperar al servidor. */
  function ponerEnPantalla(elementoId: string, columnaId: string, valor: unknown) {
    setData((d) => d && {
      ...d,
      elementos: d.elementos.map((x) => {
        if (x.id !== elementoId) return x;
        const rol = d.columnas.find((y) => y.id === columnaId)?.rol;
        const valores = { ...x.valores };
        if (valor === null) delete valores[columnaId]; else valores[columnaId] = valor;
        // Elegir a mano al Responsable lo saca del rol (lo mismo que hace el servidor).
        return { ...x, valores, ...(rol === "responsable" && x.responsableRol && cambioElPrincipal(x.valores[columnaId], valor) ? { responsableRol: null } : {}) };
      }),
    });
  }

  /** Igual que cambiarValor, pero se puede esperar: rechaza si el servidor no lo guardó. */
  async function guardarValor(e: Elemento, c: Columna, valor: unknown) {
    setFallo(null);
    // Reglas del CPM (dominio/reglas-cpm.ts): lo que el servidor rechazaría ni se intenta.
    const problema = data ? errorCpm(data.columnas, e, c, valor, parientesDe(e)) : null;
    if (problema) { setFallo(problema); throw new Error(problema); }
    // «Done» sin estar ahora en «Working on it» (dominio/reglas-status.ts): solo el servidor ve su historial, así que se espera su respuesta
    // antes de pintarlo (y de llenar la Fecha Done).
    const esperar = !!data && pideHaberTrabajado(data.tablero, c, e.valores[c.id], valor);
    // Pasar el Status a «en curso» llena el Inicio real y a «hecho» la Fecha Done (si estaban vacías y se pueden editar): con ellas se calcula el costo real.
    const fechaSola = data ? columnaFechaAutomatica(data.columnas, e, c, valor) : null;
    const llenarFecha = () => { if (fechaSola && editableCelda(e, fechaSola)) void guardarValor(e, fechaSola, hoyLocal()).catch(() => {}); };
    if (!esperar) { llenarFecha(); ponerEnPantalla(e.id, c.id, valor); }
    try {
      const r = await conActividad("guardado", () =>
        enviar<{ tambien?: { elementoId: string; columnaId: string; valor: unknown }[] }>(url, "POST", { op: "valor.cambiar", elementoId: e.id, columnaId: c.id, valor }));
      if (esperar) { ponerEnPantalla(e.id, c.id, valor); llenarFecha(); }
      // Lo que el servidor cambió solo con este cambio (al poner Done, el siguiente pasa a «Working on it» y se le llena su Inicio real).
      for (const x of r.tambien ?? []) ponerEnPantalla(x.elementoId, x.columnaId, x.valor);
    } catch (err) {
      setFallo(err instanceof Error ? err.message : "Error");
      void recargar();
      throw err;
    }
  }

  // Fórmulas, espejos y archivos: se calculan aquí con el mismo código que usan las métricas.
  const calc = useMemo(() => (data ? calcularTablero(data, {
    personas: new Map(data.personas.map((p) => [p.id, p])), ligados: data.ligados, archivos: data.archivos, valoresApp: data.valoresApp, carga,
  }) : null), [data, carga]);
  // Backup del PM de este proyecto (2026-12-23): el botón en el encabezado y la marca azul para quien es el backup.
  const backups = useBackups(data?.tablero.categoria === "proyecto" && !pagina);
  const tablerosLista = useCarga<{ tableros: { id: string; nombre: string }[] }>(editorCol ? "/api/tableros/tableros" : "").data?.tableros ?? [];

  const subsPorPadre = useMemo(() => {
    const m = new Map<string, Elemento[]>();
    for (const e of data?.elementos ?? []) if (e.parentId) m.set(e.parentId, [...(m.get(e.parentId) ?? []), e]);
    return m;
  }, [data]);

  // «Datos faltantes» para las métricas (solo un proyecto nacido de una iniciativa, y para quien puede editarlo completo: la revisión recorre
  // todo el tablero). Se revisa al abrir el tablero para que la luz de alertas ya sepa si falta algo.
  const conRevision = !!data?.tablero.desdeIniciativa && puede(data.acceso.usuario, "editar_valor", data.tablero, data.acceso.reglas)
    && (data.acceso.usuario.esAdmin || !reglaQueAplica(data.acceso.usuario, data.tablero, data.acceso.reglas)?.soloLoMio);
  const revision = useCarga<{ revision: RevisionProyecto }>(conRevision ? `${url}/datos-faltantes` : "");
  async function revisarDeNuevo() {
    setRevisando(true);
    try { await revision.recargar(); } finally { setRevisando(false); }
  }

  if (!data || !calc) return error ? <ErrorBox msg={error} /> : <Loader />;

  // Iniciativas: su propia pestaña (en rediseño: por ahora solo «Nueva iniciativa») y la Tabla; sin Gantt.
  // Minutas de llamadas (2026-12-24): en TODOS los tableros, también en la página de Iniciativas.
  const esIni = data.tablero.categoria === "iniciativas";
  const vistasTablero = [
    ...(esIni ? [{ clave: "iniciativas", etiqueta: "Iniciativas" }, ...(pagina ? [] : VISTAS.filter((v) => v.clave !== "gantt"))] : VISTAS),
    { clave: "minutas", etiqueta: "Minutas" },
    // Riesgos del proyecto (2026-12-29): solo en los tableros de proyecto.
    ...(tieneRiesgos(data.tablero) ? [{ clave: "riesgos", etiqueta: "Riesgos" }] : []),
  ];
  const vistaActual = vistaClave ?? (esIni ? "iniciativas" : VISTAS[0].clave);
  const enIni = vistaActual === "iniciativas";
  const enMinutas = vistaActual === "minutas";
  const enRiesgos = vistaActual === "riesgos";
  /** Lo propio de los elementos (avisos de columnas, buscador, totales, «+ Nueva…»): ni en Iniciativas, ni en Minutas, ni en Riesgos. */
  const conElementos = !enIni && !enMinutas && !enRiesgos;
  const VistaElegida = VISTAS.find((v) => v.clave === vistaActual)?.Componente;

  const porId = new Map(data.elementos.map((e) => [e.id, e]));
  /** El elemento padre y los subelementos de un elemento: con ellos se revisan las reglas de su CPM (dominio/reglas-cpm.ts). */
  const parientesDe = (e: Elemento): Parientes => ({ padre: e.parentId ? porId.get(e.parentId) ?? null : null, subs: subsPorPadre.get(e.id) ?? [] });
  const grupoPorId = new Map(data.grupos.map((g) => [g.id, g]));
  /** El grupo de un elemento (un subelemento, el de su elemento padre). */
  const grupoDe = (e: Elemento) => grupoPorId.get(((e.parentId ? porId.get(e.parentId) : undefined) ?? e).grupoId ?? "");
  /** La columna Tipo como se ofrece en este elemento: «Entregable» solo en la fase Launch (dominio/pasos-entregable.ts). */
  const columnaPara = (e: Elemento, c: Columna) => columnaTipoSegunFase(c, grupoDe(e)?.fase, e.valores[c.id]);

  const entorno: EntornoCelda = {
    ligados: data.ligados,
    archivos: data.archivos,
    errores: calc.errores,
    sobrecostos: calc.sobrecostos,
    // Barra del CPM: con el color del Status del elemento; el progreso solo se ve en «Working On It» (dominio/barra-timeline.ts).
    statusDe(elementoId) {
      const e = porId.get(elementoId);
      return e ? statusDelElemento(data!.columnas, e) : null;
    },
    // Reglas del CPM (2026-12-30): el calendario no deja elegir fuera de ellas y la celda se pinta en rojo si hoy no las cumple.
    cpmDe(elementoId) {
      const e = porId.get(elementoId);
      return e ? { aviso: calc.avisosCpm.get(elementoId) ?? null, marco: marcoCpm(data!.columnas, e, parientesDe(e)) } : null;
    },
    carga: carga ? {
      traslapes: (elementoId) => calc.traslapes.get(elementoId) ?? [],
      conteo(elementoId) {
        const e = porId.get(elementoId);
        const periodo = e ? periodoDe(data!.columnas, e) : null;
        return periodo ? conteoPorPersona(carga, periodo, hoyLocal(), elementoId) : null;
      },
    } : undefined,
    async subir(elementoId, columnaId, archivo) {
      // Preparar, subir a Storage, confirmar y volver a leer: un solo «Guardando…» (la subida a Storage no pasa por authedFetch).
      await conActividad("guardado", async () => {
        const p = await enviar<{ archivoId: string; ruta: string; token: string }>(url, "POST", {
          op: "archivo.preparar", elementoId, columnaId, nombre: archivo.name, tamano: archivo.size, tipoMime: archivo.type,
        });
        const r = await getSupabaseBrowser().storage.from("tableros").uploadToSignedUrl(p.ruta, p.token, archivo, { contentType: archivo.type || undefined });
        if (r.error) throw new Error(r.error.message);
        await enviar(url, "POST", { op: "archivo.confirmar", archivoId: p.archivoId });
        await recargar();
      });
    },
    async descargar(archivoId) {
      try {
        const { url: firmada } = await enviar<{ url: string }>(url, "POST", { op: "archivo.descargar", archivoId }, { actividad: "carga" });
        window.open(firmada, "_blank", "noopener");
      } catch (e) { setFallo(e instanceof Error ? e.message : "Error"); }
    },
    async borrarArchivo(archivoId) { await op({ op: "archivo.borrar", archivoId }).catch(() => {}); },
  };

  const { tablero, grupos, columnas, elementos, personas, acceso } = data;
  const u = acceso.usuario;
  const R = acceso.reglas;
  const puedeEstructura = puede(u, "editar_estructura", tablero, R);
  const puedeAdmin = puede(u, "administrar", tablero, R);
  const puedeCrear = puede(u, "editar_valor", tablero, R);
  const soloLoMio = !u.esAdmin && !!reglaQueAplica(u, tablero, R)?.soloLoMio;
  /** «Actualizar a la plantilla»: el tablero nació de una plantilla. */
  const puedeActualizarPlantilla = !!tablero.plantillaId && puedeEstructura;
  const colsItem = sinAlertas(columnasDe(columnas, "item"));
  const colsSub = sinAlertas(columnasDe(columnas, "sub"));
  const faltan = rolesFaltantes(tablero.categoria, columnas);
  const elementoPanel = panel ? elementos.find((e) => e.id === panel) : undefined;
  const formulario = altaConFormulario(tablero.categoria);
  /** ¿Esta celda se puede editar? Las mismas reglas en la tabla y en el detalle. */
  const editableCelda = (e: Elemento, c: Columna) =>
    (c.tipo === "archivo" || esEditable(c.tipo)) && !calc?.derivadas.has(`${e.id}:${c.id}`) && !(c.rol === "plan" && !puedeEditarCpm(data.cpmBloqueado, u.esAdmin)) && puede(u, "editar_valor", tablero, R, { columna: c, elemento: e });

  /** Medición por item: el responsable del atraso de un elemento (solo en los proyectos de la app creados desde una iniciativa). */
  const atrasoDe = (e: Elemento): AtrasoDelElemento | null => {
    if (!seMidePorItem(tablero)) return null;
    const nivel = e.parentId ? "sub" : "item";
    const colResp = columnas.find((c) => c.nivel === nivel && c.rol === "responsable" && c.tipo === "persona");
    const colNueva = columnas.find((c) => c.nivel === nivel && c.rol === "nueva_fecha_limite");
    const porAprobacion = !!colNueva && !!fechaValida(e.valores[colNueva.id]);
    return {
      rol: esRolAtraso(e.atrasoRol) ? e.atrasoRol : null,
      detalle: e.atrasoDetalle ?? null,
      nombres: data.nombresRolAtraso ?? SIN_NOMBRES_ROL,
      porAprobacion,
      editable: !porAprobacion && !!colResp && editableCelda(e, colResp),
      onElegir: (rol, detalle) => { void hacer({ op: "elemento.atraso_rol", elementoId: e.id, rol, detalle }); },
    };
  };

  /** ¿Se puede eliminar (archivar) este elemento? Las iniciativas, solo un Admin. */
  const puedeEliminar = (e: Elemento) =>
    puede(u, "editar_valor", tablero, R, { elemento: e }) && !(esIni && !e.parentId && !u.esAdmin);
  /** Los elementos marcados que siguen en el tablero. */
  const marcados = elementos.filter((e) => !e.parentId && seleccion.has(e.id));
  /** Los subelementos marcados (de cualquier elemento): comparten columnas, así que un cambio en uno se aplica a todos. */
  const marcadosSub = elementos.filter((e) => e.parentId && seleccion.has(e.id));
  const conMarcas = puedeCrear;
  // El ancho no cambia con el buscador (el asa se esconde, la columna se queda) para que la tabla no brinque al escribir.
  const anchoPrimera = puedeCrear && !soloLoMio ? ANCHO_CON_ASA : ANCHO_TOGGLE;
  const anchoItems = tablaPareja(colsItem, [...(conMarcas ? [30] : []), anchoPrimera], [ANCHO_OJO, ...(puedeEstructura ? [40] : [])]);

  // ── Resumen de arriba: Plan Cost / Final Cost totales (tableros con costo por CPM) y el botón general de alertas ──
  /** La columna de costo de los items de un modo (aunque esté oculta): su título nombra la cifra del resumen. */
  const colCosto = (modo: ConfigCostoCpm["modo"]) => columnas.find((c) => c.nivel === "item" && c.tipo === "costo_cpm"
    && ((c.config as Partial<ConfigCostoCpm> | null)?.modo === "plan" ? "plan" : "real") === modo);
  const conCostos = columnas.some((c) => c.tipo === "costo_cpm");
  const totales = conCostos ? totalesDeCosto(elementos, calc.cronogramas, data.costosSoftware ?? []) : null;
  /** Editar los costos de software: quien puede editar todo el tablero (igual que en el servidor). */
  const puedeSoftware = puedeCrear && !soloLoMio;
  /** El botón general de alertas va en los tableros nacidos de una plantilla o de una iniciativa (los que antes llevaban la columna «Alertas»). */
  const conAlertas = !esIni && (!!tablero.plantillaId || !!tablero.desdeIniciativa);
  /** Fecha de inicio del proyecto: en TODO tablero de proyecto, sea cual sea su plantilla o Clase (también los de Monday). Solo un dato. */
  const conInicio = tablero.categoria === "proyecto";
  /** El menú «Administrar» del encabezado (solo Admin): lo que antes eran botones sueltos. */
  const accionesAdmin: AccionMenu[] = [
    ...(puedeEstructura ? [
      { etiqueta: "+ Grupo", detalle: "Agrega un grupo al final del tablero", onClick: () => hacer({ op: "grupo.crear" }) },
      { etiqueta: "+ Columna", detalle: "Agrega una columna a los elementos", onClick: () => setEditorCol({ columna: null, nivel: "item" }) },
    ] : []),
    ...(puedeActualizarPlantilla ? [{
      etiqueta: "Actualizar a la plantilla", detalle: "Trae lo nuevo de su plantilla (opcional; no borra nada)", onClick: () => setModal("actualizar"),
    }] : []),
    ...(puedeEstructura && tablero.desdeIniciativa ? [{
      etiqueta: "Reasignar roles", detalle: "Los elementos con rol (PM, CKU) toman a quien lo tiene hoy en la iniciativa", onClick: () => setModal("roles"),
    }] : []),
    ...(puedeAdmin && tieneAccionTableros(me?.permissions, "plantillas_administrar") ? [{
      etiqueta: "Guardar como plantilla", detalle: "Crea una plantilla con la estructura de este tablero", onClick: () => setModal("plantilla"),
    }] : []),
    // Archivar DE LA LISTA (2026-12-21): solo lo saca de /tableros; sigue en el dashboard y las métricas.
    ...(u.esAdmin ? [{
      etiqueta: tablero.ocultoAt ? "Desarchivar" : "Archivar",
      detalle: tablero.ocultoAt ? "Vuelve a la lista de los que se trabajan hoy" : "Lo saca de la lista; sigue en el dashboard y las métricas",
      onClick: () => hacer({ op: "tablero.ocultar", oculto: !tablero.ocultoAt }),
    }] : []),
    // Antes «Archivar tablero»: lo saca TAMBIÉN del dashboard y de las métricas (no borra sus datos).
    ...(puedeAdmin ? [{
      etiqueta: "Eliminar tablero", detalle: "Sale de la lista, del dashboard y de las métricas; no borra sus datos", peligro: true,
      onClick: async () => { if (confirm(`¿Eliminar el tablero «${tablero.nombre}»? Sale también del dashboard y de las métricas. Si solo quieres quitarlo de la lista, usa «Archivar».`)) { await op({ op: "tablero.archivar" }).catch(() => {}); onVolver(); } },
    }] : []),
  ];
  /** Dónde está un elemento: su grupo, y si es un subelemento, también su elemento padre. */
  const rutaDe = (e: Elemento) => {
    const padre = e.parentId ? porId.get(e.parentId) : undefined;
    const grupo = grupoDe(e)?.titulo ?? "";
    return padre ? `${grupo} › ${padre.nombre}` : grupo;
  };
  const avisosDe = (m: Map<string, string[]>): AvisosDeElemento[] =>
    elementos.filter((e) => m.has(e.id)).map((e) => ({ id: e.id, nombre: e.nombre, ruta: rutaDe(e), avisos: m.get(e.id)! }));
  const listaAlertas = conAlertas ? avisosDe(calc.alertas) : [];
  const listaFaltanCosto = conAlertas ? avisosDe(calc.faltanCosto) : [];
  const pendientes = listaAlertas.length + listaFaltanCosto.length + (conRevision ? revision.data?.revision.faltan ?? 0 : 0);
  const elementoDetalle = detalle ? porId.get(detalle) : undefined;

  /**
   * Tras elegir un Responsable o mover el CPM / la New Limit Date: si alguno de los Responsables (al elegir, solo los recién agregados) ya
   * tiene otras tareas en ese periodo, sale el aviso de riesgo por sobrecarga (dominio/carga.ts). Solo advierte: el cambio ya se guardó.
   */
  function revisarCargaTras(e: Elemento, c: Columna, valor: unknown) {
    if (!carga || !c.rol || !["responsable", "plan", "nueva_fecha_limite"].includes(c.rol)) return;
    const valores = { ...e.valores };
    if (valor === null) delete valores[c.id]; else valores[c.id] = valor;
    const nuevo = { ...e, valores };
    const periodo = periodoDe(columnas, nuevo);
    if (!periodo || !estaAbierto(columnas, nuevo)) return;
    // Un item cuyo trabajo está en sus subelementos no es carga de nadie (la llevan ellos).
    if (!e.parentId && subsPorPadre.get(e.id)?.some((s) => personasDe(columnas, s).length > 0 && periodoDe(columnas, s))) return;
    const antes = new Set(c.rol === "responsable" ? personasDe(columnas, e) : []);
    const personasNuevas = personasDe(columnas, nuevo).filter((p) => !antes.has(p));
    const cruces = traslapesDe(carga, e.id, personasNuevas, periodo, hoyLocal());
    const colResp = columnas.find((x) => x.nivel === (e.parentId ? "sub" : "item") && x.rol === "responsable");
    if (!cruces.length || !colResp) return;
    const config = tipoColumna("persona")?.config.validar(colResp.config) as ConfigPersona | undefined;
    setAvisoCarga({
      elementoId: e.id, columnaId: colResp.id, elemento: [rutaDe(e), e.nombre].filter(Boolean).join(" › "), periodo, traslapes: cruces,
      rolColumna: config?.rol ?? null,
    });
  }

  /** Desde el aviso de sobrecarga: la tarea pasa de `de` a `a` (en su mismo lugar: si era el principal, `a` queda de principal). */
  function reemplazarResponsable(aviso: AvisoDeCarga, de: string, a: string) {
    const e = porId.get(aviso.elementoId);
    const c = columnas.find((x) => x.id === aviso.columnaId);
    if (!e || !c) return;
    const actuales = personasDe(columnas, e);
    cambiarValor(e, c, [...new Set(actuales.map((p) => (p === de ? a : p)))]);
  }

  /** Cambio desde una celda de la tabla: si el elemento está marcado (y hay varios marcados de su mismo nivel), el mismo valor se aplica a todos. */
  function cambiarEnTabla(e: Elemento, c: Columna, valor: unknown) {
    const mismoNivel = e.parentId ? marcadosSub : marcados;
    const lote = mismoNivel.length > 1 && seleccion.has(e.id) ? mismoNivel.filter((x) => editableCelda(x, c)) : [e];
    // Un CPM o un Tipo que no cumple sus reglas (dominio/reglas-cpm.ts) no se guarda: solo el aviso, sin revisar la carga. En un lote,
    // guardarValor revisa cada uno (los que sí cumplen se guardan).
    const problema = errorCpm(columnas, e, c, valor, parientesDe(e));
    if (problema && lote.length <= 1) { setAvisoLote(null); setFallo(problema); return; }
    if (!problema) revisarCargaTras(e, c, valor);
    if (lote.length <= 1) {
      cambiarValor(e, c, valor);
      // Elegir el Tipo «Entregable» en un item sin subelementos pregunta si es de desarrollo (para agregarle los pasos de la plantilla).
      if (conEntregables && !e.parentId && eligioEntregable(c, valor) && !(subsPorPadre.get(e.id)?.length)) setEntregable({ id: e.id, nombre: e.nombre });
      return;
    }
    setAvisoLote(null);
    const nombre = e.parentId ? "subelementos" : "elementos";
    void Promise.allSettled(lote.map((x) => guardarValor(x, c, valor))).then((r) => {
      const fallos = r.filter((x): x is PromiseRejectedResult => x.status === "rejected");
      const fallaron = fallos.length;
      // Con el porqué del primero (un CPM fuera de su entregable, un Done sin Working on it…).
      const motivo = fallos[0]?.reason instanceof Error ? ` (${fallos[0].reason.message})` : "";
      if (fallaron) setFallo(`${fallaron} de ${lote.length} ${nombre} no se pudieron cambiar${motivo}`);
      else setAvisoLote(`«${c.titulo}» se cambió en ${lote.length} ${nombre}`);
    });
  }

  /** ¿Se puede reordenar este elemento entre sus hermanos? Items y subelementos, en cualquier tablero (2026-12-24: antes solo los
   *  subelementos). Los items no se mueven con el buscador puesto ni viendo «solo lo mío»: la flecha cambiaría el lugar con un vecino que no se ve. */
  const puedeReordenar = (e: Elemento) => puede(u, "editar_valor", tablero, R, { elemento: e });
  // Arrastrar: no con el buscador ni con «Solo lo mío» (la lista en pantalla no es la completa y el lugar no se sabría).
  const asas = puedeCrear && !busca.trim() && !soloLoMio;
  /** Pasos de un entregable de desarrollo: solo en tableros creados desde una plantilla. */
  const conEntregables = !!tablero.plantillaId && puedeCrear && !formulario;

  async function eliminar(e: Elemento) {
    if (!confirm(`¿Eliminar «${e.nombre}»${e.parentId ? "" : " y sus subelementos"}? Dejará de verse en la app; su historial se conserva.`)) return;
    await op({ op: "elemento.archivar", elementoId: e.id }).catch(() => {});
    setSeleccion((s) => { const n = new Set(s); n.delete(e.id); return n; });
  }

  async function eliminarMarcados() {
    // Un subelemento marcado cuyo elemento también está marcado se va con él: no se archiva dos veces.
    const lista = [...marcados, ...marcadosSub.filter((s) => !seleccion.has(s.parentId ?? ""))].filter(puedeEliminar);
    if (!lista.length) { setFallo("Ninguno de los elementos marcados se puede eliminar"); return; }
    const conSubs = lista.some((x) => !x.parentId);
    if (!confirm(`¿Eliminar ${lista.length} elemento${lista.length === 1 ? "" : "s"}${conSubs ? " con sus subelementos" : ""}? Dejarán de verse en la app; su historial se conserva.`)) return;
    setFallo(null); setAvisoLote(null);
    const r = await Promise.allSettled(lista.map((x) => enviar(url, "POST", { op: "elemento.archivar", elementoId: x.id })));
    const fallaron = r.filter((x) => x.status === "rejected").length;
    setSeleccion(new Set());
    await recargar();
    if (fallaron) setFallo(`${fallaron} de ${lista.length} no se pudieron eliminar`);
    else setAvisoLote(`Se eliminaron ${lista.length} elementos`);
  }

  /** Iniciativas marcadas en la lista (solo un Admin las elimina): una operación «iniciativa.eliminar» por cada una; las que fallan se cuentan. */
  async function eliminarIniciativas(ids: string[]) {
    const lista = elementos.filter((e) => ids.includes(e.id) && puedeEliminar(e));
    if (!lista.length) { setFallo("No tienes permiso para eliminar ninguna de las iniciativas marcadas"); return; }
    setFallo(null); setAvisoLote(null);
    await conActividad("guardado", async () => {
      const r = await Promise.allSettled(lista.map((x) => enviar(url, "POST", { op: "iniciativa.eliminar", elementoId: x.id })));
      const fallaron = r.filter((x) => x.status === "rejected").length;
      await recargar();
      if (fallaron) setFallo(`${fallaron} de ${lista.length} iniciativas no se pudieron eliminar`);
      else setAvisoLote(`Se eliminaron ${lista.length} iniciativa${lista.length === 1 ? "" : "s"}`);
    });
  }

  const q = busca.trim().toLowerCase();
  const coincide = (e: Elemento) => !q || e.nombre.toLowerCase().includes(q) || (subsPorPadre.get(e.id) ?? []).some((s) => s.nombre.toLowerCase().includes(q));
  const itemsDe = (g: Grupo) => elementos.filter((e) => !e.parentId && e.grupoId === g.id && coincide(e));

  const guardarColumna = async (c: CambiosColumna) => {
    if (editorCol?.columna) {
      const antes = editorCol.columna;
      await op({
        op: "columna.editar", columnaId: antes.id, titulo: c.titulo, rol: c.rol, config: c.config, oculta: c.oculta,
      });
    } else {
      await op({ op: "columna.crear", nivel: c.nivel, titulo: c.titulo, tipo: c.tipo, rol: c.rol, config: c.config });
    }
  };

  function encabezado(c: Columna, lista: Columna[]) {
    const i = lista.findIndex((x) => x.id === c.id);
    const rol = c.rol ? rolColumna(c.rol) : undefined;
    return (
      <div className="group flex items-center gap-1" title={rol ? `Rol: ${rol.etiqueta}` : undefined}>
        {puedeEstructura ? (
          <button type="button" className="truncate text-left hover:underline" onClick={() => setEditorCol({ columna: c, nivel: c.nivel })} title="Editar columna">
            {c.titulo}
          </button>
        ) : <span className="truncate" title={c.titulo}>{c.titulo}</span>}
        {puedeEstructura && (
          <span className="ml-auto hidden gap-0.5 group-hover:flex">
            <button type="button" className={botonMini} disabled={i === 0} onClick={() => hacer({ op: "columna.mover", columnaId: c.id, direccion: -1 })} aria-label="Mover a la izquierda">◂</button>
            <button type="button" className={botonMini} disabled={i === lista.length - 1} onClick={() => hacer({ op: "columna.mover", columnaId: c.id, direccion: 1 })} aria-label="Mover a la derecha">▸</button>
          </span>
        )}
      </div>
    );
  }

  function nombreElemento(e: Elemento) {
    const editable = puede(u, "editar_valor", tablero, R, { elemento: e, columna: NOMBRE });
    const mensajes = data!.comentarios[e.id] ?? 0;
    return (
      <div className="flex items-center gap-1">
        <TextoEditable valor={e.nombre} editable={editable} className="flex-1 truncate text-[0.84rem]" onGuardar={(n) => hacer({ op: "elemento.renombrar", elementoId: e.id, nombre: n })} />
        <button
          type="button" className={`${botonMini} py-0.5 pr-2.5`} onClick={() => setPanel(e.id)}
          title={mensajes ? `Bitácora: ${mensajes} ${mensajes === 1 ? "mensaje" : "mensajes"} · e historial de cambios` : "Bitácora e historial de cambios"}
          aria-label={`Bitácora e historial de ${e.nombre}${mensajes ? ` (${mensajes} ${mensajes === 1 ? "mensaje" : "mensajes"})` : ""}`}
        >
          <Burbuja mensajes={mensajes} />
        </button>
        {puedeEliminar(e) && (
          <button type="button" className={botonMini} onClick={() => { void eliminar(e); }} title="Eliminar" aria-label={`Eliminar ${e.nombre}`}>🗑</button>
        )}
      </div>
    );
  }

  function celdas(e: Elemento, cols: Columna[]) {
    return (
      <>
        {cols.map((c) => {
          // La New Limit Date de un proyecto de la app no se edita: se solicita y la aprueba el Sponsor (popup).
          const celda = nuevaFechaConAprobacion(tablero, c) ? (
            <CeldaNuevaFecha
              valor={fechaValida(e.valores[c.id])} marca={marcaDeCelda(data!.solicitudesFecha ?? [], e.id, c.id)}
              onAbrir={() => setNuevaFecha({ elementoId: e.id, columnaId: c.id })}
            />
          ) : (
            <Celda
              columna={columnaPara(e, c)} valor={valorDeCelda(calc!, e, c)} personas={personas} elementoId={e.id} entorno={entorno}
              // Fórmula y espejo se calculan solos; los archivos sí se suben (si puede editar).
              editable={editableCelda(e, c)}
              onCambiar={(v) => cambiarEnTabla(e, c, v)}
            />
          );
          // El Responsable de un proyecto puede ser un ROL (PM, CKU) en vez de una persona fija.
          const porRol = tablero.categoria === "proyecto" && c.rol === "responsable" && c.tipo === "persona";
          return (
            <td key={c.id} style={tdCelda}>
              {porRol ? (
                <div className="flex items-center">
                  <div className="min-w-0 flex-1">{celda}</div>
                  <RolResponsable rol={e.responsableRol ?? null} editable={editableCelda(e, c)} onElegir={(rol) => { void hacer({ op: "elemento.rol_responsable", elementoId: e.id, rol }); }} />
                </div>
              ) : celda}
            </td>
          );
        })}
        <td style={{ padding: "2px 0", textAlign: "center" }}>
          <button type="button" className={`${botonMini} inline-flex items-center py-1`} onClick={() => setDetalle(e.id)} title="Ver toda la información de la fila" aria-label={`Ver toda la información de ${e.nombre}`}>
            <Ojo />
          </button>
        </td>
      </>
    );
  }

  function subelementos(padre: Elemento) {
    const subs = subsPorPadre.get(padre.id) ?? [];
    const ancho = tablaPareja(colsSub, [...(conMarcas ? [30] : []), ...(puedeCrear ? [28] : [])], [ANCHO_OJO, ...(puedeEstructura ? [40] : [])]);
    return (
      <div className="my-1 overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border)" }}>
        <table className="pmo" style={ancho.estilo}>
          {ancho.colgroup}
          <thead>
            <tr>
              {conMarcas && (
                <th style={{ width: 30, textAlign: "center" }}>
                  <input
                    type="checkbox" className="cursor-pointer accent-[var(--accent)]" aria-label={`Seleccionar todos los subelementos de ${padre.nombre}`}
                    checked={subs.length > 0 && subs.every((x) => seleccion.has(x.id))}
                    onChange={(ev) => setSeleccion((sel) => { const n = new Set(sel); for (const x of subs) { if (ev.target.checked) n.add(x.id); else n.delete(x.id); } return n; })}
                  />
                </th>
              )}
              {puedeCrear && <th style={{ width: 28 }} />}
              <th>Subelemento</th>
              {colsSub.map((c) => <th key={c.id} style={thDatos}>{encabezado(c, colsSub)}</th>)}
              <th style={{ width: ANCHO_OJO }}><span className="sr-only">Detalle</span></th>
              {puedeEstructura && (
                <th style={{ width: 40 }}>
                  <button type="button" className={botonMini} onClick={() => setEditorCol({ columna: null, nivel: "sub" })} title="Agregar columna de subelementos">＋</button>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {subs.map((s, i) => (
              <tr
                key={s.id} {...(asas ? arrastrar.filaProps(`p:${padre.id}`, s.id) : {})}
                className={seleccion.has(s.id) ? "fila-marcada" : undefined}
                style={arrastrar.arrastre?.id === s.id ? { opacity: 0.4 } : undefined}
              >
                {conMarcas && (
                  <td style={{ padding: "2px 4px", textAlign: "center" }}>
                    <input
                      type="checkbox" className="cursor-pointer accent-[var(--accent)]" aria-label={`Seleccionar ${s.nombre}`}
                      checked={seleccion.has(s.id)} onChange={() => setSeleccion((sel) => alternar(sel, s.id))}
                    />
                  </td>
                )}
                {puedeCrear && (
                  <td style={{ padding: "2px 2px", textAlign: "center", whiteSpace: "nowrap" }}>
                    {asas && puedeReordenar(s) && (
                      <button type="button" className={estiloAsa} {...arrastrar.asaProps(`p:${padre.id}`, s.id, s.nombre, i, subs.length)}>⠿</button>
                    )}
                  </td>
                )}
                <td style={{ padding: "2px 6px" }}>{nombreElemento(s)}</td>
                {celdas(s, colsSub)}
                {puedeEstructura && <td />}
              </tr>
            ))}
            {puedeCrear && puede(u, "editar_valor", tablero, R, { elemento: padre }) && (
              <tr>
                <td colSpan={colsSub.length + 2 + (puedeCrear ? 2 : 0) + (puedeEstructura ? 1 : 0)} style={{ padding: "2px 6px" }}>
                  <NuevoElemento etiqueta="Agregar subelemento" onCrear={(nombre) => { hacer({ op: "elemento.crear", parentId: padre.id, nombre }); }} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Mientras se arrastra una fila: la línea donde caerá y la etiqueta con su nombre */}
      {arrastrar.capa}
      {/* Encabezado (en la página propia de Iniciativas lo pone la página) */}
      {!pagina && <div className="flex flex-wrap items-center gap-3">
        <Boton onClick={onVolver}>← Tableros</Boton>
        {/* Título: el código y el nombre juntos («PM-024 · Nombre»). */}
        <div className="flex min-w-0 items-center gap-1 text-lg font-bold text-[var(--text-primary)]">
          {!enIni && tablero.codigo && (
            <>
              <TextoEditable
                valor={tablero.codigo} editable={puedeEstructura} max={30} className="text-lg font-bold text-[var(--text-primary)]"
                onGuardar={(codigo) => hacer({ op: "tablero.editar", codigo })}
              />
              <span className="text-[var(--text-muted)]" aria-hidden>·</span>
            </>
          )}
          <TextoEditable
            valor={tablero.nombre} editable={puedeEstructura} className="text-lg font-bold text-[var(--text-primary)]"
            onGuardar={(nombre) => { if (nombre) hacer({ op: "tablero.editar", nombre }); }}
          />
        </div>
        {!enIni && tablero.categoria === "proyecto" && u.backupTableros?.includes(tablero.id) && <MarcaBackup />}
        {!enIni && (<>
        <span className="flex-1" />
        {tablero.categoria === "proyecto" && (
          <BotonBackup
            objetivo={{ tipo: "tablero", id: tablero.id }} datos={backups.data} nombre={`${tablero.codigo ? `${tablero.codigo} · ` : ""}${tablero.nombre}`}
            puedeAsignar={puedeAsignarBackupTablero(quienAsigna(backups.data), tablero.id)} alGuardar={backups.recargar}
            excluir={u.pmDe?.includes(tablero.id) && u.personaId ? [u.personaId] : []} className="py-1.5 text-[0.8rem]"
          />
        )}
        {/* Informe del proyecto (antes solo en /proyectos): EVM, Calidad y Cumplimiento, Dev Timeliness, NPS, Status Card. Y su
            Status Card (antes en /resumen-ejecutivo), donde Admin y el PM editan el Alcance y el responsable y motivo de cada atraso. */}
        {/* Descargar en Excel (2026-12-28): todo el tablero o un entregable; en todo tablero */}
        <Boton onClick={() => setModal("excel")} title="Descargar el tablero o un entregable en Excel">⬇ Excel</Boton>
        {tablero.categoria === "proyecto" && <Boton onClick={() => setModal("informe")}>📊 Informe</Boton>}
        {tablero.categoria === "proyecto" && <Boton onClick={() => setModal("statusCard")}>🗂 Status Card</Boton>}
        {/* Estructura y administración en un solo botón, solo para un Admin (pedido 2026-12-10) */}
        {u.esAdmin && <MenuAdministrar acciones={accionesAdmin} />}
        </>)}
      </div>}

      {conElementos && faltan.length > 0 && (
        <Nota>
          Para medirse como <strong>{categoriaTablero(tablero.categoria)?.etiqueta}</strong> le faltan columnas con rol:{" "}
          {faltan.map(textoRolRequerido).join(", ")}.
        </Nota>
      )}
      {conElementos && soloLoMio && <Nota>Solo ves los elementos donde eres responsable (y su contexto).</Nota>}
      {/* Reglas del CPM (2026-12-30): lo que ya estaba mal se ve de entrada, aunque los subelementos estén cerrados. */}
      {!VistaElegida && vistaActual === "tabla" && calc.avisosCpm.size > 0 && (
        <Nota tono="mal">
          <span className="font-semibold">⚠ {calc.avisosCpm.size} {calc.avisosCpm.size === 1 ? "CPM marcado" : "CPM marcados"} en rojo:</span>{" "}
          subelementos que se salen del CPM de su entregable, entregables que no cubren a sus subelementos o Hitos de más de un día.
          Pasa el mouse por la celda para ver qué corregir.
          {conAlertas && <> <button type="button" className="font-semibold underline" onClick={() => { setModal("alertas"); if (conRevision) void revisarDeNuevo(); }}>Ver alertas</button></>}
        </Nota>
      )}
      {/* Lo que no se pudo guardar (un CPM fuera de su entregable, un Done sin Working on it…): flotando abajo, para que se vea aunque
          la fila esté lejos de arriba de la página (2026-12-30). Se cierra con ✕ o se va con el siguiente cambio que sí se guarda. */}
      {fallo && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
          <div
            role="alert"
            className="pointer-events-auto flex max-w-2xl items-start gap-3 rounded-lg border px-4 py-2.5 text-[0.84rem] font-medium text-[var(--text-primary)] shadow-lg"
            style={{ borderColor: "var(--bad)", background: "color-mix(in srgb, var(--bad) 12%, var(--bg-surface))" }}
          >
            <span aria-hidden className="font-bold text-[var(--bad)]">⚠</span>
            <span className="flex-1">{fallo}</span>
            <button type="button" className="rounded px-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]" onClick={() => setFallo(null)} aria-label="Cerrar aviso">✕</button>
          </div>
        </div>
      )}

      {/* Barra */}
      <div className="flex flex-wrap items-center gap-2">
        {vistasTablero.length > 1 && <div className="flex rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Vista">
          {vistasTablero.map((v) => (
            <button key={v.clave} type="button" role="tab" aria-selected={vistaActual === v.clave} onClick={() => setVistaClave(v.clave)}
              className="rounded-md px-3 py-1 text-[0.8rem] font-bold"
              style={vistaActual === v.clave ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}>
              {v.etiqueta}
            </button>
          ))}
        </div>}
        {formulario && puedeCrear && !enMinutas && !enRiesgos && <Boton primario onClick={() => setAlta({ grupoId: null })}>+ Nueva {formulario.sustantivo}</Boton>}
        {conElementos && (<>
        {puedeEstructura && (
          <ColumnasMenu columnas={sinAlertas(columnasDe(columnas, "item", true))} onAlternar={(c) => hacer({ op: "columna.editar", columnaId: c.id, oculta: !c.oculta })} />
        )}
        <input
          type="search" placeholder="Buscar elemento…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar elemento"
          {...estiloControl} className={`${estiloControl.className} w-56 py-1.5`}
        />
        <span className="text-[0.75rem] text-[var(--text-muted)]">
          {elementos.filter((e) => !e.parentId).length} elementos · {elementos.filter((e) => e.parentId).length} subelementos
        </span>
        {/* En la misma fila, a la derecha: Plan Cost y Final Cost totales y la luz de alertas */}
        <ResumenTablero
          costos={totales && {
            totales, tituloPlan: colCosto("plan")?.titulo ?? "Plan Cost $", tituloFinal: colCosto("real")?.titulo ?? "Final Cost $",
            onEditarSoftware: puedeSoftware ? () => setModal("software") : null,
          }}
          alertas={conAlertas ? { cantidad: pendientes, onAbrir: () => { setModal("alertas"); if (conRevision) void revisarDeNuevo(); } } : null}
          iniciativa={tablero.desdeIniciativa ? { iniId: tablero.desdeIniciativa, onAbrir: () => setModal("iniciativa") } : null}
          prioridad={conInicio && prioridadCarga.data ? (() => {
            const { porIniciativa, aMano } = prioridadCarga.data;
            const todas = [...porIniciativa, ...(aMano && !porIniciativa.some((p) => p.id === aMano.id) ? [aMano] : [])];
            return {
              textos: todas.map((p) => `${p.corto} · ${p.anio}`),
              porIniciativa: porIniciativa.length > 0,
              // A mano solo si no llega por su iniciativa (o para quitar la que ya se puso).
              onAbrir: puedeSoftware && (porIniciativa.length === 0 || aMano) ? () => setModal("prioridad") : null,
            };
          })() : null}
          inicio={conInicio ? {
            texto: tablero.fechaInicio ? tipoFecha.valor.texto(tablero.fechaInicio, {}) : null,
            onAbrir: puedeSoftware ? () => setModal("inicio") : null,
          } : null}
        />
        </>)}
      </div>

      {/* Otra vista (Gantt…), o la tabla editable */}
      {VistaElegida && <VistaElegida datos={data} calc={calc} busca={busca} onAbrir={setPanel} />}
      {enIni && (
        <ListaIniciativas
          columnas={columnas} elementos={elementos.filter((e) => !e.parentId)} personas={personas}
          valorDe={(e, c) => valorDeCelda(calc, e, c)} onAbrir={(id) => setAlta({ grupoId: null, existenteId: id })}
          {...(u.esAdmin ? { puedeEliminar, onEliminarVarias: eliminarIniciativas } : {})}
        />
      )}
      {enIni && avisoLote && <Nota tono="ok">{avisoLote}</Nota>}
      {enMinutas && <MinutasVista tableroId={tablero.id} personas={personas} />}
      {enRiesgos && <RiesgosVista tableroId={tablero.id} personas={personas} />}
      {!VistaElegida && vistaActual === "tabla" && conMarcas && marcados.length + marcadosSub.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-[0.82rem]" style={{ borderColor: "var(--accent)", background: "var(--bg-accent-soft)" }}>
          <span className="font-semibold text-[var(--text-primary)]">
            {[
              marcados.length ? `${marcados.length} elemento${marcados.length === 1 ? "" : "s"}` : "",
              marcadosSub.length ? `${marcadosSub.length} subelemento${marcadosSub.length === 1 ? "" : "s"}` : "",
            ].filter(Boolean).join(" y ")} seleccionado{marcados.length + marcadosSub.length === 1 ? "" : "s"}
          </span>
          {(marcados.length > 1 || marcadosSub.length > 1) && <span className="text-[var(--text-muted)]">Lo que cambies en uno de ellos se aplica a todos los de su mismo nivel.</span>}
          <span className="flex-1" />
          <Boton onClick={() => { void eliminarMarcados(); }}>Eliminar seleccionados</Boton>
          <Boton onClick={() => setSeleccion(new Set())}>Quitar selección</Boton>
        </div>
      )}
      {!VistaElegida && vistaActual === "tabla" && avisoLote && <Nota tono="ok">{avisoLote}</Nota>}
      {!VistaElegida && vistaActual === "tabla" && grupos.map((g, gi) => {
        const items = itemsDe(g);
        const plegado = plegados.has(g.id);
        const color = g.color ?? "var(--accent)";
        return (
          <section key={g.id}>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <button type="button" className={botonMini} onClick={() => setPlegados((s) => alternar(s, g.id))} aria-label={plegado ? "Desplegar" : "Plegar"}>{plegado ? "▸" : "▾"}</button>
              {puedeEstructura ? (
                <input type="color" value={g.color ?? "#579bfc"} onChange={(e) => hacer({ op: "grupo.editar", grupoId: g.id, color: e.target.value })} aria-label="Color del grupo" className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent" />
              ) : <span className="inline-block h-3 w-3 rounded-full" style={{ background: color }} />}
              <TextoEditable
                valor={g.titulo} editable={puedeEstructura} max={80} className="text-[0.95rem] font-semibold" style={{ color }}
                onGuardar={(titulo) => { if (titulo) hacer({ op: "grupo.editar", grupoId: g.id, titulo }); }}
              />
              <span className="text-[0.75rem] text-[var(--text-muted)]">{items.length}</span>
              {formulario && puedeCrear && (
                <button type="button" className={botonMini} onClick={() => setAlta({ grupoId: g.id })} title={`Nueva ${formulario.sustantivo} en este grupo`} aria-label={`Nueva ${formulario.sustantivo} en ${g.titulo}`}>＋</button>
              )}
              {puedeEstructura && (
                <>
                  <button type="button" className={botonMini} disabled={gi === 0} onClick={() => hacer({ op: "grupo.mover", grupoId: g.id, direccion: -1 })} aria-label="Subir grupo">↑</button>
                  <button type="button" className={botonMini} disabled={gi === grupos.length - 1} onClick={() => hacer({ op: "grupo.mover", grupoId: g.id, direccion: 1 })} aria-label="Bajar grupo">↓</button>
                  <button
                    type="button" className={botonMini} disabled={grupos.length === 1} aria-label="Archivar grupo" title="Archivar grupo"
                    onClick={() => { if (confirm(`¿Archivar el grupo «${g.titulo}» con sus ${items.length} elementos?`)) hacer({ op: "grupo.archivar", grupoId: g.id }); }}
                  >✕</button>
                </>
              )}
            </div>

            {!plegado && (
              <div className="overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border)", borderLeft: `4px solid ${color}` }}>
                <table className="pmo" style={anchoItems.estilo}>
                  {anchoItems.colgroup}
                  <thead>
                    <tr>
                      {conMarcas && (
                        <th style={{ width: 30, textAlign: "center" }}>
                          <input
                            type="checkbox" className="cursor-pointer accent-[var(--accent)]" aria-label={`Seleccionar todos los de ${g.titulo}`}
                            checked={items.length > 0 && items.every((x) => seleccion.has(x.id))}
                            onChange={(ev) => setSeleccion((s) => { const n = new Set(s); for (const x of items) { if (ev.target.checked) n.add(x.id); else n.delete(x.id); } return n; })}
                          />
                        </th>
                      )}
                      <th style={{ width: anchoPrimera }} />
                      <th>{tablero.categoria === "proyecto" ? "Step Project" : "Elemento"}</th>
                      {colsItem.map((c) => <th key={c.id} style={thDatos}>{encabezado(c, colsItem)}</th>)}
                      <th style={{ width: ANCHO_OJO }}><span className="sr-only">Detalle</span></th>
                      {puedeEstructura && (
                        <th style={{ width: 40 }}>
                          <button type="button" className={botonMini} onClick={() => setEditorCol({ columna: null, nivel: "item" })} title="Agregar columna">＋</button>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((e, i) => {
                      const subs = subsPorPadre.get(e.id) ?? [];
                      const abierto = abiertos.has(e.id);
                      return (
                        <Fragment key={e.id}>
                          <tr
                            {...(asas ? arrastrar.filaProps(`g:${g.id}`, e.id) : {})}
                            className={seleccion.has(e.id) ? "fila-marcada" : undefined}
                            style={arrastrar.arrastre?.id === e.id ? { opacity: 0.4 } : undefined}
                          >
                            {conMarcas && (
                              <td style={{ padding: "2px 4px", textAlign: "center" }}>
                                <input
                                  type="checkbox" className="cursor-pointer accent-[var(--accent)]" aria-label={`Seleccionar ${e.nombre}`}
                                  checked={seleccion.has(e.id)}
                                  onChange={() => setSeleccion((s) => alternar(s, e.id))}
                                />
                              </td>
                            )}
                            <td style={{ padding: "2px 2px", textAlign: "center", whiteSpace: "nowrap" }}>
                              {asas && puedeReordenar(e) && (
                                <button type="button" className={estiloAsa} {...arrastrar.asaProps(`g:${g.id}`, e.id, e.nombre, i, items.length)}>⠿</button>
                              )}
                              <button type="button" className={botonMini} onClick={() => { if (abierto) setSeleccion((sel) => { const n = new Set(sel); for (const x of subs) n.delete(x.id); return n; }); setAbiertos((s) => alternar(s, e.id)); }} aria-label={abierto ? "Ocultar subelementos" : "Ver subelementos"} title="Subelementos">
                                {abierto ? "▾" : "▸"}{subs.length > 0 && <span className="ml-0.5 text-[0.7rem]">{subs.length}</span>}
                              </button>
                            </td>
                            <td style={{ padding: "2px 6px" }}>{nombreElemento(e)}</td>
                            {celdas(e, colsItem)}
                            {puedeEstructura && <td />}
                          </tr>
                          {abierto && (
                            <tr>
                              {/* El cuadro de subelementos ocupa todo el ancho de la fila (pegado a la izquierda): así no necesita su propio scroll horizontal. */}
                              <td colSpan={colsItem.length + 3 + (conMarcas ? 1 : 0) + (puedeEstructura ? 1 : 0)} style={{ padding: "2px 4px 8px" }}>
                                {subelementos(e)}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {puedeCrear && !formulario && (
                      <tr>
                        {conMarcas && <td />}
                        <td />
                        <td colSpan={colsItem.length + 2 + (puedeEstructura ? 1 : 0)} style={{ padding: "2px 6px" }}>
                          <div className="flex items-center gap-2">
                            <div className="flex-1"><NuevoElemento etiqueta="Agregar elemento" onCrear={(nombre) => hacer({ op: "elemento.crear", grupoId: g.id, nombre })} /></div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {editorCol && (
        <ColumnaEditor
          columna={editorCol.columna} nivel={editorCol.nivel} columnas={columnas}
          tableros={tablerosLista} ligados={data.ligados} camposDirectorio={data.camposDirectorio ?? []} categoria={data.tablero.categoria}
          onGuardar={guardarColumna}
          onArchivar={editorCol.columna ? async () => { await op({ op: "columna.archivar", columnaId: editorCol.columna!.id }); } : undefined}
          onCerrar={() => setEditorCol(null)}
        />
      )}

      {alta && formulario && esIni && (
        <NuevaIniciativa
          key={alta.existenteId ?? "nueva"} tableroId={tablero.id} existenteId={alta.existenteId} columnas={columnas} personas={personas} entorno={entorno} esAdmin={u.esAdmin}
          grupoId={alta.grupoId ?? grupoInicialId(tablero.categoria, grupos)} valoresIniciales={valoresDeAlta(tablero.categoria, columnas)}
          editable={(c) => puede(u, "editar_valor", tablero, R, { columna: c })}
          previsualizar={(valores) => {
            // El elemento como quedaría, para ver lo que se calcula solo (el Sponsor, de la Estrategia).
            const borrador = { ...(elementos.find((e) => !e.parentId) ?? ({} as Elemento)), id: "borrador", parentId: null, nombre: "", valores };
            const c2 = calcularTablero({ columnas, elementos: [borrador] }, { personas: new Map(data.personas.map((p) => [p.id, p])), ligados: data.ligados });
            return (c) => valorDeCelda(c2, borrador, c);
          }}
          creada={(id) => {
            const e = elementos.find((x) => x.id === id);
            return e ? {
              nombre: e.nombre, valorDe: (c) => valorDeCelda(calc, e, c), editable: (c) => editableCelda(e, c),
              nombreEditable: puede(u, "editar_valor", tablero, R, { elemento: e, columna: NOMBRE }),
              puedeCambiarPlanFuturo: (() => { const pf = columnasNuevaIni(columnas).planFuturo; return !!pf && editableCelda(e, pf); })(),
              puedeAgendar: AGENDAR_REUNIONES_ACTIVO &&!!me?.permissions.actions.schedule_meetings && puedeAgendarIniciativa(u, (() => { const pm = columnasNuevaIni(columnas).pm; return pm ? e.valores[pm.id] : null; })()),
              puedeCompletar: (accion) => {
                const k = columnasNuevaIni(columnas);
                // Solo las reuniones anotan su fecha (Meet 1 / Meet 2); el Plan Futuro y Sin Beneficio Definido solo necesitan poder cambiar el Status
                const fecha = accion === "Meeting 2" ? k.meet2 : accion === "Meeting 1" ? k.meet1 : null;
                const esReunion = accion === "Meeting 1" || accion === "Meeting 2";
                return !!k.status && editableCelda(e, k.status) && (!esReunion || (!!fecha && editableCelda(e, fecha)));
              },
            } : null;
          }}
          onCrear={async (d) => ((await op({ op: "elemento.crear", grupoId: d.grupoId, nombre: d.nombre, valores: d.valores })) as { id: string }).id}
          onCambiarValor={async (id, c, v) => {
            const e = elementos.find((x) => x.id === id);
            if (!e) throw new Error("No se encontró la iniciativa");
            await guardarValor(e, c, v);
          }}
          onRenombrar={async (id, nombre) => { await op({ op: "elemento.renombrar", elementoId: id, nombre }); }}
          onEliminar={async (id) => { await op({ op: "iniciativa.eliminar", elementoId: id }); }}
          onCompletar={async (id, d) => { await op({ op: "iniciativa.completar", elementoId: id, accion: d.accion, siguiente: d.siguiente, fecha: d.fecha }); }}
          onCambiarPlanFuturo={async (id, fecha) => { await op({ op: "iniciativa.plan_futuro", elementoId: id, fecha }); }}
          onCambio={() => { void recargar(); }}
          onCerrar={() => setAlta(null)}
        />
      )}
      {alta && formulario && !esIni && (
        <FormularioAlta
          sustantivo={formulario.sustantivo} grupos={grupos} grupoInicial={alta.grupoId ?? grupoInicialId(tablero.categoria, grupos)}
          columnas={columnasDelFormulario(columnas).filter((c) => puede(u, "editar_valor", tablero, R, { columna: c }))}
          valoresIniciales={valoresDeAlta(tablero.categoria, columnas)} personas={personas} entorno={entorno}
          onCrear={async (d) => { await op({ op: "elemento.crear", grupoId: d.grupoId, nombre: d.nombre, valores: d.valores }); }}
          onCerrar={() => setAlta(null)}
        />
      )}

      {entregable && (
        <PasosEntregableModal
          nombre={entregable.nombre} onCerrar={() => setEntregable(null)}
          pasos={{ desarrollo: data.pasosEntregable ?? [], innovacion: data.pasosEntregableInnovacion ?? [], otro: data.pasosEntregableOtro ?? [] }}
          onAceptar={async (paquete) => {
            await op({ op: "entregable.pasos", elementoId: entregable.id, paquete });
            setAbiertos((s) => new Set(s).add(entregable.id)); // se ven sus pasos de una vez
          }}
        />
      )}
      {modal === "alertas" && (
        <AlertasModal
          alertas={listaAlertas} faltanCosto={listaFaltanCosto}
          revision={conRevision ? { revision: revision.data?.revision ?? null, error: revision.error, cargando: revisando || revision.cargando, onActualizar: () => { void revisarDeNuevo(); } } : null}
          onVer={(id) => { setModal(null); setDetalle(id); }}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === "software" && totales && (
        <CostosSoftwareModal
          lineas={data.costosSoftware ?? []} planElementos={totales.planElementos}
          onGuardar={async (lineas) => { await op({ op: "costos_software.guardar", lineas }); }}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === "informe" && <ReporteProyecto boardId={idBoardDeTablero(tablero)} onClose={() => setModal(null)} />}
      {modal === "excel" && (
        <ExportarExcelModal
          datos={{
            tablero, grupos: data.grupos, columnas: data.columnas, elementos: data.elementos,
            valorDe: (e, c) => valorDeCelda(calc, e, c),
            ctx: {
              nombrePersona: (id) => data.personas.find((p) => p.id === id)?.nombre,
              nombreElemento: (id) => Object.values(data.ligados).flatMap((l) => l.elementos).find((x) => x.id === id)?.nombre,
              nombreArchivo: (id) => data.archivos.find((a) => a.id === id)?.nombre,
            },
          }}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === "statusCard" && <StatusCardVentana boardId={idBoardDeTablero(tablero)} onClose={() => setModal(null)} />}
      {modal === "inicio" && (
        <FechaInicioModal
          actual={tablero.fechaInicio ?? null}
          onGuardar={async (fechaInicio) => { await op({ op: "tablero.fecha_inicio", fechaInicio }); }}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === "prioridad" && prioridadCarga.data && (
        <PrioridadModal
          actual={prioridadCarga.data.aMano} opciones={prioridadCarga.data.opciones}
          onGuardar={async (estrategiaId) => { await op({ op: "tablero.estrategia", estrategiaId }); await prioridadCarga.recargar(); }}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === "iniciativa" && tablero.desdeIniciativa && (
        <IniciativaModal tableroId={tablero.id} iniId={tablero.desdeIniciativa} onCerrar={() => setModal(null)} />
      )}
      {nuevaFecha && (() => {
        const e = porId.get(nuevaFecha.elementoId);
        const c = columnas.find((x) => x.id === nuevaFecha.columnaId);
        if (!e || !c) return null;
        const colLimite = columnas.find((x) => x.nivel === c.nivel && x.rol === "fecha_limite");
        // Sin el banner de error del tablero: el popup muestra el suyo.
        const accion = async (datos: Record<string, unknown>) => { await enviar(url, "POST", datos); await recargar(); };
        return (
          <SolicitudFechaModal
            elemento={[rutaDe(e), e.nombre].filter(Boolean).join(" › ")} valor={fechaValida(e.valores[c.id])}
            fechaLimite={colLimite ? fechaValida(valorDeCelda(calc, e, colLimite)) : null}
            solicitudes={solicitudesDeCelda(data.solicitudesFecha ?? [], e.id, c.id).historial} nombresRol={data.nombresRolAtraso ?? SIN_NOMBRES_ROL}
            puedeSolicitar={puede(u, "editar_valor", tablero, R, { columna: c, elemento: e })}
            onSolicitar={(d) => accion({ op: "nueva_fecha.solicitar", elementoId: e.id, columnaId: c.id, ...d })}
            onCancelar={(solicitudId) => accion({ op: "nueva_fecha.cancelar", solicitudId })}
            onResolver={(solicitudId, decision, motivo, comentario) => accion({ op: "nueva_fecha.resolver", solicitudId, decision, motivo, comentario })}
            onCerrar={() => setNuevaFecha(null)}
          />
        );
      })()}
      {elementoDetalle && (
        <DetalleFilaModal
          nombre={elementoDetalle.nombre} ruta={rutaDe(elementoDetalle)} elementoId={elementoDetalle.id}
          columnas={sinAlertas(columnasDe(columnas, elementoDetalle.parentId ? "sub" : "item", true))}
          valorDe={(c) => valorDeCelda(calc, elementoDetalle, c)} personas={personas} entorno={entorno}
          alertas={calc.alertas.get(elementoDetalle.id) ?? []} faltanCosto={calc.faltanCosto.get(elementoDetalle.id) ?? []}
          cronograma={conCostos ? calc.cronogramas.get(elementoDetalle.id) ?? null : null}
          subelementos={elementoDetalle.parentId ? 0 : subsPorPadre.get(elementoDetalle.id)?.length ?? 0}
          atraso={atrasoDe(elementoDetalle)}
          onEditar={() => { setDetalle(null); setPanel(elementoDetalle.id); }}
          onCerrar={() => setDetalle(null)}
        />
      )}
      {avisoCarga && carga && (() => {
        const e = porId.get(avisoCarga.elementoId);
        const c = columnas.find((x) => x.id === avisoCarga.columnaId);
        return (
          <AvisoCarga
            aviso={avisoCarga} personas={personas} hoy={hoyLocal()}
            conteo={conteoPorPersona(carga, avisoCarga.periodo, hoyLocal(), avisoCarga.elementoId)}
            puedeCambiar={!!e && !!c && editableCelda(e, c)}
            onReemplazar={(de, a) => reemplazarResponsable(avisoCarga, de, a)}
            onCerrar={() => setAvisoCarga(null)}
          />
        );
      })()}
      {modal === "actualizar" && <ActualizarPlantillaModal url={url} onActualizado={recargar} onCerrar={() => setModal(null)} />}
      {modal === "roles" && <ReasignarRolesModal url={url} personas={personas} onHecho={recargar} onCerrar={() => setModal(null)} />}
      {modal === "plantilla" && (
        <GuardarPlantillaModal
          nombreInicial={tablero.nombre}
          onGuardar={async (d) => { await enviar(url, "POST", { op: "tablero.guardar_plantilla", ...d }); }}
          onCerrar={() => setModal(null)}
        />
      )}

      {elementoPanel && (
        <ElementoPanel
          tableroId={tablero.id} elemento={elementoPanel} columnas={columnas} personas={personas}
          puedeEditar={puede(u, "editar_valor", tablero, R, { elemento: elementoPanel })} esAdmin={u.esAdmin}
          onCambio={() => { void recargar(); }}
          onCerrar={() => setPanel(null)}
        />
      )}
    </div>
  );
}
