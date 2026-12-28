import { describe, expect, it } from "vitest";
import { validarDefinicion } from "./definicion";
import {
  admiteEntregable, columnaTipoSegunFase, eligioEntregable, errorPasos, ITEMS_CIERRE_ENTREGABLE, limpiarPasos, MAX_PASOS, midePorCierre, moverPaso, paqueteDe,
  PAQUETES_ENTREGABLE, PASOS_ENTREGABLE_BASE, PASOS_INNOVACION_BASE, PASOS_OTRO_BASE, PASOS_PROTOTIPO, pasosDe, pasosDelPaquete, pasosInnovacionDe, pasosOtroDe,
} from "./pasos-entregable";

const n = (...nombres: string[]) => nombres.map((nombre) => ({ nombre }));

describe("pasos del entregable de desarrollo", () => {
  it("la lista base trae los 6 pasos de Launch y las 5 actividades de Operación y Resultado, cada uno con su fase (sin Beneficio ni Reporte: son items de Cierre)", () => {
    // 2026-12-28: entra «Envío a desarrollo» y sale «Transición a Mesa de Ayuda» (la lista de la imagen del usuario).
    expect(PASOS_ENTREGABLE_BASE.slice(0, 6).map((p) => p.nombre)).toEqual([
      "Requerimiento terminado", "Envío a desarrollo", "Análisis técnico (Fecha entrega Dev)", "Desarrollo por iteraciones +QA (1)",
      "UAT xCKU", "Salida en vivo",
    ]);
    expect(PASOS_ENTREGABLE_BASE.slice(0, 6).every((p) => p.fase === "L")).toBe(true);
    expect(PASOS_ENTREGABLE_BASE.slice(6).map((p) => `${p.fase} ${p.nombre}`)).toEqual([
      "O Capacitación a Mesa de Ayuda / RtB (Plan de Capacitación)", "O HyperCare / Estabilización",
      "O Traslado del soporte a Mesa de Ayuda / RtB", "O Lecciones aprendidas con el equipo", "R Cierre del entregable",
    ]);
    expect(PASOS_ENTREGABLE_BASE).toHaveLength(11);
  });

  it("sin lista en la plantilla rige la base; con lista (aunque vacía) rige la de la plantilla", () => {
    expect(pasosDe(null)).toEqual([...PASOS_ENTREGABLE_BASE]);
    expect(pasosDe({})).toEqual([...PASOS_ENTREGABLE_BASE]);
    expect(pasosDe({ pasosEntregable: n("Solo uno") })).toEqual(n("Solo uno"));
    expect(pasosDe({ pasosEntregable: [] })).toEqual([]);
    const copia = pasosDe({});
    copia.push({ nombre: "x" });
    copia[0].nombre = "cambiado";
    expect(PASOS_ENTREGABLE_BASE).toHaveLength(11); // la base no se muta
    expect(PASOS_ENTREGABLE_BASE[0].nombre).toBe("Requerimiento terminado");
  });

  it("un entregable «Otro» (no de desarrollo) lleva solo «Lecciones aprendidas con el equipo»; la plantilla puede cambiarlo (incluso a vacío)", () => {
    expect(PASOS_OTRO_BASE.map((p) => p.nombre)).toEqual(["Lecciones aprendidas con el equipo"]);
    expect(pasosOtroDe(null)).toEqual([...PASOS_OTRO_BASE]);
    expect(pasosOtroDe({})).toEqual([...PASOS_OTRO_BASE]);
    expect(pasosOtroDe({ pasosEntregableOtro: n("Cierre", "Lecciones") })).toEqual(n("Cierre", "Lecciones"));
    expect(pasosOtroDe({ pasosEntregableOtro: [] })).toEqual([]);
    pasosOtroDe({}).push({ nombre: "x" });
    expect(PASOS_OTRO_BASE).toHaveLength(1); // la base no se muta
    // Es independiente de la lista de desarrollo: una plantilla con solo «Otro» sigue con la base de desarrollo.
    const soloOtro = validarDefinicion({ grupos: [{ clave: "g", titulo: "G" }], pasosEntregableOtro: ["x"] });
    expect(pasosDe(soloOtro)).toEqual([...PASOS_ENTREGABLE_BASE]);
    const base = { grupos: [{ clave: "g", titulo: "G" }] };
    expect(validarDefinicion({ ...base, pasosEntregableOtro: ["a", "a", " b "] }).pasosEntregableOtro).toEqual(n("a", "b"));
    expect("pasosEntregableOtro" in validarDefinicion(base)).toBe(false);
  });

  it("Innovación: nace con los 3 pasos del prototipo AL INICIO y luego los de desarrollo, pero es una lista independiente", () => {
    expect(PASOS_PROTOTIPO.map((p) => p.nombre)).toEqual(["Presentación Prototipo", "Fixes al Prototipo", "Visto bueno del prototipo"]);
    expect(PASOS_PROTOTIPO.every((p) => p.fase === "L" && !p.rol && !p.persona)).toBe(true);
    expect(PASOS_INNOVACION_BASE.map((p) => p.nombre)).toEqual([...PASOS_PROTOTIPO, ...PASOS_ENTREGABLE_BASE].map((p) => p.nombre));
    expect(PASOS_INNOVACION_BASE).toHaveLength(14);
    expect(pasosInnovacionDe(null)).toEqual([...PASOS_INNOVACION_BASE]);
    expect(pasosInnovacionDe({})).toEqual([...PASOS_INNOVACION_BASE]);
    // Independiente: cambiar la lista de desarrollo de la plantilla NO mueve la de innovación…
    expect(pasosDelPaquete({ pasosEntregable: n("A", "B") }, "innovacion")).toEqual([...PASOS_INNOVACION_BASE]);
    // …y con lista propia (aunque vacía) manda la suya.
    expect(pasosDelPaquete({ pasosEntregable: n("A"), pasosEntregableInnovacion: n("X") }, "innovacion")).toEqual(n("X"));
    expect(pasosInnovacionDe({ pasosEntregableInnovacion: [] })).toEqual([]);
    pasosInnovacionDe({})[0].nombre = "cambiado";
    expect(PASOS_INNOVACION_BASE[0].nombre).toBe("Presentación Prototipo"); // la base no se muta
    const base = { grupos: [{ clave: "g", titulo: "G" }] };
    expect(validarDefinicion({ ...base, pasosEntregableInnovacion: ["a", "A", " b "] }).pasosEntregableInnovacion).toEqual(n("a", "b"));
    expect("pasosEntregableInnovacion" in validarDefinicion(base)).toBe(false);
  });

  it("el paquete del entregable: desarrollo, innovación u otro (y el formato de antes, desarrollo: false); desarrollo e innovación miden en Cierre", () => {
    expect(PAQUETES_ENTREGABLE.map((p) => p.clave)).toEqual(["desarrollo", "innovacion", "otro"]);
    expect(paqueteDe({ paquete: "innovacion" })).toBe("innovacion");
    expect(paqueteDe({ paquete: "otro" })).toBe("otro");
    expect(paqueteDe({ paquete: "x" })).toBeNull();
    expect(paqueteDe({ desarrollo: false })).toBe("otro");
    expect(paqueteDe({ desarrollo: true })).toBe("desarrollo");
    expect(paqueteDe({})).toBe("desarrollo");
    expect(midePorCierre("desarrollo")).toBe(true);
    expect(midePorCierre("innovacion")).toBe(true);
    expect(midePorCierre("otro")).toBe(false);
    const def = { pasosEntregable: n("D"), pasosEntregableOtro: n("O"), pasosEntregableInnovacion: n("I") };
    expect(pasosDelPaquete(def, "desarrollo")).toEqual(n("D"));
    expect(pasosDelPaquete(def, "otro")).toEqual(n("O"));
    expect(pasosDelPaquete(def, "innovacion")).toEqual(n("I"));
  });

  it("limpia: recorta, quita vacíos y repetidos (sin importar mayúsculas) y respeta el tope", () => {
    expect(limpiarPasos(["  A  ", "", "a", "B", 3, null, "b  c", "b   c"])).toEqual(n("A", "B", "b c"));
    expect(limpiarPasos("no es lista")).toBeNull();
    expect(limpiarPasos(Array.from({ length: 50 }, (_, i) => `Paso ${i}`))).toHaveLength(MAX_PASOS);
  });

  it("conserva la fase de cada paso (solo L, O o R) y acepta también el texto solo (listas de antes)", () => {
    expect(limpiarPasos([{ nombre: " A ", fase: "O" }, { nombre: "B", fase: "X" }, { nombre: "C" }, "D", { fase: "L" }, { nombre: "a", fase: "R" }]))
      .toEqual([{ nombre: "A", fase: "O" }, { nombre: "B" }, { nombre: "C" }, { nombre: "D" }]);
  });

  it("el responsable de un paso: cuatro pasos (Capacitación, Traslado, Lecciones y Cierre del entregable) son del PM del proyecto; los items de Cierre llevan a César Vásquez y al PM", () => {
    const por = (nombre: string) => PASOS_ENTREGABLE_BASE.find((p) => p.nombre === nombre)!;
    expect(por("Cierre del entregable")).toMatchObject({ rol: "pm" });
    const delPm = ["Capacitación a Mesa de Ayuda / RtB (Plan de Capacitación)", "Traslado del soporte a Mesa de Ayuda / RtB", "Lecciones aprendidas con el equipo", "Cierre del entregable"];
    expect(PASOS_ENTREGABLE_BASE.filter((p) => p.rol === "pm").map((p) => p.nombre)).toEqual(delPm);
    expect(PASOS_OTRO_BASE).toEqual([{ nombre: "Lecciones aprendidas con el equipo", fase: "O", rol: "pm" }]);
    expect(PASOS_ENTREGABLE_BASE.filter((p) => p.rol || p.persona)).toHaveLength(4); // los demás pasos nacen sin responsable
    // Beneficio y Reporte ya no son pasos del entregable: son items del grupo Cierre, y cada entregable les agrega un subelemento.
    expect(PASOS_ENTREGABLE_BASE.some((p) => /beneficio/i.test(p.nombre))).toBe(false);
    expect(ITEMS_CIERRE_ENTREGABLE).toEqual([
      { nombre: "Beneficio confirmado mes 1 (real vs BC)", fase: "R", persona: "César Vásquez" },
      { nombre: "Reporte de beneficio a GG / Sponsor", fase: "R", rol: "pm" },
    ]);
    // La plantilla los conserva (limpios): el rol solo si es PM/CKU; la persona recortada.
    expect(limpiarPasos([{ nombre: "A", rol: "cku" }, { nombre: "B", rol: "sponsor" }, { nombre: "C", persona: "  Ana   Pérez " }, { nombre: "D", persona: "  " }]))
      .toEqual([{ nombre: "A", rol: "cku" }, { nombre: "B" }, { nombre: "C", persona: "Ana Pérez" }, { nombre: "D" }]);
  });

  it("mueve un paso arriba o abajo y no se sale de la lista", () => {
    const l = ["a", "b", "c"];
    expect(moverPaso(l, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moverPaso(l, 1, 1)).toEqual(["a", "c", "b"]);
    expect(moverPaso(l, 0, -1)).toBe(l);
    expect(moverPaso(l, 2, 1)).toBe(l);
    expect(l).toEqual(["a", "b", "c"]);
  });

  it("detecta vacíos y repetidos al editar", () => {
    expect(errorPasos(n("a", "b"))).toBeNull();
    expect(errorPasos(n("a", " "))).toMatch(/vacío/);
    expect(errorPasos(n("a", "A"))).toMatch(/repetidos/);
  });

  it("la definición de una plantilla conserva sus pasos (limpios) y sin ellos no inventa la clave", () => {
    const base = { grupos: [{ clave: "g", titulo: "G" }] };
    expect(validarDefinicion({ ...base, pasosEntregable: ["x", "x", " y "] }).pasosEntregable).toEqual(n("x", "y"));
    expect(validarDefinicion({ ...base, pasosEntregable: [{ nombre: "x", fase: "R" }] }).pasosEntregable).toEqual([{ nombre: "x", fase: "R" }]);
    expect(validarDefinicion({ ...base, pasosEntregable: [] }).pasosEntregable).toEqual([]);
    expect("pasosEntregable" in validarDefinicion(base)).toBe(false);
    expect("pasosEntregable" in validarDefinicion({ ...base, pasosEntregable: "mal" })).toBe(false);
  });
});

describe("eligioEntregable", () => {
  const lista = { rol: "tipo_elemento", tipo: "dropdown", config: { multiple: false, opciones: [{ id: "1", texto: "Hito" }, { id: "2", texto: "Entregable" }, { id: "3", texto: "Actividad" }] } };
  it("es verdadero al elegir la opción «Entregable» (id suelto o lista de ids)", () => {
    expect(eligioEntregable(lista, ["2"])).toBe(true);
    expect(eligioEntregable(lista, "2")).toBe(true);
  });
  it("es falso con otras opciones, sin valor o en otra columna", () => {
    expect(eligioEntregable(lista, ["1"])).toBe(false);
    expect(eligioEntregable(lista, null)).toBe(false);
    expect(eligioEntregable({ ...lista, rol: null }, ["2"])).toBe(false);
    expect(eligioEntregable({ ...lista, tipo: "texto" }, ["2"])).toBe(false);
  });
  it("también en un Status, sin importar mayúsculas", () => {
    const st = { rol: "tipo_elemento", tipo: "status", config: { etiquetas: [{ id: "7", texto: "ENTREGABLE", color: "#000000", categoria: "en_curso" }] } };
    expect(eligioEntregable(st, "7")).toBe(true);
  });
});

describe("Tipo según la fase (Entregable solo en Launch)", () => {
  const lista = { rol: "tipo_elemento", tipo: "dropdown", config: { multiple: false, opciones: [{ id: "1", texto: "Hito" }, { id: "2", texto: "Entregable" }, { id: "3", texto: "Actividad" }] } };
  const textos = (c: { config: unknown }) => (c.config as { opciones: { texto: string }[] }).opciones.map((o) => o.texto);

  it("solo Launch (L) o un grupo sin fase admiten «Entregable»", () => {
    expect(admiteEntregable("L")).toBe(true);
    expect(admiteEntregable(null)).toBe(true);
    for (const f of ["V", "A", "O", "R"]) expect(admiteEntregable(f)).toBe(false);
  });
  it("en Launch salen las 3 opciones; en las demás fases solo Hito y Actividad", () => {
    expect(columnaTipoSegunFase(lista, "L", null)).toBe(lista);
    expect(textos(columnaTipoSegunFase(lista, "O", null))).toEqual(["Hito", "Actividad"]);
    expect(textos(columnaTipoSegunFase(lista, "V", ["1"]))).toEqual(["Hito", "Actividad"]);
  });
  it("si el elemento ya es «Entregable» fuera de Launch, la opción se sigue viendo (para poder cambiarla)", () => {
    expect(textos(columnaTipoSegunFase(lista, "O", ["2"]))).toEqual(["Hito", "Entregable", "Actividad"]);
  });
  it("no toca otras columnas ni la configuración original", () => {
    const otra = { ...lista, rol: null };
    expect(columnaTipoSegunFase(otra, "O", null)).toBe(otra);
    columnaTipoSegunFase(lista, "O", null);
    expect(textos(lista)).toHaveLength(3);
  });
  it("también con la columna Tipo como Status (etiquetas)", () => {
    const status = { rol: "tipo_elemento", tipo: "status", config: { etiquetas: [{ id: "a", texto: "Entregable" }, { id: "b", texto: "Hito" }] } };
    expect((columnaTipoSegunFase(status, "A", "b").config as { etiquetas: { texto: string }[] }).etiquetas.map((e) => e.texto)).toEqual(["Hito"]);
  });
});
