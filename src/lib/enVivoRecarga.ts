// src/lib/enVivoRecarga.ts
// Avisos en vivo: CUÁNDO vuelve a pedir sus datos una pantalla a la que le tocó un aviso. Sin I/O propio (el entorno
// —relojes, pestaña visible, guardados en curso— se inyecta), para poder probarlo sin navegador. El que lo usa en React
// es useRecargaEnVivo (components/EnVivo.tsx).
//
// Reglas:
// - Avisos seguidos cuentan como uno: se espera `esperaMs` desde el último, pero nunca más de `esperaMaxMs` desde el primero.
// - Pestaña oculta: no se pide nada; se pide una vez al volver a verla.
// - Con un guardado en curso en esta pestaña no se pide (lo que llegue podría pisar lo que el usuario acaba de cambiar):
//   se espera a que termine. Si un guardado EMPIEZA mientras la lectura va en camino, lo leído se descarta y se vuelve a pedir.
// - Una lectura a la vez; un aviso que llega mientras va una se atiende al terminar.
// - Freno: como mucho MAX_POR_MINUTO lecturas por minuto (un ciclo o una ráfaga no tumban al servidor; `maxPorMinuto`).
// - Si la lectura falla se queda lo que se ve y se reintenta un par de veces; luego, hasta el próximo aviso.

export interface EntornoRecarga {
  ahora(): number;
  /** setTimeout con cancelación. */
  programar(f: () => void, ms: number): () => void;
  visible(): boolean;
  /** Llama `f` una vez cuando la pestaña vuelva a verse. Devuelve con qué cancelarlo. */
  alVerse(f: () => void): () => void;
  /** ¿Hay guardados en curso en esta pestaña? */
  guardando(): boolean;
  /** Contador que sube cada vez que EMPIEZA un guardado en esta pestaña. */
  guardadosIniciados(): number;
  /** Llama `f` una vez cuando ya no quede ningún guardado en curso. Devuelve con qué cancelarlo. */
  alTerminarGuardados(f: () => void): () => void;
}

export interface OpcionesRecarga<T> {
  /** Pide los datos (en silencio: sin barra de carga ni pantalla de «Cargando…»). */
  cargar(): Promise<T>;
  /** Pone los datos en pantalla. Devolver `false` = no se pudieron usar (algo local cambió): se vuelven a pedir. */
  aplicar(datos: T): void | false;
  esperaMs?: number;
  esperaMaxMs?: number;
  /** El freno (MAX_POR_MINUTO por omisión). El dashboard, que es caro de leer, usa menos. */
  maxPorMinuto?: number;
}

export interface Recargador {
  /** Llegó un aviso que le toca. */
  avisar(): void;
  detener(): void;
}

export const ESPERA_MS = 600;
export const ESPERA_MAX_MS = 3_000;
export const MAX_POR_MINUTO = 12;
export const REINTENTO_MS = 15_000;
export const MAX_REINTENTOS = 2;
const MINUTO = 60_000;

export function crearRecargador<T>(o: OpcionesRecarga<T>, e: EntornoRecarga): Recargador {
  const esperaMs = o.esperaMs ?? ESPERA_MS;
  const esperaMaxMs = Math.max(o.esperaMaxMs ?? ESPERA_MAX_MS, esperaMs);
  const maxPorMinuto = Math.max(1, o.maxPorMinuto ?? MAX_POR_MINUTO);
  let pendiente = false;
  let primerAviso: number | null = null;
  let enCurso = false;
  let detenido = false;
  let fallos = 0;
  let corridas: number[] = [];
  let cancelarReloj: (() => void) | null = null;
  let cancelarVista: (() => void) | null = null;
  let cancelarGuardados: (() => void) | null = null;

  const limpiarReloj = () => { cancelarReloj?.(); cancelarReloj = null; };

  /** Cuánto falta para poder correr sin pasar el freno (0 = ya). */
  function freno(): number {
    const ahora = e.ahora();
    corridas = corridas.filter((t) => ahora - t < MINUTO);
    return corridas.length >= maxPorMinuto ? corridas[corridas.length - maxPorMinuto] + MINUTO - ahora : 0;
  }

  function programar(minimoMs = 0) {
    limpiarReloj();
    if (detenido || !pendiente || enCurso) return;
    if (!e.visible()) {
      cancelarVista ??= e.alVerse(() => { cancelarVista = null; programar(); });
      return;
    }
    const ahora = e.ahora();
    const tope = Math.max(0, (primerAviso ?? ahora) + esperaMaxMs - ahora);
    const espera = Math.max(Math.min(esperaMs, tope), freno(), minimoMs);
    cancelarReloj = e.programar(correr, espera);
  }

  function correr() {
    cancelarReloj = null;
    if (detenido || !pendiente || enCurso) return;
    if (!e.visible()) { programar(); return; }
    if (e.guardando()) {
      cancelarGuardados ??= e.alTerminarGuardados(() => { cancelarGuardados = null; programar(); });
      return;
    }
    pendiente = false;
    primerAviso = null;
    enCurso = true;
    corridas.push(e.ahora());
    const guardadosAntes = e.guardadosIniciados();
    let reintentoMs = 0;
    o.cargar()
      .then((datos) => {
        if (detenido) return;
        fallos = 0;
        // Un guardado de esta pestaña empezó mientras se leía: lo leído puede no traerlo y pisaría lo que ya se ve.
        if (e.guardadosIniciados() !== guardadosAntes || e.guardando() || o.aplicar(datos) === false) {
          pendiente = true;
          primerAviso ??= e.ahora();
        }
      })
      .catch(() => {
        if (detenido) return;
        fallos += 1;
        if (fallos <= MAX_REINTENTOS) {
          pendiente = true;
          primerAviso = null;
          reintentoMs = REINTENTO_MS;
        }
      })
      .finally(() => {
        enCurso = false;
        if (!detenido && pendiente) programar(reintentoMs);
      });
  }

  return {
    avisar() {
      if (detenido) return;
      pendiente = true;
      primerAviso ??= e.ahora();
      programar();
    },
    detener() {
      detenido = true;
      limpiarReloj();
      cancelarVista?.(); cancelarVista = null;
      cancelarGuardados?.(); cancelarGuardados = null;
    },
  };
}

/**
 * Para que varias pantallas compartan una lectura cara (el dashboard): hasta qué tan atrás (ms) pudo EMPEZAR la lectura del
 * servidor que se le sirva a esta recarga. Lo que esta pestaña tiene que ver ya estaba guardado cuando le llegó su último aviso
 * o cuando terminó su último guardado (el aviso de un cambio propio puede llegar después), así que una lectura que empezó
 * después ya lo trae. Lo que tarda la petición en llegar al servidor solo achica la ventana. Sin avisos todavía: 0 (ninguna).
 */
/** Hasta esta edad la copia del dashboard que sirve el servidor cuenta como al día (su `frescoMs` en lib/fuentes.ts). */
export const COPIA_AL_DIA_MS = 60_000;

/** Al abrir la app: ¿la copia del dashboard que llegó (leída en `leidaEn`) es tan vieja que hay que volver a leer en silencio? */
export function copiaPorRenovar(leidaEn: number, ahora: number): boolean {
  return Number.isFinite(leidaEn) && ahora - leidaEn > COPIA_AL_DIA_MS;
}

export function msParaUnirse(ahora: number, ultimoAviso: number, ultimoGuardado: number): number {
  if (!ultimoAviso) return 0;
  return Math.max(0, ahora - Math.max(ultimoAviso, ultimoGuardado));
}
