import { describe, expect, it } from "vitest";
import {
  aInstanteGuatemala, ahoraGuatemalaLocal, anioDe, buscarPrioridadPorNombre, compactoNombre, datosNoEncontrada, datosPublicos,
  evmPublico, fechasAGuatemala, horaGuatemala, isoLocal, slugPrioridad, textoDe, type VistaPublica,
} from "./prioridadPublica";
import type { Acuerdo } from "@/features/tableros/dominio/acuerdos";
import type { RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";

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

describe("el enlace", () => {
  it("textoDe decodifica y aguanta un % suelto", () => {
    expect(textoDe("Air%20%26%20Sea")).toBe("Air & Sea");
    expect(textoDe("100%")).toBe("100%");
  });
  it("anioDe: solo cuatro dígitos", () => {
    expect(anioDe("2027")).toBe(2027);
    expect(anioDe("27")).toBeNull();
    expect(anioDe(null)).toBeNull();
    expect(anioDe(["2027"])).toBeNull();
  });
});

describe("enlace de datos (JSON)", () => {
  const ORIGEN = "https://pmo.example";
  const vista = {
    prioridad: { id: "p1", nombre: "Modelo operativo: Air & Sea", corto: "Air & Sea", anio: 2027 },
    sponsor: ["Ana Sponsor"],
    pms: ["Beto PM"],
    pmDeLoLigado: false,
    salud: 0.934,
    ligados: [
      { tipo: "proyecto", codigo: "PM-030", nombre: "Tarifario", pm: "Beto PM", clase: "A", evm: 0.996, fase: "Launch", completo: false },
      { tipo: "pml", codigo: "PML-7", nombre: "Reporte", pm: "Beto PM", clase: "C", evm: null, fase: "Desarrollo", completo: false },
    ],
    avance: { real: 40, plan: 47, spi: 0.85106 },
    resumen: null, metas: null, metaSemana: { cerradosEnTiempo: 0, riesgos: { vencidos: 0, cerradosEnTiempo: 0 } },
    hitos: [], riesgos: [], hoyIso: "2027-01-25", cpm: [],
    generadoAt: "2027-01-25T15:00:00.000Z",
  } satisfies VistaPublica;
  const acuerdo = (id: string, fecha: string, estado: Acuerdo["estado"] = "en curso"): Acuerdo => ({
    id, acuerdo: `Acuerdo ${id}`, responsable: "Gerencia General", responsablePersonaId: null, fecha, estado,
    creadoNombre: "Vista pública", creadoAt: "2027-01-20T15:00:00Z", cerradoNombre: estado === "en curso" ? null : "Ana", cerradoAt: null,
  });
  const acuerdos = [
    acuerdo("a", "2027-01-20"), // ya pasó → vencido
    acuerdo("b", "2027-01-27"), // faltan 2 días → en riesgo
    acuerdo("c", "2027-02-15"), // en curso
    acuerdo("d", "2027-01-10", "cumplido"),
    acuerdo("e", "2027-01-11", "desestimado"),
  ];
  const d = datosPublicos(vista, acuerdos, "2027-01-25", ORIGEN);

  it("EVM con los umbrales de la app (95 / 90) y el texto de la vista", () => {
    expect(evmPublico(0.95)).toEqual({ porcentaje: 95, semaforo: "verde", estado: "En curso" });
    expect(evmPublico(0.896)).toEqual({ porcentaje: 90, semaforo: "amarillo", estado: "En riesgo" }); // se mira el % que se ve
    expect(evmPublico(0.5)).toEqual({ porcentaje: 50, semaforo: "rojo", estado: "Atrasado" });
    expect(evmPublico(null)).toEqual({ porcentaje: null, semaforo: "sin-dato", estado: "Sin dato" });
    expect(d.evm).toEqual({ porcentaje: 93, semaforo: "amarillo", estado: "En riesgo" });
  });

  it("cada Proyecto/PML con su EVM", () => {
    expect(d.proyectos.map((p) => [p.codigo, p.evm.porcentaje, p.evm.semaforo])).toEqual([["PM-030", 100, "verde"], ["PML-7", null, "sin-dato"]]);
  });

  it("avance con el SPI a dos decimales y el semáforo del Status Card", () => {
    expect(d.avance).toEqual({ real: 40, plan: 47, spi: 0.85, semaforo: "amarillo" });
    expect(datosPublicos({ ...vista, avance: null }, [], "2027-01-25", ORIGEN).avance).toBeNull();
  });

  it("acuerdos con el estado del día y su resumen", () => {
    expect(d.acuerdos.lista.map((a) => [a.id, a.estado])).toEqual([
      ["a", "vencido"], ["b", "en riesgo"], ["c", "en curso"], ["d", "cumplido"], ["e", "desestimado"],
    ]);
    expect(d.acuerdos.resumen).toEqual({ total: 5, abiertos: 3, enRiesgo: 1, vencidos: 1, cumplidos: 1, desestimados: 1 });
    expect(d.acuerdos.lista[0]).not.toHaveProperty("responsablePersonaId");
  });

  it("prioridad, enlaces y fechas", () => {
    expect(d.prioridad).toEqual({ id: "p1", nombre: "Modelo operativo: Air & Sea", corto: "Air & Sea", anio: 2027, sponsor: ["Ana Sponsor"], pm: ["Beto PM"] });
    expect(d.enlaces).toEqual({ vista: `${ORIGEN}/prioridad/air-sea`, datos: `${ORIGEN}/prioridad/air-sea/datos` });
    expect([d.hoy, d.calculadoAt]).toEqual(["2027-01-25", "2027-01-25T15:00:00.000Z"]);
  });

  it("cuántos riesgos: abiertos por criticidad, vencidos y los cerrados por estado", () => {
    let n = 0;
    const riesgo = (estado: RiesgoPrioridad["estado"], probabilidad: 1 | 2 | 3, impacto: 1 | 2 | 3, fechaPlan: string | null = null): RiesgoPrioridad => ({
      id: `r${++n}`, numero: n, nombre: `Riesgo ${n}`, probabilidad, impacto, estrategia: "Mitigar", plan: "", fechaPlan, fechaReal: null,
      estado, proyecto: "PM-030", responsable: null,
    });
    const riesgos = [
      riesgo("Identificado", 3, 3, "2027-01-20"), // alta (9) y vencida
      riesgo("En mitigación", 2, 2, "2027-02-01"), // media (4), a tiempo
      riesgo("Identificado", 1, 2), // baja (2), sin fecha
      riesgo("Mitigado", 3, 3),
      riesgo("Cerrado", 1, 1),
      riesgo("Materializado", 2, 3, "2027-01-10"), // vencida pero ya no está abierta: no cuenta como vencida
    ];
    expect(datosPublicos({ ...vista, riesgos }, [], "2027-01-25", ORIGEN).riesgos).toEqual({
      total: 6, abiertos: 3, vencidos: 1, porCriticidad: { alta: 1, media: 1, baja: 1 }, mitigados: 1, cerrados: 1, materializados: 1,
    });
    expect(d.riesgos).toEqual({
      total: 0, abiertos: 0, vencidos: 0, porCriticidad: { alta: 0, media: 0, baja: 0 }, mitigados: 0, cerrados: 0, materializados: 0,
    });
  });

  it("sin una sola prioridad: el motivo y las posibles con sus enlaces", () => {
    const r = datosNoEncontrada({
      tipo: "no-encontrada", texto: "Soporte", motivo: "varias", anio: 2027,
      opciones: [{ nombre: "Soporte GT", corto: "Soporte GT", slug: "soporte-gt" }, { nombre: "Soporte HN", corto: "Soporte HN", slug: "soporte-hn" }],
    }, ORIGEN);
    expect(r.motivo).toBe("varias");
    expect(r.error).toBe("«Soporte» coincide con varias prioridades");
    expect(r.opciones[1]).toEqual({ nombre: "Soporte HN", corto: "Soporte HN", vista: `${ORIGEN}/prioridad/soporte-hn`, datos: `${ORIGEN}/prioridad/soporte-hn/datos` });
  });
});
