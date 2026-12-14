import { describe, it, expect } from "vitest";
import {
  FILTRO_INICIATIVAS_POR_DEFECTO, FILTRO_INICIATIVAS_VACIO, GRUPO_APROBADAS, GRUPO_NUEVA, GRUPO_PLAN_FUTURO, GRUPO_REGRESADA, GRUPO_SIN_STATUS,
  difiereDelPorDefecto, grupoDeEtapa, hayFiltroIniciativas, nombresDeCelda, opcionesPersona, pasaFiltroIniciativas,
  type IniParaFiltro,
} from "./filtro-iniciativas";
import { contieneTexto } from "./personas";

const ini = (o: Partial<IniParaFiltro>): IniParaFiltro => ({ nombre: "", iniId: "", grupo: GRUPO_NUEVA, pm: [], sponsor: [], cku: [], ...o });

describe("contieneTexto", () => {
  it("no distingue mayúsculas, tildes ni espacios de más", () => {
    expect(contieneTexto("José Pérez López", "jose lopez")).toBe(false);   // no son contiguas
    expect(contieneTexto("José Pérez López", "perez  LOPEZ")).toBe(true);
    expect(contieneTexto("Ñoño", "nono")).toBe(true);
  });
  it("búsqueda vacía = todo pasa; texto vacío solo pasa con búsqueda vacía", () => {
    expect(contieneTexto("Ana", "  ")).toBe(true);
    expect(contieneTexto(null, "ana")).toBe(false);
  });
});

describe("filtros de Gestión de Iniciativas", () => {
  const a = ini({ nombre: "Clasificación automática", iniId: "IN-012", pm: ["Luis Aguilar"], sponsor: ["Ana Gómez"], cku: ["Javier Juarez"] });
  const b = ini({ nombre: "Portal de clientes", iniId: "IN-020", pm: ["David Guzmán"], sponsor: [], cku: ["Victoria Escobar", "Javier Juarez"] });

  it("sin filtros pasa todo", () => {
    expect(hayFiltroIniciativas(FILTRO_INICIATIVAS_VACIO)).toBe(false);
    expect([a, b].every((i) => pasaFiltroIniciativas(i, FILTRO_INICIATIVAS_VACIO))).toBe(true);
  });

  it("buscar por nombre de la iniciativa (sin tildes) o por IN-ID", () => {
    const f = (busca: string) => [a, b].filter((i) => pasaFiltroIniciativas(i, { ...FILTRO_INICIATIVAS_VACIO, busca })).map((i) => i.iniId);
    expect(f("clasificacion")).toEqual(["IN-012"]);
    expect(f("in-020")).toEqual(["IN-020"]);
    expect(f("nada")).toEqual([]);
  });

  it("por persona: basta con que sea una de las de la columna; los filtros se combinan", () => {
    const f = (o: Partial<typeof FILTRO_INICIATIVAS_VACIO>) =>
      [a, b].filter((i) => pasaFiltroIniciativas(i, { ...FILTRO_INICIATIVAS_VACIO, ...o })).map((i) => i.iniId);
    expect(f({ cku: "Javier Juarez" })).toEqual(["IN-012", "IN-020"]);
    expect(f({ cku: "Javier Juarez", pm: "David Guzmán" })).toEqual(["IN-020"]);
    expect(f({ sponsor: "Ana Gómez", busca: "portal" })).toEqual([]);
    expect(hayFiltroIniciativas({ ...FILTRO_INICIATIVAS_VACIO, pm: "x" })).toBe(true);
  });

  it("opciones de cada selector: sin repetir y en orden alfabético", () => {
    expect(opcionesPersona([a, b], "cku")).toEqual(["Javier Juarez", "Victoria Escobar"]);
    expect(opcionesPersona([a, b], "sponsor")).toEqual(["Ana Gómez"]);
  });

  it("nombres de una celda: ids del directorio o texto separado por comas", () => {
    const dir: Record<string, string> = { p1: "Ana", p2: "Luis" };
    expect(nombresDeCelda(["p1", "p2", "pX"], "", (id) => dir[id])).toEqual(["Ana", "Luis"]);
    expect(nombresDeCelda("Ana, Luis", "Ana, Luis", () => undefined)).toEqual(["Ana", "Luis"]);
    expect(nombresDeCelda(null, "", () => undefined)).toEqual([]);
  });
});

