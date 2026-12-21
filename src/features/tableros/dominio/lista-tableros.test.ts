import { describe, it, expect } from "vitest";
import {
  buscarTableros, dependeDeMonday, estaArchivado, filtrarPorArchivo, filtrarPorDependencia, filtrarPorPm, numeroDeTablero, ordenarTableros, pmsDeLaLista, pmsDeTablero, rolesDeTablero,
} from "./lista-tableros";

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

describe("filtros de la lista de tableros", () => {
  const b = (id: string, mondayBoardId: string | null, sincronizaMonday: boolean) => ({ id, mondayBoardId, sincronizaMonday, nombre: id, codigo: id });
  const pm023 = b("t-023", "18442220184", false);   // traído de Monday y cortado
  const pm010 = b("t-010", "18400000010", true);    // aún en Monday
  const pm2707 = b("t-2707", null, false);          // nacido en la app
  const pml = b("t-pml", "18300000000", true);      // sin PM
  const lista = [pm023, pm010, pm2707, pml];
  const pmPorBoard = new Map([
    ["18442220184", { pm: "Daniela Alvarez", cku: "", sponsor: "" }],
    ["18400000010", { pm: "Luis Aguilar, Daniela Alvarez", cku: "Hugo Perez", sponsor: "Gustavo Anderson" }],
    ["t-2707", { pm: "David Guzmán", cku: "Giovani Morales, Marisol Hernández", sponsor: "Alvaro Cabria", estrategia: "Finanzas 360" }],
  ]);

  it("por dependencia: rojos (Monday), verdes (app) o todos", () => {
    expect(filtrarPorDependencia(lista, "monday")).toEqual([pm010, pml]);
    expect(filtrarPorDependencia(lista, "app")).toEqual([pm023, pm2707]);
    expect(filtrarPorDependencia(lista, "todos")).toEqual(lista);
  });

  it("el PM se busca por el board de Monday o, si nació en la app, por su id; varios PM se separan", () => {
    expect(pmsDeTablero(pm023, pmPorBoard)).toEqual(["Daniela Alvarez"]);
    expect(pmsDeTablero(pm010, pmPorBoard)).toEqual(["Luis Aguilar", "Daniela Alvarez"]);
    expect(pmsDeTablero(pm2707, pmPorBoard)).toEqual(["David Guzmán"]);
    expect(pmsDeTablero(pml, pmPorBoard)).toEqual([]);
  });

  it("opciones del filtro: cada PM una vez, en orden alfabético", () => {
    expect(pmsDeLaLista(lista, pmPorBoard)).toEqual(["Daniela Alvarez", "David Guzmán", "Luis Aguilar"]);
  });

  it("por PM: solo sus tableros; sin PM elegido, todos (también los que no tienen PM)", () => {
    expect(filtrarPorPm(lista, "Daniela Alvarez", pmPorBoard)).toEqual([pm023, pm010]);
    expect(filtrarPorPm(lista, "David Guzmán", pmPorBoard)).toEqual([pm2707]);
    expect(filtrarPorPm(lista, "", pmPorBoard)).toEqual(lista);
  });

  it("PM, CKU(s), Sponsor y Estrategia de cada tablero; lo que falta queda vacío", () => {
    expect(rolesDeTablero(pm2707, pmPorBoard)).toEqual({ pms: ["David Guzmán"], ckus: ["Giovani Morales", "Marisol Hernández"], sponsors: ["Alvaro Cabria"], estrategia: "Finanzas 360" });
    expect(rolesDeTablero(pm023, pmPorBoard)).toEqual({ pms: ["Daniela Alvarez"], ckus: [], sponsors: [], estrategia: "" });
    expect(rolesDeTablero(pml, pmPorBoard)).toEqual({ pms: [], ckus: [], sponsors: [], estrategia: "" });
  });
});

describe("archivados de la lista (2026-12-21)", () => {
  const vivo = { id: "a", ocultoAt: null };
  const viejo = { id: "b", ocultoAt: "2026-12-21T22:00:00Z" };
  const sinDato: { id: string; ocultoAt?: string | null } = { id: "c" };

  it("la lista normal deja fuera los archivados; «Archivados» muestra solo esos", () => {
    expect(filtrarPorArchivo([vivo, viejo, sinDato], false)).toEqual([vivo, sinDato]);
    expect(filtrarPorArchivo([vivo, viejo, sinDato], true)).toEqual([viejo]);
    expect(estaArchivado(viejo)).toBe(true);
    expect(estaArchivado(sinDato)).toBe(false);
  });
});
