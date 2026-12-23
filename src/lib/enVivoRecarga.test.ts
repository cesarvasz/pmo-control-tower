import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  crearRecargador, ESPERA_MAX_MS, ESPERA_MS, MAX_REINTENTOS, msParaUnirse, copiaPorRenovar, COPIA_AL_DIA_MS, REINTENTO_MS, type EntornoRecarga, type OpcionesRecarga,
} from "./enVivoRecarga";

/** Un entorno de prueba: relojes de vitest, pestaña visible u oculta y guardados a mano. */
function entornoDePrueba() {
  let visible = true;
  let guardando = 0;
  let iniciados = 0;
  const alVerse = new Set<() => void>();
  const alTerminar = new Set<() => void>();
  const e: EntornoRecarga = {
    ahora: () => Date.now(),
    programar(f, ms) {
      const id = setTimeout(f, ms);
      return () => clearTimeout(id);
    },
    visible: () => visible,
    alVerse(f) {
      alVerse.add(f);
      return () => { alVerse.delete(f); };
    },
    guardando: () => guardando > 0,
    guardadosIniciados: () => iniciados,
    alTerminarGuardados(f) {
      alTerminar.add(f);
      return () => { alTerminar.delete(f); };
    },
  };
  const disparar = (s: Set<() => void>) => { const fs = [...s]; s.clear(); for (const f of fs) f(); };
  return {
    e,
    ocultar() { visible = false; },
    mostrar() { visible = true; disparar(alVerse); },
    empezarGuardado() { guardando += 1; iniciados += 1; },
    terminarGuardado() { guardando -= 1; if (guardando === 0) disparar(alTerminar); },
  };
}

/** Una lectura que se resuelve (o falla) a mano. */
function lecturas() {
  const pendientes: { resolver: (v: string) => void; fallar: (e: Error) => void }[] = [];
  const cargar = vi.fn(() => new Promise<string>((resolver, fallar) => { pendientes.push({ resolver, fallar }); }));
  return { cargar, pendientes };
}

