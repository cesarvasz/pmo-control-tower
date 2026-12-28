import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cambioDeAviso, dependenciaDe, FORMATO_ORIGEN, leToca, TABLAS_DASHBOARD, TABLAS_DE_TABLERO, TABLAS_GLOBALES, type Cambio,
} from "./enVivoTablas";

const A = "11111111-2222-3333-4444-555555555555";
const B = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("enVivoTablas · las tablas son las de los triggers", () => {
  it("las mismas listas que las migraciones que crean los triggers (20261222170000_avisos_en_vivo.sql y las que agregan tablas después)", () => {
    // Cada migración con avisos trae su lista en un bloque «select * from (values (...)) as v(tabla, columna)».
    const carpeta = join(process.cwd(), "supabase/migrations");
    const bloques = readdirSync(carpeta).filter((f) => f.endsWith(".sql")).sort()
      .flatMap((f) => [...readFileSync(join(carpeta, f), "utf8").matchAll(/select \* from \(values([\s\S]*?)\) as v\(tabla, columna\)/g)].map((m) => m[1]));
    expect(bloques.length).toBeGreaterThanOrEqual(2);
    const filas = bloques.flatMap((b) => [...b.matchAll(/\('([a-z_]+)',\s*(null|'[a-z_]+')\)/g)].map((m) => ({ tabla: m[1], conTablero: m[2] !== "null" })));
    expect(filas.filter((f) => f.conTablero).map((f) => f.tabla).sort()).toEqual([...TABLAS_DE_TABLERO].sort());
    expect(filas.filter((f) => !f.conTablero).map((f) => f.tabla).sort()).toEqual([...TABLAS_GLOBALES].sort());
  });
});

describe("enVivoTablas · cambioDeAviso", () => {
  it("lee tabla y tablero, y si el cambio es de esta pestaña", () => {
    expect(cambioDeAviso({ tabla: "elementos", tablero: A, origen: "pestana-123", id: "x" }, "pestana-123"))
      .toEqual({ tabla: "elementos", tablero: A, propio: true });
    expect(cambioDeAviso({ tabla: "elementos", tablero: A, origen: "otra-pestana" }, "pestana-123"))
      .toEqual({ tabla: "elementos", tablero: A, propio: false });
  });

  it("sin origen (cron, bot, otro servidor) nunca es propio; sin tablero = null", () => {
    expect(cambioDeAviso({ tabla: "on_hold", tablero: null, origen: null }, "pestana-123"))
      .toEqual({ tabla: "on_hold", tablero: null, propio: false });
    expect(cambioDeAviso({ tabla: "tableros", tablero: "" }, "pestana-123")?.tablero).toBeNull();
  });

  it("descarta lo que no tiene la forma esperada", () => {
    expect(cambioDeAviso(null, "x")).toBeNull();
    expect(cambioDeAviso("elementos", "x")).toBeNull();
    expect(cambioDeAviso({ tabla: "cache_externo" }, "x")).toBeNull();
    expect(cambioDeAviso({ tabla: 5 }, "x")).toBeNull();
  });

  it("el formato del origen es el que acepta el trigger", () => {
    expect(FORMATO_ORIGEN.test("0f8fad5b-d9cb-469f-a165-70867728950e")).toBe(true);
    expect(FORMATO_ORIGEN.test("corto")).toBe(false);
    expect(FORMATO_ORIGEN.test("con espacios no vale")).toBe(false);
  });
});

describe("enVivoTablas · dependenciaDe", () => {
  it("un tablero abierto depende de SU tablero (sin importar mayúsculas ni la ?query)", () => {
    const dep = dependenciaDe(`/api/tableros/tableros/${A.toUpperCase()}?v=3`);
    expect(dep?.tablero).toBe(A);
    expect(dep?.tablas.has("elementos")).toBe(true);
    expect(dep?.tablas.has("on_hold")).toBe(false);
  });

  it("las subrutas del tablero: bitácora e historial con su tablero; la iniciativa de origen, de cualquiera", () => {
    expect(dependenciaDe(`/api/tableros/tableros/${A}/bitacora?elemento=1`)).toMatchObject({ tablero: A });
    expect(dependenciaDe(`/api/tableros/tableros/${A}/historial?elemento=1&v=2`)?.tablas.has("elementos")).toBe(true);
    expect(dependenciaDe(`/api/tableros/tableros/${A}/iniciativa`)?.tablero).toBeNull();
  });

  it("rutas globales y con subrutas", () => {
    expect(dependenciaDe("/api/dashboard?fresco=1")?.tablas).toBe(TABLAS_DASHBOARD);
    expect(dependenciaDe("/api/me?fresco=1")?.tablas.has("roles")).toBe(true);
    expect(dependenciaDe("/api/surveys-cku/abc")?.tablas.has("cku_surveys")).toBe(true);
    expect(dependenciaDe("/api/reunion-diaria?fecha=2026-12-22")?.tablas.has("reunion_items")).toBe(true);
  });

  it("lo que no conoce no se actualiza en vivo (p. ej. las hojas de los Apps Script)", () => {
    expect(dependenciaDe("/api/roi/003")).toBeNull();
    expect(dependenciaDe("/api/estrategia/tablero")).toBeNull();
    expect(dependenciaDe("/api/tableros/tableros/no-es-un-id")).toBeNull();
  });
});

describe("enVivoTablas · leToca", () => {
  const cambio = (tabla: Cambio["tabla"], tablero: string | null): Cambio => ({ tabla, tablero, propio: false });
  const vista = dependenciaDe(`/api/tableros/tableros/${A}`)!;

  it("el cambio de una tabla que la lectura no usa no le toca", () => {
    expect(leToca(vista, cambio("vpa_califs", null))).toBe(false);
  });

  it("de las tablas de tablero, solo los cambios de ESE tablero (o de uno ligado)", () => {
    expect(leToca(vista, cambio("elementos", A))).toBe(true);
    expect(leToca(vista, cambio("elementos", B))).toBe(false);
    expect(leToca(vista, cambio("elementos", B), [B.toUpperCase()])).toBe(true);
  });

  it("un cambio sin tablero (el directorio, los roles) le toca a cualquiera que use la tabla", () => {
    expect(leToca(vista, cambio("personas", null))).toBe(true);
  });

  it("una lectura que no es de un tablero ve los cambios de todos", () => {
    expect(leToca(dependenciaDe("/api/dashboard")!, cambio("elementos", B))).toBe(true);
  });
});
