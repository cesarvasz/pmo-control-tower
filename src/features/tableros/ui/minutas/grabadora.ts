// Grabadora por partes (2026-12-28), SOLO NAVEGADOR: graba el micrófono con MediaRecorder y, cada SEGUNDOS_POR_PARTE de
// grabación (sin contar las pausas), cierra la parte y empieza la siguiente. Cada parte es un archivo de audio completo que se
// entrega para subirlo (subidor.ts) mientras la reunión sigue. La parte nueva empieza ANTES de cerrar la anterior: se repite
// una fracción de segundo en vez de perderla. Mantiene la pantalla encendida (Wake Lock) y mide el volumen para la barrita.
// Sin React, para probarla tal cual en Chrome con un micrófono simulado.

import { BITS_POR_SEGUNDO, formatoDeGrabacion, SEGUNDOS_MINIMOS_PARTE, SEGUNDOS_POR_PARTE } from "../../dominio/minutas-grabacion";

export interface ParteGrabada {
  numero: number;
  blob: Blob;
  /** El formato que grabó el navegador (con sus códecs). */
  tipo: string;
  /** En qué segundo de la grabación empieza (sin contar pausas). */
  inicioSeg: number;
  duracionSeg: number;
}

export interface OpcionesGrabadora {
  alTerminarParte(p: ParteGrabada): void;
  /** El micrófono dejó de llegar (otra app lo tomó, se quitó el permiso, se desconectó): lo grabado hasta ahí ya se entregó. */
  alCortarse?(): void;
  /** Para seguir una grabación que se cortó: el último número de parte usado y los segundos ya grabados. */
  desdeParte?: number;
  desdeSegundos?: number;
  /** Para las pruebas (por omisión, SEGUNDOS_POR_PARTE). */
  segundosPorParte?: number;
}

export type EstadoGrabadora = "lista" | "grabando" | "pausada" | "terminada";

interface EnCurso { numero: number; recorder: MediaRecorder; trozos: Blob[]; inicioSeg: number }

/** ¿Este navegador puede grabar? (MediaRecorder y micrófono; sin https no hay micrófono). */
export function puedeGrabar(): boolean {
  return typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia
    && window.isSecureContext !== false;
}

/** El mensaje para el usuario cuando no se pudo abrir el micrófono. */
export function mensajeDeMicrofono(e: unknown): string {
  const nombre = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (nombre === "NotAllowedError" || nombre === "SecurityError") {
    return "No hay permiso para usar el micrófono. Permítelo para esta app (en el candado junto a la dirección, o en los permisos de la app del teléfono) y vuelve a intentar.";
  }
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") return "No se encontró un micrófono.";
  if (nombre === "NotReadableError" || nombre === "AbortError") return "El micrófono está ocupado por otra app (¿una llamada?). Ciérrala y vuelve a intentar.";
  return "No se pudo abrir el micrófono.";
}

export class GrabadoraPorPartes {
  estado: EstadoGrabadora = "lista";
  private stream: MediaStream | null = null;
  private actual: EnCurso | null = null;
  private numero: number;
  private acumuladoMs: number;
  /** performance.now() al empezar o seguir; null en pausa. */
  private desde: number | null = null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  private contexto: AudioContext | null = null;
  private analizador: AnalyserNode | null = null;
  private muestras: Uint8Array<ArrayBuffer> | null = null;
  private pantalla: WakeLockSentinel | null = null;
  private tipo: string | null = null;
  private cierres: Promise<void>[] = [];
  private readonly porParte: number;

  constructor(private readonly op: OpcionesGrabadora) {
    this.numero = op.desdeParte ?? 0;
    this.acumuladoMs = (op.desdeSegundos ?? 0) * 1000;
    this.porParte = op.segundosPorParte ?? SEGUNDOS_POR_PARTE;
  }

