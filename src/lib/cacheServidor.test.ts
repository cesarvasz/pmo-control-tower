import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fuera de una petición, `after` de Next lanza: la caché cae a correr la renovación al momento (igual que en scripts).
vi.mock("next/server", () => ({ after: () => { throw new Error("fuera de una petición"); } }));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => { throw new Error("sin base en las pruebas"); } }));

import { conCache, desempacar, empacar, estadoCopia, MINUTO, vaciarCacheEnMemoria } from "./cacheServidor";

describe("cacheServidor · estadoCopia", () => {
  it("sin copia o pasada de vigente = vencida; dentro de fresco = fresca; entre ambos = vigente", () => {
    expect(estadoCopia(null, 5, 30)).toBe("vencida");
    expect(estadoCopia(0, 5, 30)).toBe("fresca");
    expect(estadoCopia(4, 5, 30)).toBe("fresca");
    expect(estadoCopia(5, 5, 30)).toBe("vigente");
    expect(estadoCopia(29, 5, 30)).toBe("vigente");
    expect(estadoCopia(30, 5, 30)).toBe("vencida");
  });
});

describe("cacheServidor · conCache", () => {
  beforeEach(() => {
    vaciarCacheEnMemoria();
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const opciones = (traer: () => Promise<string>, extra: { forzar?: boolean; unirseMs?: number } = {}) =>
    ({ clave: "prueba", frescoMs: 5 * MINUTO, vigenteMs: 30 * MINUTO, traer, ...extra });

  it("sin copia va a la fuente; con copia fresca ya no", async () => {
    const traer = vi.fn().mockResolvedValue("v1");
    expect(await conCache(opciones(traer))).toBe("v1");
    vi.setSystemTime(4 * MINUTO);
    expect(await conCache(opciones(traer))).toBe("v1");
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("con copia vigente responde con ella al instante y la renueva para la siguiente", async () => {
    const traer = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2");
    await conCache(opciones(traer));
    vi.setSystemTime(10 * MINUTO);
    expect(await conCache(opciones(traer))).toBe("v1");
    await vi.waitFor(() => expect(traer).toHaveBeenCalledTimes(2));
    expect(await conCache(opciones(traer))).toBe("v2");
  });

  it("con copia vencida espera a la fuente", async () => {
    const traer = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2");
    await conCache(opciones(traer));
    vi.setSystemTime(31 * MINUTO);
    expect(await conCache(opciones(traer))).toBe("v2");
  });

  it("si la fuente falla, sirve la última copia aunque esté vencida; sin copia, propaga el error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const traer = vi.fn().mockResolvedValueOnce("v1").mockRejectedValueOnce(new Error("Apps Script caído"));
    await conCache(opciones(traer));
    vi.setSystemTime(60 * MINUTO);
    expect(await conCache(opciones(traer))).toBe("v1");

    vaciarCacheEnMemoria();
    await expect(conCache(opciones(vi.fn().mockRejectedValue(new Error("caído"))))).rejects.toThrow("caído");
  });

  it("dos pedidos a la vez sin copia van una sola vez a la fuente", async () => {
    let soltar: (v: string) => void = () => {};
    const traer = vi.fn(() => new Promise<string>((r) => { soltar = r; }));
    const a = conCache(opciones(traer));
    const b = conCache(opciones(traer));
    soltar("v1");
    expect(await Promise.all([a, b])).toEqual(["v1", "v1"]);
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("forzar va a la fuente aunque la copia esté fresca", async () => {
    const traer = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2");
    await conCache(opciones(traer));
    expect(await conCache(opciones(traer, { forzar: true }))).toBe("v2");
  });

  it("forzar con unirseMs no se une a una lectura que empezó antes; al terminar, la vieja no pisa la copia de la nueva", async () => {
    const soltar: ((v: string) => void)[] = [];
    const traer = vi.fn(() => new Promise<string>((r) => { soltar.push(r); }));
    const vieja = conCache(opciones(traer));
    vi.setSystemTime(1_000);
    // P. ej. la recarga tras guardar: la lectura que iba empezó antes del cambio y podría no traerlo.
    const nueva = conCache(opciones(traer, { forzar: true, unirseMs: 0 }));
    expect(traer).toHaveBeenCalledTimes(2);
    soltar[1]("nueva");
    expect(await nueva).toBe("nueva");
    soltar[0]("vieja");
    expect(await vieja).toBe("vieja");
    vi.setSystemTime(2_000);
    expect(await conCache(opciones(traer))).toBe("nueva");
    expect(traer).toHaveBeenCalledTimes(2);
  });

  it("forzar se une a la lectura en camino si empezó hace menos de unirseMs", async () => {
    let soltar: (v: string) => void = () => {};
    const traer = vi.fn(() => new Promise<string>((r) => { soltar = r; }));
    const a = conCache(opciones(traer));
    vi.setSystemTime(500);
    const b = conCache(opciones(traer, { forzar: true, unirseMs: 1_000 }));
    soltar("v1");
    expect(await Promise.all([a, b])).toEqual(["v1", "v1"]);
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("forzar con unirseMs sirve la copia en memoria si la lectura que la trajo empezó dentro de la ventana", async () => {
    const traer = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2");
    await conCache(opciones(traer)); // la lectura empezó en t = 0
    vi.setSystemTime(2_000);
    // P. ej. la recarga en vivo de otra pantalla cuyo último aviso fue hace 3 s: la lectura de t = 0 ya lo trae.
    expect(await conCache(opciones(traer, { forzar: true, unirseMs: 3_000 }))).toBe("v1");
    expect(traer).toHaveBeenCalledTimes(1);
    // Con el aviso hace 1 s, la de t = 0 empezó antes: va a la fuente.
    expect(await conCache(opciones(traer, { forzar: true, unirseMs: 1_000 }))).toBe("v2");
    expect(traer).toHaveBeenCalledTimes(2);
    // unirseMs 0 (la recarga tras guardar) nunca usa la copia.
    vi.setSystemTime(2_001);
    traer.mockResolvedValueOnce("v3");
    expect(await conCache(opciones(traer, { forzar: true, unirseMs: 0 }))).toBe("v3");
  });
});

describe("cacheServidor · empacar / desempacar (copias comprimidas)", () => {
  it("ida y vuelta sin perder nada, con tildes y emojis", () => {
    const datos = { items: [{ id: "1", name: "Migración MOPA 🙍‍♂️", n: 3.5, nada: null }], fetchedAt: "2026-12-16T17:00:00.000Z" };
    const guardado = empacar(datos);
    expect(typeof guardado.gz).toBe("string");
    expect(desempacar(guardado)).toEqual(datos);
  });

  it("comprime: un JSON repetitivo ocupa mucho menos", () => {
    const datos = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), column: { title: "Status", settings_str: "{}" } }));
    expect(empacar(datos).gz.length).toBeLessThan(JSON.stringify(datos).length / 5);
  });

  it("una copia guardada sin comprimir pasa tal cual", () => {
    expect(desempacar({ rows: [1, 2] })).toEqual({ rows: [1, 2] });
    expect(desempacar(null)).toBeNull();
  });
});
