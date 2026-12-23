"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { useMe } from "@/context/PermissionsContext";
import { authedFetch, type ActividadPeticion } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import { escucharCambios, escucharReconexion } from "@/lib/enVivo";
import { TABLAS_DASHBOARD } from "@/lib/enVivoTablas";
import { copiaPorRenovar, msParaUnirse } from "@/lib/enVivoRecarga";
import { leerActividad } from "@/lib/actividad";
import { esCuentaEnEspera, esRolSponsor } from "@/lib/permissions";
import { projProcess } from "@/lib/proj";
import { buildDashboardData } from "@/lib/dashboardData";
import type { ClaseAsignable } from "@/lib/claseProyecto";
import { aplicarOnHold, conMotivoOnHold, conOnHold, enOnHold, type EnOnHold, type OnHoldTipo } from "@/lib/onHold";
import { nombreDeEmail, scopeToSponsor } from "@/lib/sponsorScope";
import { conRespuestaCkuInvalidada, sinEncuestaCku } from "@/lib/surveyCku";
import type { BoardRefreshResponse } from "@/app/api/dashboard/board/[boardId]/route";
import type { AtrasoReparto, AttributionKind, DashboardData, DashboardRaw, DelayResponsible } from "@/types";

interface DataContextValue {
  /** Lo que ven las páginas y miden TODAS las métricas. Para un usuario con rol "Sponsor" ya
   *  viene recortado a lo ligado a su nombre (ver lib/sponsorScope); para los demás roles es el
   *  dashboard completo. Sin lo que está en On Hold (ver lib/onHold): ni sus Proyectos ni sus
   *  PML cuentan en ninguna métrica. */
  data: DashboardData | null;
  /** Igual que `data` pero CON los Proyectos y PML en On Hold. Solo para las pantallas que
   *  tienen que mostrarlos (Proyectos, PML) — nunca para calcular una métrica. */
  dataTodo: DashboardData | null;
  /** Igual que `data` (sin lo que está en On Hold) pero SIN el recorte del rol Sponsor: todo el
   *  portafolio. Solo para las pantallas que un Sponsor debe ver completas (Players). Para los demás
   *  roles es el mismo objeto que `data`. */
  dataCompleto: DashboardData | null;
  /** Los Proyectos (boards) y PML en On Hold, listos para mostrar. */
  enPausa: EnOnHold;
  /** Presente cuando `data` está recortado: de quién es el alcance (nombre null = su correo no
   *  está en el Directorio RH y por eso no se le muestra nada). null = sin recorte. */
  alcance: { rol: "Sponsor"; nombre: string | null } | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Refresca UN SOLO board de Proyectos (carril rápido, no toca Iniciativas/
   *  PML/RH/Estrategia/calendario ni los demás boards). Lanza si falla — el
   *  caller decide cómo mostrarlo. */
  refreshBoard: (boardId: string) => Promise<void>;
  /** ids de boards con un refresco en curso — para deshabilitar su botón. */
  refreshingBoards: Set<string>;
  /** Actualiza localmente (optimista) el responsable de una atribución (atraso o
   *  reproceso). responsible null → quita la asignación. La persistencia la hace el caller. */
  setAttribution: (kind: AttributionKind, itemId: string, responsible: DelayResponsible | null) => void;
  setMetodologiaCalif: (phaseKey: string, score: number | null, comentario?: string) => void;
  /** Actualiza localmente (optimista) el reparto de días / motivo de un atraso
   *  (tabla Atrasos). reparto vacío + motivo vacío → quita el detalle. La
   *  persistencia la hace el caller. */
  setAtrasoDetalle: (itemId: string, patch: { reparto?: AtrasoReparto[]; motivo?: string }) => void;
  /** Actualiza localmente (optimista) el Alcance de un proyecto (Status Card).
   *  alcance vacío → quita el detalle. La persistencia la hace el caller. */
  setBoardAlcance: (boardId: string, alcance: string) => void;
  /** Pone o quita (optimista) un Proyecto o PML de On Hold, con su motivo. La persistencia la
   *  hace el caller vía POST /api/on-hold (ver OnHoldButton). */
  setOnHold: (tipo: OnHoldTipo, id: string, activo: boolean, motivo?: string, by?: string) => void;
  /** Cambia (optimista) el motivo de algo que ya está en On Hold. La persistencia la hace el
   *  caller vía PATCH /api/on-hold. */
  setMotivoOnHold: (tipo: OnHoldTipo, id: string, motivo: string) => void;
  /** Asigna (optimista) la Clase A/B/C de un Proyecto (id de board) o PML (id del item). La
   *  persistencia la hace el caller vía POST /api/clasificacion (ver ClasificacionTab). */
  setClase: (id: string, clase: ClaseAsignable, by?: string) => void;
  /** Asigna (optimista) la Clase de una Iniciativa APROBADA (pestaña Aprobadas): su Status pasa a PM "A"/"B"/"C". La persistencia la hace
   *  el caller vía POST /api/iniciativas/clase. */
  setClaseIni: (iniId: string, clase: ClaseAsignable) => void;
  /** Quita (local) las respuestas de una encuesta NPS de CKU que se eliminó, sin volver a pedir todo el dashboard. */
  quitarEncuestaCku: (token: string) => void;
  /** Marca (local) una respuesta de una encuesta NPS de CKU como invalidada o la devuelve a las métricas. */
  marcarRespuestaCku: (token: string, email: string, invalidated: boolean) => void;
  /** Una pantalla que muestra el dashboard está abierta (ver useDashboardEnVivo). Devuelve con qué quitarla. */
  registrarVista: () => () => void;
}

