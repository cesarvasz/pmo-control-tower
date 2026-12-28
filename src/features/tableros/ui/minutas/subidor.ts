// Sube las partes de una grabación hecha en la app (2026-12-28) mientras la reunión sigue: crea la minuta, sube cada parte en
// orden (URL firmada → Storage → confirmar; el servidor la transcribe en ese momento) y, cuando se pide, la termina para que
// se arme la minuta. Si falla la red o el servidor, reintenta solo (a los 2 s, 4 s, 8 s… hasta cada 30 s, y en cuanto vuelve
// la conexión); lo que reintentar no arregla (la grabación se borró o se terminó en otro lado, sin permiso) lo detiene y lo dice.
// Las partes esperan en la memoria del navegador: si se cierra la app antes de subirlas, se pierden (no se guardan en el teléfono).
// Sin React ni APIs del navegador (recibe cómo pedir y cómo subir): se prueba con Vitest (subidor.test.ts).

import type { ParticipanteMinuta } from "../../dominio/minutas";

export interface ParteParaSubir {
  numero: number;
  blob: Blob;
  /** El formato que grabó el navegador (con sus códecs). */
  tipo: string;
  inicioSeg: number;
  duracionSeg: number;
}

export type EstadoParteSubida = "esperando" | "subiendo" | "subida" | "fallo";

export interface ParteEnCola {
  numero: number;
  tamano: number;
  inicioSeg: number;
  duracionSeg: number;
  estado: EstadoParteSubida;
  error: string | null;
}

export interface EstadoSubidor {
  /** La minuta ya existe en el servidor. */
  creada: boolean;
  partes: ParteEnCola[];
  /** Reintentando por algo pasajero (sin conexión, servidor ocupado): el motivo. */
  reintentando: string | null;
  /** Se detuvo y ya no sube nada: el motivo. */
  detenido: string | null;
  /** Se pidió terminar: espera a que suban las partes. */
  terminando: boolean;
  /** El servidor no aceptó los datos al terminar (p. ej. la fecha): se corrigen y se vuelve a pedir. */
  errorAlTerminar: string | null;
  /** El servidor ya la recibió: la minuta se está armando. */
  terminada: boolean;
}

export class ErrorPeticion extends Error {
  constructor(message: string, readonly status: number, readonly deStorage = false) {
    super(message);
    this.name = "ErrorPeticion";
  }
}

export interface Conexion {
  /** POST a la ruta de minutas del tablero. Lanza ErrorPeticion (status 0 = no hubo respuesta). */
  enviar<T>(datos: Record<string, unknown>): Promise<T>;
  /** Sube el audio a Storage con la URL firmada. Lanza ErrorPeticion con deStorage. */
  subir(ruta: string, token: string, blob: Blob, tipo: string): Promise<void>;
}

export interface DatosMinuta { titulo: string; fechaReunion: string; participantes: ParticipanteMinuta[] }

/** Se arregla solo (se reintenta): sin respuesta, sesión por renovar, límite de uso, servidor caído u ocupado. */
export const esPasajero = (status: number) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;

/** La espera antes del reintento n (1, 2, 3…): 2 s, 4 s, 8 s, 16 s y luego cada 30 s. */
export const esperaDeIntento = (n: number) => Math.min(30_000, 2000 * 2 ** Math.max(0, n - 1));

/** Duerme `ms` o hasta que lo despierten (volvió la conexión). */
export type Dormir = (ms: number, alDespertar: (despertar: () => void) => void) => Promise<void>;

const dormirConReloj: Dormir = (ms, alDespertar) => new Promise<void>((listo) => {
  const t = setTimeout(listo, ms);
  alDespertar(() => { clearTimeout(t); listo(); });
});

interface ParteInterna extends ParteEnCola { tipo: string; blob: Blob | null }

type Paso = { que: "crear" } | { que: "parte"; parte: ParteInterna } | { que: "terminar"; datos: DatosMinuta };

export class SubidorDeGrabacion {
  private readonly partes: ParteInterna[] = [];
  private creada = false;
  private pedido: DatosMinuta | null = null;
  private errorAlTerminar: string | null = null;
  private terminada = false;
  private reintentando: string | null = null;
  private detenido: string | null = null;
  private fallos = 0;
  private despertar: (() => void) | null = null;
  private vuelta: Promise<void> | null = null;

  constructor(
    /** Lo pone el navegador: así un reintento de «crear» no crea otra minuta. */
    readonly minutaId: string,
    private readonly inicio: { fechaReunion: string; titulo?: string },
    private readonly conexion: Conexion,
    private readonly alCambiar: (e: EstadoSubidor) => void,
    private readonly dormir: Dormir = dormirConReloj,
  ) {}

  /** Crea la minuta en el servidor (y sube lo que vaya llegando). */
  arrancar(): void {
    this.correr();
  }

  agregar(p: ParteParaSubir): void {
    if (this.detenido || this.terminada) return;
    this.partes.push({
      numero: p.numero, tipo: p.tipo, blob: p.blob, tamano: p.blob.size, inicioSeg: p.inicioSeg, duracionSeg: p.duracionSeg,
      estado: "esperando", error: null,
    });
    this.avisar();
    this.correr();
  }

  /** Pide terminar: cuando hayan subido todas las partes, el servidor arma la minuta. */
  terminar(datos: DatosMinuta): void {
    if (this.detenido || this.terminada) return;
    this.pedido = datos;
    this.errorAlTerminar = null;
    this.avisar();
    this.reintentarYa();
    this.correr();
  }

