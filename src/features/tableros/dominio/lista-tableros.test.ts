import { describe, it, expect } from "vitest";
import { buscarTableros, dependeDeMonday, numeroDeTablero, ordenarTableros } from "./lista-tableros";

const t = (codigo: string | null, nombre: string, sincronizaMonday = false) => ({ codigo, nombre, sincronizaMonday });

describe("lista de tableros", () => {
  const lista = [
    t("PM-2707", "Tablas Maestras - Proveedor | Gacela"),
    t("PM-010", "AIR & SEA ✈️🚢", true),
    t(null, "Tablero libre"),
    t("PM-002", "Activos Fijos 💰", true),
    t(null, "PM-022 Legacy - Prov 💦", true),
    t("PM-021", "Tablero OPL CNC", true),
    t(null, "Otro libre"),
  ];

  it("número: del código o, sin código, del nombre", () => {
    expect(numeroDeTablero(t("PM-010", "x"))).toBe(10);
    expect(numeroDeTablero(t(null, "PM-022 Legacy"))).toBe(22);
    expect(numeroDeTablero(t(null, "Tablero libre"))).toBeNull();
  });

  it("orden numérico; sin número al final por nombre", () => {
    expect(ordenarTableros(lista).map((x) => x.codigo ?? x.nombre)).toEqual([
      "PM-002", "PM-010", "PM-021", "PM-022 Legacy - Prov 💦", "PM-2707", "Otro libre", "Tablero libre",
    ]);
  });

  it("buscador: nombre o código, sin mayúsculas, tildes, guiones ni ceros a la izquierda", () => {
    const n = (q: string) => buscarTableros(lista, q).map((x) => x.codigo ?? x.nombre);
    expect(n("")).toHaveLength(lista.length);
    expect(n("gacela")).toEqual(["PM-2707"]);
    expect(n("pm-010")).toEqual(["PM-010"]);
    expect(n("pm 10")).toEqual(["PM-010"]);
    expect(n("2707")).toEqual(["PM-2707"]);
    expect(n("air & sea")).toEqual(["PM-010"]);
    expect(n("activós")).toEqual(["PM-002"]);
    expect(n("nada que ver")).toEqual([]);
  });

  it("depende de Monday mientras se sincroniza", () => {
    expect(dependeDeMonday(t("PM-010", "x", true))).toBe(true);
    expect(dependeDeMonday(t("PM-2707", "x", false))).toBe(false);
  });
});