/** Lee el dashboard y lo arma. `conCopia`: acepta la copia del servidor (al abrir la app); si no, lo último (?fresco=1).
 *  `unirseMs` (la recarga en vivo): al servidor le sirve una lectura que empezó hace a lo más esto (ver /api/dashboard). */
async function leerDashboard(conCopia: boolean, actividad?: ActividadPeticion, unirseMs = 0): Promise<DashboardData> {
  const url = conCopia ? "/api/dashboard" : `/api/dashboard?fresco=1${unirseMs > 0 ? `&unirse=${Math.floor(unirseMs)}` : ""}`;
  // authedFetch adjunta el token de la sesión y avisa de la carga (barra de progreso de arriba), salvo la silenciosa.
  const res = await authedFetch(url, { actividad });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  const raw = (await res.json()) as DashboardRaw;
  // Procesamiento en cliente (zona horaria del usuario) — misma función que usa el cron del histórico semanal server-side
  // (dashboardData.ts).
  return buildDashboardData(raw);
}

// En vivo: leer el dashboard cuesta 3–4 s en el servidor y ~4 MB, así que los avisos se juntan más que en las demás
// pantallas y hay menos recargas por minuto.
const EN_VIVO_DASHBOARD = { esperaMs: 2_000, esperaMaxMs: 8_000, maxPorMinuto: 4 } as const;