  /** Pide el micrófono y empieza a grabar. Lanza el error de getUserMedia si no hay permiso o micrófono (mensajeDeMicrofono). */
  async iniciar(): Promise<void> {
    if (this.estado !== "lista") return;
    // Sin cancelación de eco (no hay nada sonando que cancelar y en Android baja la calidad para una sala); sí ruido y volumen.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    this.stream = stream;
    this.tipo = formatoDeGrabacion((t) => MediaRecorder.isTypeSupported(t));
    try {
      this.actual = this.nuevaParte(Math.round(this.acumuladoMs / 1000));
    } catch (e) {
      this.soltar();
      throw e;
    }
    for (const pista of stream.getAudioTracks()) pista.addEventListener("ended", this.alTerminarPista);
    this.desde = performance.now();
    this.estado = "grabando";
    this.medirVolumen();
    this.reloj = setInterval(() => this.revisar(), 1000);
    document.addEventListener("visibilitychange", this.alCambiarVisibilidad);
    void this.mantenerPantalla();
  }

  /** Segundos grabados (sin las pausas), contando los de antes de un corte. */
  segundos(): number {
    return (this.acumuladoMs + (this.desde !== null ? performance.now() - this.desde : 0)) / 1000;
  }

  /** El último número de parte usado (para seguir tras un corte sin repetir números). */
  get ultimaParte(): number {
    return this.numero;
  }

  /** La parte que se está grabando ahora. */
  get parteActual(): number | null {
    return this.actual?.numero ?? null;
  }

  /** El formato que eligió el navegador. */
  get formato(): string | null {
    return this.actual?.recorder.mimeType || this.tipo;
  }

  pausar(): void {
    if (this.estado !== "grabando" || !this.actual) return;
    try { this.actual.recorder.pause(); } catch { /* el navegador ya la detuvo */ }
    if (this.desde !== null) this.acumuladoMs += performance.now() - this.desde;
    this.desde = null;
    this.estado = "pausada";
  }

  reanudar(): void {
    if (this.estado !== "pausada" || !this.actual) return;
    try { this.actual.recorder.resume(); } catch { /* el navegador ya la detuvo */ }
    this.desde = performance.now();
    this.estado = "grabando";
  }

  /** Cierra la última parte y suelta el micrófono. Termina cuando ya se entregaron todas las partes. */
  async terminar(): Promise<void> {
    if (this.estado !== "grabando" && this.estado !== "pausada") return;
    if (this.desde !== null) this.acumuladoMs += performance.now() - this.desde;
    this.desde = null;
    this.estado = "terminada";
    const ultima = this.actual;
    this.actual = null;
    if (ultima) this.cierres.push(this.cerrar(ultima, Math.round(this.acumuladoMs / 1000) - ultima.inicioSeg));
    await Promise.all(this.cierres);
    this.soltar();
  }

  /** Volumen de 0 a 1 (para la barrita que muestra que el micrófono oye). */
  nivel(): number {
    if (!this.analizador || !this.muestras || this.estado !== "grabando") return 0;
    this.analizador.getByteTimeDomainData(this.muestras);
    let suma = 0;
    for (let i = 0; i < this.muestras.length; i++) {
      const x = (this.muestras[i] - 128) / 128;
      suma += x * x;
    }
    return Math.min(1, Math.sqrt(suma / this.muestras.length) * 5);
  }

  private nuevaParte(inicioSeg: number): EnCurso {
    const recorder = new MediaRecorder(this.stream!, { ...(this.tipo ? { mimeType: this.tipo } : {}), audioBitsPerSecond: BITS_POR_SEGUNDO });
    const parte: EnCurso = { numero: this.numero + 1, recorder, trozos: [], inicioSeg };
    recorder.addEventListener("dataavailable", (e) => { if (e.data.size) parte.trozos.push(e.data); });
    // Un trozo por segundo: si el navegador corta de golpe, lo grabado hasta ahí ya está en memoria.
    recorder.start(1000);
    this.numero = parte.numero;
    return parte;
  }