describe("filtro por etapa (al entrar: Nuevas Iniciativas, Regresadas y Plan Futuro)", () => {
  it("grupoDeEtapa: New/Meeting 1/Meeting 2 → Nueva Iniciativa; PM A/B/C → Aprobadas; Plan Futuro con clave propia", () => {
    expect(["New", "Meeting 1", " meeting 2 "].map(grupoDeEtapa)).toEqual([GRUPO_NUEVA, GRUPO_NUEVA, GRUPO_NUEVA]);
    expect(grupoDeEtapa("Plan Futuro")).toBe(GRUPO_PLAN_FUTURO);
    expect(grupoDeEtapa("plan futuro")).toBe(GRUPO_PLAN_FUTURO);
    expect(grupoDeEtapa("PM \"A\"")).toBe(GRUPO_APROBADAS);
    expect(grupoDeEtapa("Aprobada")).toBe(GRUPO_APROBADAS);
    expect(grupoDeEtapa("Regresada")).toBe(GRUPO_REGRESADA);
    expect(grupoDeEtapa(" regresada ")).toBe(GRUPO_REGRESADA);
    expect(grupoDeEtapa("No aprobada")).toBe("No aprobada"); // la rechazada es un grupo más, oculto por defecto
    expect(grupoDeEtapa("Sin Valor Def")).toBe("Sin Valor Def");
    expect(grupoDeEtapa("")).toBe(GRUPO_SIN_STATUS);
  });

  it("por defecto pasan las Nuevas Iniciativas, las Regresadas (el PM las tiene que ver) y Plan Futuro; las demás quedan ocultas", () => {
    const grupos = [GRUPO_NUEVA, GRUPO_REGRESADA, GRUPO_PLAN_FUTURO, GRUPO_APROBADAS, "No aprobada", "Sin Valor Def", GRUPO_SIN_STATUS];
    const pasan = grupos.filter((grupo) => pasaFiltroIniciativas(ini({ grupo }), FILTRO_INICIATIVAS_POR_DEFECTO));
    expect(pasan).toEqual([GRUPO_NUEVA, GRUPO_REGRESADA, GRUPO_PLAN_FUTURO]);
    // «Todos» (etapas vacío) muestra todas
    expect(grupos.every((grupo) => pasaFiltroIniciativas(ini({ grupo }), FILTRO_INICIATIVAS_VACIO))).toBe(true);
    // marcar otra etapa la agrega
    expect(pasaFiltroIniciativas(ini({ grupo: GRUPO_APROBADAS }), { ...FILTRO_INICIATIVAS_POR_DEFECTO, etapas: [GRUPO_NUEVA, GRUPO_APROBADAS] })).toBe(true);
  });

  it("difiereDelPorDefecto: solo cuando cambian las etapas (en cualquier orden no cuenta) o hay otro filtro", () => {
    expect(difiereDelPorDefecto(FILTRO_INICIATIVAS_POR_DEFECTO)).toBe(false);
    expect(difiereDelPorDefecto({ ...FILTRO_INICIATIVAS_POR_DEFECTO, etapas: [GRUPO_PLAN_FUTURO, GRUPO_NUEVA, GRUPO_REGRESADA] })).toBe(false);
    expect(difiereDelPorDefecto(FILTRO_INICIATIVAS_VACIO)).toBe(true);
    expect(difiereDelPorDefecto({ ...FILTRO_INICIATIVAS_POR_DEFECTO, busca: "x" })).toBe(true);
    expect(hayFiltroIniciativas(FILTRO_INICIATIVAS_POR_DEFECTO)).toBe(true);
  });
});