const pasar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("enVivoRecarga · crearRecargador", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => vi.useRealTimers());

  function armar(extra: Partial<OpcionesRecarga<string>> = {}) {
    const ent = entornoDePrueba();
    const l = lecturas();
    const aplicar = vi.fn<(d: string) => void | false>();
    const r = crearRecargador({ cargar: l.cargar, aplicar, ...extra }, ent.e);
    return { ent, ...l, aplicar, r };
  }

  it("avisos seguidos cuentan como una sola lectura, ESPERA_MS después del último", async () => {
    const { r, cargar, pendientes, aplicar } = armar();
    r.avisar();
    await pasar(300);
    r.avisar();
    await pasar(ESPERA_MS - 1);
    expect(cargar).not.toHaveBeenCalled();
    await pasar(1);
    expect(cargar).toHaveBeenCalledTimes(1);
    pendientes[0].resolver("v1");
    await pasar(0);
    expect(aplicar).toHaveBeenCalledWith("v1");
  });

  it("con avisos sin parar, lee a más tardar ESPERA_MAX_MS después del primero", async () => {
    const { r, cargar } = armar();
    for (let t = 0; t < ESPERA_MAX_MS; t += ESPERA_MS / 2) {
      r.avisar();
      await pasar(ESPERA_MS / 2);
    }
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("con la pestaña oculta no lee; lee al volver a verla", async () => {
    const { r, cargar, ent } = armar();
    ent.ocultar();
    r.avisar();
    await pasar(60_000);
    expect(cargar).not.toHaveBeenCalled();
    ent.mostrar();
    await pasar(ESPERA_MS);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("con un guardado de esta pestaña en curso espera a que termine", async () => {
    const { r, cargar, ent } = armar();
    ent.empezarGuardado();
    r.avisar();
    await pasar(10_000);
    expect(cargar).not.toHaveBeenCalled();
    ent.terminarGuardado();
    await pasar(ESPERA_MS);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("si empieza un guardado mientras lee, descarta lo leído y vuelve a leer cuando termina", async () => {
    const { r, cargar, pendientes, aplicar, ent } = armar();
    r.avisar();
    await pasar(ESPERA_MS);
    ent.empezarGuardado();
    pendientes[0].resolver("vieja");
    await pasar(0);
    expect(aplicar).not.toHaveBeenCalled();
    ent.terminarGuardado();
    await pasar(ESPERA_MS);
    expect(cargar).toHaveBeenCalledTimes(2);
    pendientes[1].resolver("nueva");
    await pasar(0);
    expect(aplicar).toHaveBeenCalledTimes(1);
    expect(aplicar).toHaveBeenCalledWith("nueva");
  });

  it("si aplicar dice que ya no sirve (false), vuelve a leer", async () => {
    const { r, cargar, pendientes, aplicar } = armar();
    aplicar.mockReturnValueOnce(false);
    r.avisar();
    await pasar(ESPERA_MS);
    pendientes[0].resolver("v1");
    await pasar(ESPERA_MS);
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("una lectura a la vez: un aviso que llega mientras lee se atiende al terminar", async () => {
    const { r, cargar, pendientes } = armar();
    r.avisar();
    await pasar(ESPERA_MS);
    r.avisar();
    await pasar(10_000);
    expect(cargar).toHaveBeenCalledTimes(1);
    pendientes[0].resolver("v1");
    await pasar(ESPERA_MS);
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("freno: no más de maxPorMinuto lecturas por minuto", async () => {
    const { r, cargar, pendientes } = armar({ maxPorMinuto: 2 });
    for (let i = 0; i < 2; i++) {
      r.avisar();
      await pasar(ESPERA_MS);
      pendientes[i].resolver(`v${i}`);
      await pasar(0);
    }
    expect(cargar).toHaveBeenCalledTimes(2);
    r.avisar();
    await pasar(30_000);
    expect(cargar).toHaveBeenCalledTimes(2);
    await pasar(30_000);
    expect(cargar).toHaveBeenCalledTimes(3);
  });

  it("si la lectura falla reintenta MAX_REINTENTOS veces cada REINTENTO_MS y luego espera el próximo aviso", async () => {
    const { r, cargar, pendientes, aplicar } = armar();
    r.avisar();
    await pasar(ESPERA_MS);
    for (let i = 0; i <= MAX_REINTENTOS; i++) {
      pendientes[i].fallar(new Error("sin red"));
      await pasar(REINTENTO_MS);
    }
    expect(cargar).toHaveBeenCalledTimes(1 + MAX_REINTENTOS);
    await pasar(5 * 60_000);
    expect(cargar).toHaveBeenCalledTimes(1 + MAX_REINTENTOS);
    expect(aplicar).not.toHaveBeenCalled();
    r.avisar();
    await pasar(ESPERA_MS);
    expect(cargar).toHaveBeenCalledTimes(2 + MAX_REINTENTOS);
  });

  it("detenido no lee ni aplica nada", async () => {
    const { r, cargar, pendientes, aplicar } = armar();
    r.avisar();
    await pasar(ESPERA_MS);
    r.detener();
    pendientes[0].resolver("v1");
    r.avisar();
    await pasar(60_000);
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(aplicar).not.toHaveBeenCalled();
  });
});

describe("msParaUnirse (varias pantallas comparten la lectura del dashboard)", () => {
  it("sin avisos todavía, 0: no le sirve ninguna lectura ya empezada", () => {
    expect(msParaUnirse(10_000, 0, 0)).toBe(0);
    expect(msParaUnirse(10_000, 0, 9_000)).toBe(0);
  });

  it("cuenta desde el último aviso, o desde el fin del último guardado propio si fue después", () => {
    expect(msParaUnirse(10_000, 7_000, 0)).toBe(3_000);
    expect(msParaUnirse(10_000, 7_000, 5_000)).toBe(3_000);
    // Guardó algo después del último aviso: una lectura que empezó antes de que terminara podría no traerlo.
    expect(msParaUnirse(10_000, 7_000, 9_500)).toBe(500);
  });

  it("nunca negativa", () => {
    expect(msParaUnirse(10_000, 12_000, 0)).toBe(0);
  });
});

describe("copiaPorRenovar (lectura fresca al abrir la app)", () => {
  it("una copia de hasta 1 min está al día; más vieja, se vuelve a leer", () => {
    expect(copiaPorRenovar(100_000, 100_000 + COPIA_AL_DIA_MS)).toBe(false);
    expect(copiaPorRenovar(100_000, 100_000 + COPIA_AL_DIA_MS + 1)).toBe(true);
    expect(copiaPorRenovar(100_000, 100_000 + 14 * 60_000)).toBe(true);
  });

  it("sin fecha válida no se renueva (y un reloj adelantado no la hace vieja)", () => {
    expect(copiaPorRenovar(Number.NaN, 100_000)).toBe(false);
    expect(copiaPorRenovar(200_000, 100_000)).toBe(false);
  });
});
