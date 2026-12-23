import { describe, expect, it } from "vitest";
import {
  alEmpezar, alTerminar, alTerminarGuardados, avisoDe, conActividad, DURACION_ERROR_MS, DURACION_OK_MS, empezarActividad, ESTADO_INICIAL,
  hayActividad, leerActividad, leerAviso, leerGuardadosIniciados, proximoCambio, RETARDO_CARGA_MS, suscribirActividad,
} from "./actividad";

describe("actividad · estado", () => {
  it("cuenta lo que está en curso y recuerda desde cuándo", () => {
    let e = alEmpezar(ESTADO_INICIAL, "carga", 1000);
    e = alEmpezar(e, "guardado", 1500);
    expect(e).toMatchObject({ carga: 1, guardado: 1, desde: 1000 });
    expect(hayActividad(e)).toBe(true);
    e = alTerminar(e, "carga", null, 2000);
    e = alTerminar(e, "guardado", null, 2500);
    expect(e).toMatchObject({ carga: 0, guardado: 0, desde: null });
    expect(hayActividad(e)).toBe(false);
  });

  it("varios guardados que se traslapan cuentan como un lote: el resultado sale al terminar el último", () => {
    let e = alEmpezar(ESTADO_INICIAL, "guardado", 0);
    e = alEmpezar(e, "guardado", 10);
    e = alTerminar(e, "guardado", null, 100);
    expect(e.ultimoGuardado).toBeNull();
    e = alTerminar(e, "guardado", null, 200);
    expect(e.ultimoGuardado).toEqual({ ok: true, mensaje: null, at: 200 });
  });

  it("si un guardado del lote falla, el lote se reporta como fallido con el primer mensaje", () => {
    let e = alEmpezar(ESTADO_INICIAL, "guardado", 0);
    e = alEmpezar(e, "guardado", 0);
    e = alTerminar(e, "guardado", "Sin permiso", 50);
    e = alTerminar(e, "guardado", null, 80);
    expect(e.ultimoGuardado).toEqual({ ok: false, mensaje: "Sin permiso", at: 80 });
    expect(e.falloEnLote).toBeNull();
  });

  it("terminar de más no deja contadores negativos", () => {
    const e = alTerminar(ESTADO_INICIAL, "carga", null, 0);
    expect(e.carga).toBe(0);
  });
});

describe("actividad · aviso", () => {
  it("guardar manda sobre cargar", () => {
    let e = alEmpezar(ESTADO_INICIAL, "carga", 0);
    e = alEmpezar(e, "guardado", 0);
    expect(avisoDe(e, 5000)?.tono).toBe("guardando");
  });

  it("«Guardado» se ve un rato y se va", () => {
    const e = alTerminar(alEmpezar(ESTADO_INICIAL, "guardado", 0), "guardado", null, 1000);
    expect(avisoDe(e, 1000 + DURACION_OK_MS - 1)?.tono).toBe("guardado");
    expect(avisoDe(e, 1000 + DURACION_OK_MS)).toBeNull();
    expect(proximoCambio(e, 1000)).toBe(DURACION_OK_MS);
  });

  it("«No se guardó» dura más y lleva el motivo", () => {
    const e = alTerminar(alEmpezar(ESTADO_INICIAL, "guardado", 0), "guardado", "El elemento ya no existe", 0);
    expect(avisoDe(e, DURACION_OK_MS + 1)).toEqual({ tono: "error", texto: "No se guardó", detalle: "El elemento ya no existe" });
    expect(avisoDe(e, DURACION_ERROR_MS)).toBeNull();
  });

  it("una carga rápida no avisa; una lenta muestra «Cargando…»", () => {
    const e = alEmpezar(ESTADO_INICIAL, "carga", 0);
    expect(avisoDe(e, RETARDO_CARGA_MS - 1)).toBeNull();
    expect(proximoCambio(e, 100)).toBe(RETARDO_CARGA_MS - 100);
    expect(avisoDe(e, RETARDO_CARGA_MS)?.tono).toBe("cargando");
  });

  it("navegar solo mueve la barra de progreso, sin texto", () => {
    const e = alEmpezar(ESTADO_INICIAL, "navegacion", 0);
    expect(hayActividad(e)).toBe(true);
    expect(avisoDe(e, 10_000)).toBeNull();
  });
});

describe("actividad · almacén", () => {
  it("empezar/terminar avisa a los suscritos y terminar dos veces no descuenta de más", () => {
    let avisos = 0;
    const quitar = suscribirActividad(() => { avisos++; });
    const terminar = empezarActividad("carga");
    expect(leerActividad().carga).toBe(1);
    terminar();
    terminar();
    expect(leerActividad().carga).toBe(0);
    expect(avisos).toBe(2);
    quitar();
  });

  it("conActividad reporta el fallo y lo vuelve a lanzar; el aviso ya viene calculado", async () => {
    await expect(conActividad("guardado", async () => { throw new Error("No hay red"); })).rejects.toThrow("No hay red");
    expect(leerActividad().ultimoGuardado).toMatchObject({ ok: false, mensaje: "No hay red" });
    expect(leerAviso()).toEqual({ tono: "error", texto: "No se guardó", detalle: "No hay red" });
    const terminar = empezarActividad("guardado");
    expect(leerAviso()?.tono).toBe("guardando");
    terminar();
    expect(leerAviso()?.tono).toBe("guardado");
    await expect(conActividad("guardado", async () => 7)).resolves.toBe(7);
    expect(leerActividad().ultimoGuardado).toMatchObject({ ok: true });
  });
});

describe("actividad · guardados para los avisos en vivo", () => {
  it("cuenta los guardados que empiezan (las cargas no)", () => {
    const antes = leerGuardadosIniciados();
    const t1 = empezarActividad("guardado");
    const t2 = empezarActividad("carga");
    expect(leerGuardadosIniciados()).toBe(antes + 1);
    t1();
    t2();
  });

  it("alTerminarGuardados avisa una sola vez, cuando ya no queda ninguno en curso", () => {
    const terminarA = empezarActividad("guardado");
    const terminarB = empezarActividad("guardado");
    let llamadas = 0;
    alTerminarGuardados(() => { llamadas++; });
    terminarA();
    expect(llamadas).toBe(0);
    terminarB();
    expect(llamadas).toBe(1);
    empezarActividad("guardado")();
    expect(llamadas).toBe(1);
  });

  it("sin guardados en curso avisa enseguida (no en la misma llamada); cancelado, no avisa", async () => {
    let llamadas = 0;
    alTerminarGuardados(() => { llamadas++; });
    expect(llamadas).toBe(0);
    await Promise.resolve();
    expect(llamadas).toBe(1);
    const cancelar = alTerminarGuardados(() => { llamadas++; });
    cancelar();
    await Promise.resolve();
    expect(llamadas).toBe(1);
  });
});