  /** Volvió la conexión (o el usuario tiene prisa): el reintento que esperaba sale ya. */
  reintentarYa(): void {
    const d = this.despertar;
    this.despertar = null;
    d?.();
  }

  /** Deja de subir (al descartar la grabación) y espera a que acabe lo que estaba a medias. */
  async detener(motivo: string): Promise<void> {
    if (!this.detenido) this.detenido = motivo;
    this.reintentarYa();
    this.avisar();
    await this.quieto();
  }

  /** Espera a que no quede nada corriendo. */
  async quieto(): Promise<void> {
    while (this.vuelta) await this.vuelta;
  }

  /** Falta subir algo o terminarla (para avisar antes de cerrar la página). */
  get pendiente(): boolean {
    if (this.detenido || this.terminada) return false;
    return !this.creada || !!this.pedido || this.partes.some((p) => p.estado === "esperando" || p.estado === "subiendo");
  }

  get subidas(): number {
    return this.partes.filter((p) => p.estado === "subida").length;
  }

  estado(): EstadoSubidor {
    return {
      creada: this.creada, reintentando: this.reintentando, detenido: this.detenido, terminando: !!this.pedido,
      errorAlTerminar: this.errorAlTerminar, terminada: this.terminada,
      partes: this.partes.map(({ numero, tamano, inicioSeg, duracionSeg, estado, error }) => ({ numero, tamano, inicioSeg, duracionSeg, estado, error })),
    };
  }

  private avisar() {
    this.alCambiar(this.estado());
  }

  private correr(): void {
    if (this.vuelta) return;
    this.vuelta = this.vueltas().finally(() => {
      this.vuelta = null;
      this.avisar();
      // Por si algo llegó justo cuando terminaba la vuelta.
      if (!this.detenido && !this.terminada && this.siguiente()) this.correr();
    });
  }

  private async vueltas(): Promise<void> {
    for (;;) {
      if (this.detenido || this.terminada) return;
      const paso = this.siguiente();
      if (!paso) return;
      try {
        await this.dar(paso);
        this.fallos = 0;
        this.reintentando = null;
      } catch (e) {
        if (this.detenido) return;
        const err = e instanceof ErrorPeticion ? e : new ErrorPeticion(e instanceof Error ? e.message : String(e), 0);
        if (esPasajero(err.status)) {
          this.fallos++;
          this.reintentando = err.status === 0 ? "Sin conexión" : err.message;
          this.avisar();
          await this.dormir(esperaDeIntento(this.fallos), (d) => { this.despertar = d; });
          this.despertar = null;
        } else {
          this.sinArreglo(paso, err);
        }
      }
      this.avisar();
    }
  }

  private siguiente(): Paso | null {
    if (!this.creada) return { que: "crear" };
    const parte = this.partes.find((p) => p.estado === "esperando" || p.estado === "subiendo");
    if (parte) return { que: "parte", parte };
    if (this.pedido) return { que: "terminar", datos: this.pedido };
    return null;
  }

  private async dar(paso: Paso): Promise<void> {
    if (paso.que === "crear") {
      await this.conexion.enviar({ op: "grabacion.iniciar", minutaId: this.minutaId, ...this.inicio });
      this.creada = true;
      return;
    }
    if (paso.que === "terminar") {
      await this.conexion.enviar({ op: "grabacion.terminar", minutaId: this.minutaId, ...paso.datos, partes: this.subidas });
      this.terminada = true;
      this.pedido = null;
      return;
    }
    const p = paso.parte;
    p.estado = "subiendo";
    p.error = null;
    this.avisar();
    const datos = { minutaId: this.minutaId, numero: p.numero, tipo: p.tipo, tamano: p.tamano, inicioSeg: p.inicioSeg, duracionSeg: p.duracionSeg };
    try {
      const r = await this.conexion.enviar<{ yaEsta: boolean; ruta?: string; token?: string }>({ op: "parte.preparar", ...datos });
      if (!r.yaEsta) {
        if (!r.ruta || !r.token || !p.blob) throw new ErrorPeticion("El servidor no dio dónde subir la parte", 500);
        await this.conexion.subir(r.ruta, r.token, p.blob, p.tipo);
        await this.conexion.enviar({ op: "parte.confirmar", ...datos });
      }
    } catch (e) {
      p.estado = "esperando";
      throw e;
    }
    p.estado = "subida";
    p.blob = null; // ya está en el servidor: se suelta la memoria
  }

  /** Un error que reintentar no arregla. */
  private sinArreglo(paso: Paso, err: ErrorPeticion) {
    // Una parte que no se acepta (formato, tamaño, Storage la rechaza) se salta: lo demás de la grabación sigue.
    if (paso.que === "parte" && (err.status === 400 || err.deStorage)) {
      paso.parte.estado = "fallo";
      paso.parte.error = err.message;
      paso.parte.blob = null;
      return;
    }
    // Al terminar, un dato que no sirve (la fecha) se corrige en la pantalla y se vuelve a pedir.
    if (paso.que === "terminar" && err.status === 400) {
      this.pedido = null;
      this.errorAlTerminar = err.message;
      return;
    }
    this.detenido = err.status === 404 ? "Esta grabación ya no existe (¿se eliminó desde otro lado?)." : err.message;
  }
}
