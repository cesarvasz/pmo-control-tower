import { describe, expect, it } from "vitest";
import {
  aInstanteGuatemala, ahoraGuatemalaLocal, buscarPrioridadPorNombre, compactoNombre, fechasAGuatemala, horaGuatemala, isoLocal,
  slugPrioridad,
} from "./prioridadPublica";

// Las prioridades 2027 del tablero Estrategia (nombre corto y nombre), tal como están en la base.
const P = [
  { id: "a1", corto: "Aduana", nombre: "Aduana digital y defensa del negocio aduanero" },
  { id: "c1", corto: "CediSur", nombre: "CEDI Sur y warehousing" },
  { id: "c2", corto: "Cuentas regionales", nombre: "Cuentas regionales y poder de compra" },
  { id: "r1", corto: "Road", nombre: "Road: modelo y crecimiento" },
  { id: "s1", corto: "Air & Sea", nombre: "Modelo operativo: Air & Sea, promesa de servicio y estándar regional" },
  { id: "f1", corto: "FI BackOffice", nombre: "Simplificar Backoffice" },
  { id: "f2", corto: "FI 360", nombre: "Finanzas 360" },
  { id: "g1", corto: "Soporte GT", nombre: "Soporte GT" },
  { id: "h1", corto: "Soporte HN", nombre: "Soporte HN" },
];
const id = (texto: string) => buscarPrioridadPorNombre(P, texto).prioridad?.id ?? null;

describe("compactoNombre / slugPrioridad", () => {
  it("quita tildes, mayúsculas, espacios y signos", () => {
    expect(compactoNombre("Air & Sea")).toBe("airsea");
    expect(compactoNombre("  CEDI Súr ")).toBe("cedisur");
    expect(compactoNombre("air-sea")).toBe("airsea");
  });
  it("arma el texto del enlace", () => {
    expect(slugPrioridad("Air & Sea")).toBe("air-sea");
    expect(slugPrioridad("FI BackOffice")).toBe("fi-backoffice");
    expect(slugPrioridad("Cuentas regionales")).toBe("cuentas-regionales");
    expect(slugPrioridad("Estándar: ¡regional!")).toBe("estandar-regional");
  });
});

describe("buscarPrioridadPorNombre", () => {
  it("por nombre corto, como venga escrito", () => {
    expect(id("Aduana")).toBe("a1");
    expect(id("aduana")).toBe("a1");
    expect(id("CediSur")).toBe("c1");
    expect(id("Air & Sea")).toBe("s1");
    expect(id("air-sea")).toBe("s1");
    expect(id("FI BackOffice")).toBe("f1");
    expect(id("fi-backoffice")).toBe("f1");
  });

  it("por nombre completo", () => {
    expect(id("CEDI Sur y warehousing")).toBe("c1");
    expect(id("Road: modelo y crecimiento")).toBe("r1");
  });

  it("por su id", () => {
    expect(id("f2")).toBe("f2");
  });

  it("por el inicio del nombre cuando solo una empieza así (la otra plataforma dice «Cuentas»)", () => {
    expect(id("Cuentas")).toBe("c2");
    expect(id("Finanzas")).toBe("f2");
  });

  it("por una parte del nombre cuando solo una la contiene", () => {
    expect(id("warehousing")).toBe("c1");
    expect(id("backoffice")).toBe("f1");
  });

  it("si varias empatan no adivina: devuelve esas como opciones", () => {
    const r = buscarPrioridadPorNombre(P, "Soporte");
    expect(r.prioridad).toBeNull();
    expect(r.prioridad === null && r.motivo).toBe("varias");
    expect(r.prioridad === null && r.opciones.map((p) => p.id)).toEqual(["g1", "h1"]);
  });

  it("exacto gana a los que solo empiezan igual", () => {
    const conPrefijo = [...P, { id: "a2", corto: "Aduana GT", nombre: "Aduana Guatemala" }];
    expect(buscarPrioridadPorNombre(conPrefijo, "Aduana").prioridad?.id).toBe("a1");
  });

  it("muy corto para el inicio o una parte: no se acepta", () => {
    expect(id("ro")).toBeNull(); // 2 letras: ni inicio ni parte
    expect(id("sea")).toBeNull(); // 3 letras: no empieza ninguna así y es poco para buscar como parte
  });

  it("vacío o sin coincidencias: sin prioridad y con todas como opciones", () => {
    const vacia = buscarPrioridadPorNombre(P, "  ¿? ");
    expect(vacia.prioridad === null && vacia.motivo).toBe("vacia");
    const nada = buscarPrioridadPorNombre(P, "Marte");
    expect(nada.prioridad === null && nada.motivo).toBe("no-existe");
    expect(nada.prioridad === null && nada.opciones).toHaveLength(P.length);
  });
});

describe("fechas del servidor a Guatemala", () => {
  it("ahoraGuatemalaLocal: los campos locales son la hora de Guatemala (UTC−6)", () => {
    const d = ahoraGuatemalaLocal(new Date("2027-01-26T03:30:00Z")); // 25/01 21:30 en Guatemala
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2027, 0, 25, 21, 30]);
    expect(isoLocal(d)).toBe("2027-01-25");
  });

  it("horaGuatemala: 12 horas con a. m. / p. m., en hora de Guatemala", () => {
    expect(horaGuatemala("2027-01-25T21:57:00Z")).toBe("3:57 p. m.");
    expect(horaGuatemala("2027-01-25T06:05:00Z")).toBe("12:05 a. m.");
    expect(horaGuatemala("2027-01-25T18:00:00Z")).toBe("12:00 p. m.");
    expect(horaGuatemala("no es fecha")).toBe("—");
  });

  it("aInstanteGuatemala: la medianoche local pasa a la medianoche de Guatemala", () => {
    expect(aInstanteGuatemala(new Date(2027, 0, 25)).toISOString()).toBe("2027-01-25T06:00:00.000Z");
  });

  it("fechasAGuatemala: cambia las fechas a cualquier profundidad y deja lo demás igual", () => {
    const r = fechasAGuatemala({ a: 1, b: "x", c: null, d: [{ f: new Date(2027, 0, 25, 9, 15) }], e: { g: new Date(2027, 1, 1) } });
    expect(r.a).toBe(1);
    expect(r.b).toBe("x");
    expect(r.c).toBeNull();
    expect(r.d[0].f.toISOString()).toBe("2027-01-25T15:15:00.000Z");
    expect(r.e.g.toISOString()).toBe("2027-02-01T06:00:00.000Z");
  });
});