  /** Cada segundo: ¿ya toca cambiar de parte? */
  private revisar() {
    if (this.estado !== "grabando" || !this.actual) return;
    const ahora = this.segundos();
    if (ahora - this.actual.inicioSeg < this.porParte) return;
    const vieja = this.actual;
    const corte = Math.round(ahora);
    try {
      this.actual = this.nuevaParte(corte); // la nueva ANTES de cerrar la vieja
    } catch {
      return; // no se pudo abrir otra: la vieja sigue y se intenta en el siguiente segundo
    }
    this.cierres.push(this.cerrar(vieja, corte - vieja.inicioSeg));
  }

  /** Cierra una parte: cuando el navegador entrega lo último, la arma y la entrega. */
  private cerrar(parte: EnCurso, duracionSeg: number): Promise<void> {
    return new Promise<void>((listo) => {
      let hecho = false;
      const entregar = () => {
        if (hecho) return;
        hecho = true;
        const tipo = parte.recorder.mimeType || this.tipo || "audio/webm";
        const blob = new Blob(parte.trozos, { type: tipo });
        parte.trozos = [];
        if (blob.size > 0 && duracionSeg >= SEGUNDOS_MINIMOS_PARTE) {
          try {
            this.op.alTerminarParte({ numero: parte.numero, blob, tipo, inicioSeg: parte.inicioSeg, duracionSeg });
          } catch (e) {
            console.error("[grabadora] al entregar la parte", e);
          }
        }
        listo();
      };
      parte.recorder.addEventListener("stop", entregar, { once: true });
      if (parte.recorder.state !== "inactive") {
        try { parte.recorder.stop(); } catch { entregar(); }
      }
      // Si el navegador ya la había detenido (se cortó el micrófono), puede que no vuelva a avisar.
      setTimeout(entregar, 4000);
    });
  }

  private alTerminarPista = () => {
    if (this.estado !== "grabando" && this.estado !== "pausada") return;
    void this.terminar().then(() => this.op.alCortarse?.());
  };

  private alCambiarVisibilidad = () => {
    // El navegador suelta el Wake Lock al ocultarse la página: se vuelve a pedir al regresar.
    if (document.visibilityState === "visible") void this.mantenerPantalla();
  };

  /** Con un método (no comparando this.estado a mano) para que TypeScript no arrastre la comparación de antes de un await. */
  private sigueAbierta(): boolean {
    return this.estado === "grabando" || this.estado === "pausada";
  }

  private async mantenerPantalla() {
    if (!this.sigueAbierta()) return;
    if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    if (this.pantalla && !this.pantalla.released) return; // ya la tiene
    try {
      const candado = await navigator.wakeLock.request("screen");
      if (!this.sigueAbierta()) void candado.release().catch(() => {}); // terminó mientras se pedía
      else this.pantalla = candado;
    } catch { /* sin Wake Lock (o con ahorro de batería): la pantalla puede apagarse sola */ }
  }

  private medirVolumen() {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx || !this.stream) return;
      this.contexto = new Ctx();
      this.analizador = this.contexto.createAnalyser();
      this.analizador.fftSize = 1024;
      this.contexto.createMediaStreamSource(this.stream).connect(this.analizador);
      this.muestras = new Uint8Array(this.analizador.fftSize);
      void this.contexto.resume().catch(() => {});
    } catch {
      this.analizador = null; // sin barrita; la grabación no depende de esto
    }
  }

  private soltar() {
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
    document.removeEventListener("visibilitychange", this.alCambiarVisibilidad);
    for (const pista of this.stream?.getTracks() ?? []) {
      pista.removeEventListener("ended", this.alTerminarPista);
      pista.stop();
    }
    this.stream = null;
    void this.contexto?.close().catch(() => {});
    this.contexto = null;
    this.analizador = null;
    void this.pantalla?.release().catch(() => {});
    this.pantalla = null;
  }
}
