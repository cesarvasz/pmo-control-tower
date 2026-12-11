import { describe, expect, it } from "vitest";
import { validarDefinicion, type DefinicionTablero } from "./definicion";
import { definicionDeProyecto } from "./proyecto-iniciativa";
import { definicionConRoles, esRolProyecto, mismasPersonas, personasPorRol, planReasignar, rolesDeIniciativa } from "./roles-proyecto";

const columna = (clave: string, nivel: "item" | "sub") => ({ clave, nivel, titulo: "Responsable", tipo: "persona", rol: "responsable", config: { multiple: true }, oculta: false, ancho: null });
const def = (elementos: DefinicionTablero["elementos"]): DefinicionTablero => ({
  version: 1, grupos: [{ clave: "g", titulo: "Entregables", color: null, fase: null }],
  columnas: [columna("r", "item"), columna("rs", "sub")], elementos,
});
const item = (clave: string, extra: Partial<DefinicionTablero["elementos"][number]> = {}) => ({ clave, grupo: "g", padre: null, nombre: clave, valores: {}, ...extra });

describe("roles del proyecto", () => {
  it("reconoce los roles PM y CKU (Sponsor no es un rol de persona)", () => {
    expect(esRolProyecto("pm")).toBe(true);
    expect(esRolProyecto("cku")).toBe(true);
    expect(esRolProyecto("sponsor")).toBe(false);
    expect(esRolProyecto(null)).toBe(false);
  });

  it("personasPorRol limpia los ids (texto, sin repetidos) y deja vacío lo que falta", () => {
    expect(personasPorRol({ pm: ["a", "a", 3, "", "b"], cku: null })).toEqual({ pm: ["a", "b"], cku: [] });
    expect(personasPorRol({})).toEqual({ pm: [], cku: [] });
  });

  it("rolesDeIniciativa lee las columnas PM y CKU de la iniciativa", () => {
    const k = { pm: { id: "cpm" }, cku: { id: "cck" } } as never;
    expect(rolesDeIniciativa(k, { valores: { cpm: ["p1"], cck: ["c1", "c2"] } })).toEqual({ pm: ["p1"], cku: ["c1", "c2"] });
    expect(rolesDeIniciativa({} as never, { valores: { cpm: ["p1"] } })).toEqual({ pm: [], cku: [] });
  });

  it("definicionConRoles pone a la persona del rol en el Responsable de los elementos marcados (items y subelementos) y conserva la marca", () => {
    const d = def([
      item("i1", { responsableRol: "pm" }), item("i2", { responsableRol: "cku" }), item("i3", { valores: { r: ["fijo"] } }),
      { clave: "s1", grupo: null, padre: "i1", nombre: "s1", valores: {}, responsableRol: "cku" },
    ]);
    const r = definicionConRoles(d, { pm: ["P"], cku: ["C1", "C2"] });
    const por = (c: string) => r.elementos.find((e) => e.clave === c)!;
    expect(por("i1").valores).toEqual({ r: ["P"] });
    expect(por("i2").valores).toEqual({ r: ["C1", "C2"] });
    expect(por("i3").valores).toEqual({ r: ["fijo"] });
    expect(por("s1").valores).toEqual({ rs: ["C1", "C2"] });
    expect(por("i1").responsableRol).toBe("pm");
  });

  it("un rol sin persona deja el Responsable como estaba, y sin elementos marcados la definición no cambia", () => {
    const d = def([item("i1", { responsableRol: "cku" }), item("i2")]);
    expect(definicionConRoles(d, { pm: ["P"], cku: [] }).elementos[0].valores).toEqual({});
    const sinMarcas = def([item("i2")]);
    expect(definicionConRoles(sinMarcas, { pm: ["P"], cku: ["C"] })).toBe(sinMarcas);
  });

  it("al crear el proyecto, al elemento de un rol sin persona NO se le pone el PM; a los demás sin responsable sí", () => {
    const d = def([item("i1", { responsableRol: "cku" }), item("i2"), item("i3", { responsableRol: "pm" })]);
    const r = definicionDeProyecto(definicionConRoles(d, { pm: ["P"], cku: [] }), ["P"]);
    const por = (c: string) => r.elementos.find((e) => e.clave === c)!.valores;
    expect(por("i1")).toEqual({});
    expect(por("i2")).toEqual({ r: ["P"] });
    expect(por("i3")).toEqual({ r: ["P"] });
  });

  it("la plantilla guarda y lee la marca de rol; un rol inválido se descarta", () => {
    const v = validarDefinicion({ ...def([item("i1", { responsableRol: "pm" }), item("i2", { responsableRol: "otro" as never })]) });
    expect(v.elementos[0].responsableRol).toBe("pm");
    expect("responsableRol" in v.elementos[1]).toBe(false);
  });

  it("mismasPersonas compara sin importar el orden", () => {
    expect(mismasPersonas(["a", "b"], ["b", "a"])).toBe(true);
    expect(mismasPersonas(["a"], ["a", "b"])).toBe(false);
    expect(mismasPersonas(undefined, [])).toBe(true);
    expect(mismasPersonas(undefined, ["a"])).toBe(false);
  });

  it("planReasignar cambia solo lo marcado cuyo responsable no es ya el de su rol, y avisa de los roles sin persona", () => {
    const roles = { pm: ["P2"], cku: [] as string[] };
    const r = planReasignar([
      { id: "a", responsableRol: "pm", valorResponsable: ["P1"] },
      { id: "b", responsableRol: "pm", valorResponsable: ["P2"] },
      { id: "c", responsableRol: "cku", valorResponsable: ["C1"] },
      { id: "d", responsableRol: null, valorResponsable: ["X"] },
      { id: "e", responsableRol: "pm", valorResponsable: undefined },
    ], roles);
    expect(r.marcados).toBe(4);
    expect(r.cambios).toEqual([{ elementoId: "a", rol: "pm", personas: ["P2"] }, { elementoId: "e", rol: "pm", personas: ["P2"] }]);
    expect(r.sinPersona).toEqual(["cku"]);
  });

  it("planReasignar cambia solo al principal y conserva a los secundarios", () => {
    const r = planReasignar([
      { id: "a", responsableRol: "pm", valorResponsable: ["P1", "S1", "S2"] },
      { id: "b", responsableRol: "pm", valorResponsable: ["P2", "S1"] },
      { id: "c", responsableRol: "pm", valorResponsable: ["S1", "P2"] },
    ], { pm: ["P2"], cku: [] });
    expect(r.cambios).toEqual([
      { elementoId: "a", rol: "pm", personas: ["P2", "S1", "S2"] },
      { elementoId: "c", rol: "pm", personas: ["P2"] },
    ]);
  });
});