const DataContext = createContext<DataContextValue | undefined>(undefined);

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { me } = useMe();
  // Estado COMPLETO: todas las mutaciones optimistas y los refrescos trabajan sobre él.
  const [fullData, setFullData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  // Orden entre lecturas: cada lectura completa toma un turno al empezar y solo se pone si es más nueva que la última puesta
  // (una vieja que llegue tarde no pisa a otra más nueva). `versionLocal` sube con cada cambio local (las actualizaciones
  // optimistas, el refresco de un board): una recarga en vivo que empezó antes ya no se pone (traería lo de antes) y se repite.
  const turno = useRef(0);
  const puesto = useRef(0);
  const versionLocal = useRef(0);
  const setData = useCallback((cambio: SetStateAction<DashboardData | null>) => {
    versionLocal.current += 1;
    setFullData(cambio);
  }, []);

  // Rol "Sponsor": solo ve lo ligado a su nombre, que se saca de su correo (Directorio RH).
  const alcance = useMemo<DataContextValue["alcance"]>(
    () => (fullData && esRolSponsor(me?.roleName)
      ? { rol: "Sponsor", nombre: nombreDeEmail(fullData.directorio, me?.email ?? "") }
      : null),
    [fullData, me?.roleName, me?.email],
  );
  const dataTodo = useMemo(
    () => (fullData && alcance ? scopeToSponsor(fullData, alcance.nombre) : fullData),
    [fullData, alcance],
  );
  // Lo que miden las métricas: sin lo que está en On Hold.
  const data = useMemo(() => (dataTodo ? aplicarOnHold(dataTodo) : null), [dataTodo]);
  const dataCompleto = useMemo(() => (alcance ? (fullData ? aplicarOnHold(fullData) : null) : data), [alcance, fullData, data]);
  const enPausa = useMemo(() => (dataTodo ? enOnHold(dataTodo) : { proyectos: [], pml: [] }), [dataTodo]);
  const [error, setError] = useState<string | null>(null);
  const fetchedOnce = useRef(false);

  // Avisos en vivo de tablas del dashboard (de esta pestaña o de otras) y hasta cuál ya está al día lo que se ve: con
  // `avisos > alDiaHasta` el dashboard quedó pendiente (llegaron avisos sin ninguna pantalla suya abierta) y se recarga al
  // abrir una. Ver useDashboardEnVivo.
  const avisos = useRef(0);
  const alDiaHasta = useRef(0);
  // Cuándo llegó el último de esos avisos (o volvió la conexión): lo avisado ya estaba guardado en ese momento.
  const ultimoAviso = useRef(0);

  // Al abrir la app se acepta la copia del servidor (de hasta 15 min, que se renueva sola; ver fetchDashboardRaw): carga al
  // instante. Todo lo demás — «Actualizar», la recarga tras guardar algo — pide ?fresco=1 y ve lo último.
  const cargar = useCallback(async (conCopia: boolean) => {
    const t = ++turno.current;
    const avisosAntes = avisos.current;
    const inicio = Date.now();
    setLoading(true);
    setError(null);
    try {
      const datos = await leerDashboard(conCopia);
      if (t > puesto.current) {
        puesto.current = t;
        setFullData(datos);
        if (!conCopia) alDiaHasta.current = Math.max(alDiaHasta.current, avisosAntes);
        else if (copiaPorRenovar(datos.fetchedAt.getTime(), Date.now())) {
          // Al abrir la app llegó una copia del servidor de más de 1 min: puede no traer lo último. Queda pendiente, como si
          // hubiera llegado un aviso al empezar esta lectura, y se lee en silencio en cuanto haya abierta una pantalla del
          // dashboard (ver «En vivo» abajo). El servidor ya está renovando esa copia en segundo plano y la lectura se une a
          // esa renovación (msParaUnirse), así que casi no cuesta una lectura de más.
          avisos.current += 1;
          ultimoAviso.current = Math.max(ultimoAviso.current, inicio);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar datos");
    } finally {
      setLoading(false);
    }
  }, []);
  const refresh = useCallback(() => cargar(false), [cargar]);

  const [refreshingBoards, setRefreshingBoards] = useState<Set<string>>(new Set());

  // Refresca UN SOLO board: 1 fetch a /api/dashboard/board/[id] (Monday +
  // Supabase, resincroniza solo sus baselines) y mergea el resultado en
  // `data.proj`/`data.projBoards`/`data.projItemBaselines`. Todo lo demás
  // (Iniciativas, PML, calendario, NPS, otros boards) queda intacto — las
  // páginas ya son funciones puras de `data`, así que Control Tower, el
  // scoreboard y el Resumen Ejecutivo se recalculan solos al re-renderizar.
  const refreshBoard = useCallback(async (boardId: string) => {
    setRefreshingBoards((s) => new Set(s).add(boardId));
    const turnoAlEmpezar = turno.current;
    try {
      const res = await authedFetch(`/api/dashboard/board/${boardId}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const body = (await res.json()) as BoardRefreshResponse;
      const items = projProcess(body.projRaw.name, body.projRaw.id, body.projRaw.items_page.items);

      // Si mientras tanto se puso una lectura completa que empezó después, ya trae este board más nuevo.
      if (puesto.current > turnoAlEmpezar) return;
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          proj: [...prev.proj.filter((p) => p.boardId !== boardId), ...items],
          projBoards: prev.projBoards.map((b) => (b.id === boardId ? body.projBoard : b)),
          projItemBaselines: { ...prev.projItemBaselines, ...body.projItemBaselines },
        };
      });
    } finally {
      setRefreshingBoards((s) => { const n = new Set(s); n.delete(boardId); return n; });
    }
  }, [setData]);

  // Actualización optimista del responsable (atraso o reproceso); evita un refetch completo.
  const setAttribution = useCallback((kind: AttributionKind, itemId: string, responsible: DelayResponsible | null) => {
    const field = ({
      delay: "delayAttributions", reproceso: "reprocesoAttributions",
      "delay-cku": "ckuDelayAttributions", "reproceso-cku": "ckuReprocesoAttributions",
    } as const)[kind];
    setData((prev) => {
      if (!prev) return prev;
      const map = { ...prev[field] };
      if (responsible) map[itemId] = { responsible, at: new Date().toISOString() };
      else delete map[itemId];
      return { ...prev, [field]: map };
    });
  }, [setData]);

  // Actualización optimista de la nota de Metodología VALOR de una fase (y,
  // opcionalmente, su explicación); evita un refetch completo. Sin `comentario`
  // explícito, conserva el que ya hubiera (igual que hace el POST en el server).
  const setMetodologiaCalif = useCallback((phaseKey: string, score: number | null, comentario?: string) => {
    setData((prev) => {
      if (!prev) return prev;
      const map = { ...prev.metodologiaCalifs };
      if (score == null) delete map[phaseKey];
      else map[phaseKey] = { score, at: new Date().toISOString(), comentario: comentario ?? map[phaseKey]?.comentario };
      return { ...prev, metodologiaCalifs: map };
    });
  }, [setData]);

  // Actualización optimista del detalle de un atraso (tabla Atrasos); evita un refetch completo.
  const setAtrasoDetalle = useCallback((itemId: string, patch: { reparto?: AtrasoReparto[]; motivo?: string }) => {
    setData((prev) => {
      if (!prev) return prev;
      const map = { ...prev.atrasoDetalles };
      const cur = map[itemId] ?? {};
      const reparto = patch.reparto ?? cur.reparto ?? [];
      const motivo = patch.motivo ?? cur.motivo ?? "";
      if (reparto.length === 0 && !motivo) delete map[itemId];
      else map[itemId] = { reparto, motivo, at: new Date().toISOString() }; // suelta `responsable` legacy
      return { ...prev, atrasoDetalles: map };
    });
  }, [setData]);

  // Actualización optimista del Alcance de un proyecto (Status Card); evita un refetch completo.
  const setBoardAlcance = useCallback((boardId: string, alcance: string) => {
    setData((prev) => {
      if (!prev) return prev;
      const map = { ...prev.boardAlcance };
      if (!alcance) delete map[boardId];
      else map[boardId] = { alcance, at: new Date().toISOString() };
      return { ...prev, boardAlcance: map };
    });
  }, [setData]);

  // Actualización optimista de On Hold; evita un refetch completo. Todas las métricas se
  // recalculan solas porque `data` se vuelve a derivar de `fullData`.
  const setOnHold = useCallback((tipo: OnHoldTipo, id: string, activo: boolean, motivo = "", by = "") => {
    setData((prev) => {
      if (!prev) return prev;
      return { ...prev, onHold: conOnHold(prev.onHold, tipo, id, activo, { by, at: new Date().toISOString(), motivo }) };
    });
  }, [setData]);

  const setMotivoOnHold = useCallback((tipo: OnHoldTipo, id: string, motivo: string) => {
    setData((prev) => (prev ? { ...prev, onHold: conMotivoOnHold(prev.onHold, tipo, id, motivo) } : prev));
  }, [setData]);

  // Actualización optimista de la Clase de un Proyecto o PML; evita un refetch completo.
  const setClase = useCallback((id: string, clase: ClaseAsignable, by = "") => {
    setData((prev) => (prev ? { ...prev, clases: { ...prev.clases, [id]: { clase, by, at: new Date().toISOString() } } } : prev));
  }, [setData]);

  const setClaseIni = useCallback((iniId: string, clase: ClaseAsignable) => {
    setData((prev) => (prev ? { ...prev, ini: prev.ini.map((i) => (i.id === iniId ? { ...i, clase, status: `PM "${clase}"` } : i)) } : prev));
  }, [setData]);

  // Encuestas NPS de CKU (/encuestas): eliminar una o invalidar una respuesta solo toca sus NpsRecord; evita el refetch
  // completo (que tapa la pantalla con el loader mientras vuelve a leer Monday).
  const quitarEncuestaCku = useCallback((token: string) => {
    setData((prev) => (prev ? { ...prev, npsRecords: sinEncuestaCku(prev.npsRecords, token) } : prev));
  }, [setData]);
  const marcarRespuestaCku = useCallback((token: string, email: string, invalidated: boolean) => {
    setData((prev) => (prev ? { ...prev, npsRecords: conRespuestaCkuInvalidada(prev.npsRecords, token, email, invalidated) } : prev));
  }, [setData]);

  // Carga inicial una sola vez, en cuanto hay sesión: arranca JUNTO con /api/me en vez de esperarlo (ahorra una vuelta
  // completa al servidor al entrar). Si al llegar el perfil resulta que la cuenta no puede ver datos (en espera o con
  // contraseña temporal pendiente), no se pide; si ya se había pedido, el layout muestra su pantalla y el 403 no se ve.
  // Después se mantienen al día solos mientras haya abierta una pantalla que los muestre (ver abajo, «En vivo»); también con
  // el botón "Actualizar" del Topbar.
  const puedeCargar = !!user && !(me && (esCuentaEnEspera(me) || me.mustChangePassword));
  useEffect(() => {
    if (puedeCargar && !fetchedOnce.current) {
      fetchedOnce.current = true;
      void cargar(true);
    }
    // Al cerrar sesión, limpia los datos y permite recargar al volver a entrar.
    if (!user) {
      fetchedOnce.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpieza al cambiar el estado de sesión (sistema externo)
      setFullData(null);
    }
  }, [user, puedeCargar, cargar]);

  // ── En vivo ──────────────────────────────────────────────────────────────
  // Cuando otro usuario cambia algo que entra al dashboard (un tablero, una atribución, On Hold, una encuesta…), la base avisa
  // (lib/enVivo.ts) y se vuelve a leer en silencio, sin el «Cargando…» ni la pantalla atenuada. Solo mientras haya abierta una
  // pantalla que lo muestre (useDashboardEnVivo): con ninguna, el aviso solo lo deja pendiente y se lee al abrir una. Los
  // cambios de esta misma pestaña no recargan lo que se ve (la pantalla que los hizo ya los puso), pero sí lo dejan pendiente.
  const [vistas, setVistas] = useState(0);
  const registrarVista = useCallback(() => {
    setVistas((n) => n + 1);
    let quitada = false;
    return () => {
      if (quitada) return;
      quitada = true;
      setVistas((n) => n - 1);
    };
  }, []);
  const enVista = vistas > 0 && puedeCargar && !!fullData;

  useEffect(() => {
    if (!puedeCargar) return;
    const anotar = () => { avisos.current += 1; ultimoAviso.current = Date.now(); };
    const dejarCambios = escucharCambios((c) => { if (TABLAS_DASHBOARD.has(c.tabla)) anotar(); });
    const dejarReconexion = escucharReconexion(anotar); // pudieron perderse avisos
    return () => { dejarCambios(); dejarReconexion(); };
  }, [puedeCargar]);

  const { avisar } = useRecargaEnVivo<{ t: number; version: number; avisosAntes: number; datos: DashboardData }>({
    url: enVista ? "/api/dashboard" : null,
    cargar: async () => {
      const t = ++turno.current;
      const version = versionLocal.current;
      const avisosAntes = avisos.current;
      // Le sirve una lectura del servidor que empezó después de lo último que esta pestaña vio guardado (su último aviso y el
      // fin de su último guardado): así las pantallas abiertas de todos comparten una lectura en vez de una cada una.
      const unirse = msParaUnirse(Date.now(), ultimoAviso.current, leerActividad().ultimoGuardado?.at ?? 0);
      return { t, version, avisosAntes, datos: await leerDashboard(false, "silenciosa", unirse) };
    },
    aplicar: ({ t, version, avisosAntes, datos }) => {
      // Un cambio local mientras se leía: lo leído podría no traerlo y lo borraría de la pantalla. Se vuelve a leer.
      if (version !== versionLocal.current) return false;
      // Ya se puso una lectura que empezó después (p. ej. «Actualizar»): trae esto y más.
      if (t <= puesto.current) return;
      puesto.current = t;
      setFullData(datos);
      setError(null);
      alDiaHasta.current = Math.max(alDiaHasta.current, avisosAntes);
    },
    ...EN_VIVO_DASHBOARD,
  });

  // Se abrió una pantalla del dashboard y quedó pendiente (avisos que llegaron sin ninguna abierta): a ponerse al día.
  useEffect(() => {
    if (enVista && avisos.current > alDiaHasta.current) avisar();
  }, [enVista, avisar]);

  // Un solo objeto mientras nada cambie: si el proveedor se vuelve a pintar por otra razón (p. ej. se renovó el perfil), las
  // pantallas que leen useData() no se recalculan de gusto.
  const valor = useMemo<DataContextValue>(() => ({
    data, dataTodo, dataCompleto, enPausa, alcance, loading, error, refresh, refreshBoard, refreshingBoards, setAttribution,
    setMetodologiaCalif, setAtrasoDetalle, setBoardAlcance, setOnHold, setMotivoOnHold, setClase, setClaseIni, quitarEncuestaCku, marcarRespuestaCku,
    registrarVista,
  }), [
    data, dataTodo, dataCompleto, enPausa, alcance, loading, error, refresh, refreshBoard, refreshingBoards, setAttribution,
    setMetodologiaCalif, setAtrasoDetalle, setBoardAlcance, setOnHold, setMotivoOnHold, setClase, setClaseIni, quitarEncuestaCku, marcarRespuestaCku,
    registrarVista,
  ]);

  return <DataContext.Provider value={valor}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData debe usarse dentro de <DataProvider>");
  return ctx;
}

/** Lo llama cada pantalla que muestra el dashboard (Control Tower, Players, Prioridades…): mientras haya una abierta, el
 *  dashboard se mantiene al día con los avisos en vivo. Las demás pantallas no lo recargan (leerlo cuesta 3–4 s). */
export function useDashboardEnVivo(): void {
  const { registrarVista } = useData();
  useEffect(() => registrarVista(), [registrarVista]);
}
