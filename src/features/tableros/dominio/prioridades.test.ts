import { describe, expect, it } from "vitest";
import {
  anioPorDefecto, armarPrioridades, esSponsorDeAlguna, prioridadDelProyecto, prioridadesVisibles, sponsorsDe, veLaPrioridad, type EntradaPrioridades,
} from "./prioridades";
import type { Columna, Elemento, Grupo, TableroCompleto } from "./tablero";

// UUIDs de prueba (los tipos Persona y Relación solo aceptan UUID).
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const EST = u(1), INI = u(2), PML = u(3);
const ANA = u(10), LUIS = u(11);

const col = (id: string, titulo: string, tipo: string, config: unknown = {}, orden = 0): Columna =>
  ({ id, nivel: "item", titulo, tipo, rol: null, config, orden, ancho: null, oculta: false });
const grupo = (id: string, titulo: string, orden = 0): Grupo => ({ id, titulo, color: null, orden, fase: null });
const el = (id: string, nombre: string, valores: Record<string, unknown>, grupoId = "g", orden = 0, mondayItemId: string | null = null): Elemento =>
  ({ id, grupoId, parentId: null, nombre, orden, valores, responsables: [], mondayItemId, actualizadoAt: "" });
const tablero = (id: string, columnas: Columna[], elementos: Elemento[], grupos: Grupo[] = [grupo("g", "Grupo")]): TableroCompleto => ({
  tablero: { id, nombre: id, codigo: null, categoria: "", descripcion: null, plantillaId: null, mondayBoardId: null, actualizadoAt: "" },
  grupos, columnas, elementos,
});

// Tablero Estrategia: Año, Nombre corto, Sponsor, PM, Iniciativas ligadas, PML ligados.
const C = { anio: u(100), corto: u(101), sponsor: u(102), pm: u(103), iniLig: u(104), pmlLig: u(105) };
const colsEst = [
  col(C.anio, "Año", "numero"), col(C.corto, "Nombre corto", "texto"),
  col(C.sponsor, "Sponsor", "persona"), col(C.pm, "PM", "persona"),
  col(C.iniLig, "Iniciativas ligadas", "relacion", { tableroId: INI, multiple: true }),
  col(C.pmlLig, "PML ligados", "relacion", { tableroId: PML, multiple: true }),
];
const ROAD = u(200), ADUANA = u(201), VIEJA = u(202);

// Iniciativas: Ini ID (autonúmero), Project ID, Status y la relación a Estrategia.
const I = { iniId: u(300), pid: u(301), est: u(302), status: u(303) };
const colsIni = [
  col(I.iniId, "Ini ID", "autonumero", { prefijo: "IN-" }), col(I.pid, "Project ID", "texto"),
  col(I.est, "Estrategia 🔝", "relacion", { tableroId: EST, multiple: false }),
  col(I.status, "Status", "status", { etiquetas: [{ id: "0", texto: "New", color: "#ccc", categoria: "en_curso" }] }),
];
const INI_ROAD_2026 = u(400), INI_NUEVA = u(401), INI_DESDE_APP = u(402), INI_SIN_PROY = u(403);

// PML: relación (múltiple) a Estrategia.
const P = { est: u(500) };
const colsPml = [col(P.est, "Estrategia 🔝", "relacion", { tableroId: EST, multiple: true })];
const PML_A = u(600), PML_B = u(601);

function entrada(): EntradaPrioridades {
  return {
    estrategia: tablero(EST, colsEst, [
      el(VIEJA, "Optimización Transporte", { [C.anio]: 2026 }, "g26", 0),
      el(ROAD, "Road: modelo y crecimiento", {
        [C.anio]: 2027, [C.corto]: "Road", [C.sponsor]: [ANA], [C.pm]: [LUIS], [C.iniLig]: [INI_ROAD_2026], [C.pmlLig]: [PML_B],
      }, "g27", 1),
      el(ADUANA, "Aduana digital", { [C.anio]: 2027 }, "g27", 0),
    ], [grupo("g26", "Estrategias 2026", 0), grupo("g27", "Estrategias 2027", 1)]),
    iniciativas: tablero(INI, colsIni, [
      // Proyecto que sigue de 2026: su estrategia es la VIEJA; se liga a Road a mano.
      el(INI_ROAD_2026, "ROAD", { [I.iniId]: "IN-011", [I.pid]: "pm-011", [I.est]: [VIEJA] }),
      // Nueva de 2027 con Project ID: automática.
      el(INI_NUEVA, "Ruta piloto", { [I.iniId]: "IN-200", [I.pid]: "PM-030", [I.est]: [ROAD] }),
      // Nació en la app: su proyecto se encuentra por desde_iniciativa.
      el(INI_DESDE_APP, "Tarifas Road", { [I.iniId]: "IN-201", [I.est]: [ROAD] }),
      // Aún sin proyecto.
      el(INI_SIN_PROY, "Flota eléctrica", { [I.iniId]: "IN-202", [I.est]: [ROAD], [I.status]: "0" }, "gNuevas"),
    ], [grupo("g", "Aprobadas"), grupo("gNuevas", "Nuevas Iniciativas")]),
    pml: tablero(PML, colsPml, [
      el(PML_A, "Reporte de viajes", { [P.est]: [ROAD, VIEJA] }, "g", 0, "12345"),
      el(PML_B, "Ajuste de tarifas", { [P.est]: [VIEJA] }),
    ]),
    proyectos: [
      { codigo: "PM-011", desdeIniciativa: null },
      { codigo: "PM-030", desdeIniciativa: null },
      { codigo: "PM-031", desdeIniciativa: "in-201" },
    ],
    personas: new Map([[ANA, "Ana López"], [LUIS, "Luis Pérez"]]),
  };
}

describe("armarPrioridades", () => {
  it("toma solo las estrategias del año, en el orden del tablero, con nombre corto, Sponsor y PM", () => {
    const r = armarPrioridades(entrada(), 2027, 2026);
    expect(r.anio).toBe(2027);
    expect(r.anios).toEqual([2027, 2026]);
    expect(r.prioridades.map((p) => p.corto)).toEqual(["Aduana digital", "Road"]); // sin nombre corto → el nombre
    const road = r.prioridades[1];
    expect(road.sponsor).toEqual(["Ana López"]);
    expect(road.pm).toEqual(["Luis Pérez"]);
  });

  it("liga proyectos por Project ID, por la iniciativa de origen y a mano, sin tocar la estrategia original", () => {
    const road = armarPrioridades(entrada(), 2027, 2026).prioridades[1];
    expect(road.proyectos).toEqual(["PM-011", "PM-030", "PM-031"]);
    expect(road.iniciativasSinProyecto).toEqual([
      { id: INI_SIN_PROY, iniId: "IN-202", nombre: "Flota eléctrica", grupo: "Nuevas Iniciativas", status: "New" },
    ]);
  });

  it("liga PML automáticos (relación múltiple) y a mano, con el id que usa el dashboard", () => {
    const road = armarPrioridades(entrada(), 2027, 2026).prioridades[1];
    expect(road.pml).toEqual(["12345", PML_B]);
  });

  it("un Project ID que no es de ningún proyecto vigente no cuenta: la iniciativa queda sin proyecto", () => {
    const e = entrada();
    e.proyectos = e.proyectos.filter((p) => p.codigo !== "PM-030");
    const road = armarPrioridades(e, 2027, 2026).prioridades[1];
    expect(road.proyectos).toEqual(["PM-011", "PM-031"]);
    expect(road.iniciativasSinProyecto.map((i) => i.nombre)).toEqual(["Ruta piloto", "Flota eléctrica"]);
  });

  it("año pedido que no existe → el año por defecto; sin columna Año → nada", () => {
    expect(armarPrioridades(entrada(), 1999, 2026).anio).toBe(2027);
    const e = entrada();
    e.estrategia = { ...e.estrategia, columnas: e.estrategia.columnas.filter((c) => c.titulo !== "Año") };
    expect(armarPrioridades(e, null, 2026)).toEqual({ anio: null, anios: [], prioridades: [], soloSponsor: false });
  });

  it("con una prioridad pedida (enlace de la campanita) y sin año: el año de esa prioridad", () => {
    expect(armarPrioridades(entrada(), null, 2026, { prioridadId: VIEJA }).anio).toBe(2026);
    expect(armarPrioridades(entrada(), null, 2026, { prioridadId: ADUANA }).anio).toBe(2027);
    expect(armarPrioridades(entrada(), null, 2026, { prioridadId: "no-existe" }).anio).toBe(2027); // el año por defecto
    expect(armarPrioridades(entrada(), 2027, 2026, { prioridadId: VIEJA }).anio).toBe(2027); // el año elegido manda
  });

  it("sin tableros de Iniciativas ni PML solo trae lo del tablero Estrategia", () => {
    const e = { ...entrada(), iniciativas: null, pml: null };
    const road = armarPrioridades(e, 2027, 2026).prioridades[1];
    expect(road.proyectos).toEqual([]);
    expect(road.pml).toEqual([]);
  });
});

describe("Prioridad GG puesta a mano en el tablero del proyecto", () => {
  const conAMano = () => {
    const e = entrada();
    e.proyectos = [...e.proyectos, { codigo: "pm-2710", desdeIniciativa: null, estrategiaId: ADUANA }, { codigo: "PM-030", desdeIniciativa: null, estrategiaId: ROAD }];
    return e;
  };

  it("suma el proyecto a esa prioridad y lo marca como «a mano» solo si no llegaba por una iniciativa", () => {
    const [aduana, road] = armarPrioridades(conAMano(), 2027, 2026).prioridades;
    expect(aduana.proyectos).toEqual(["PM-2710"]);
    expect(aduana.proyectosAMano).toEqual(["PM-2710"]);
    // PM-030 ya llegaba a Road por su iniciativa: no se repite ni cuenta como a mano.
    expect(road.proyectos).toEqual(["PM-011", "PM-030", "PM-031"]);
    expect(road.proyectosAMano).toEqual([]);
  });

  it("prioridadDelProyecto: por iniciativa, a mano y las opciones (del año más nuevo al más viejo)", () => {
    const e = conAMano();
    const r = prioridadDelProyecto(e, "PM-2710", ADUANA);
    expect(r.porIniciativa).toEqual([]);
    expect(r.aMano).toEqual({ id: ADUANA, nombre: "Aduana digital", corto: "Aduana digital", anio: 2027 });
    expect(r.opciones.map((o) => o.id)).toEqual([ADUANA, ROAD, VIEJA]);

    const pm011 = prioridadDelProyecto(e, "pm-011", null);
    expect(pm011.porIniciativa.map((p) => p.corto)).toEqual(["Optimización Transporte", "Road"]);
    expect(pm011.aMano).toBeNull();
    // Una prioridad que ya no existe (o sin Año) no cuenta.
    expect(prioridadDelProyecto(e, "PM-999", u(999)).aMano).toBeNull();
  });
});

describe("cada Sponsor ve solo sus prioridades (2026-12-29)", () => {
  it("con la acción de ver todas: todas, y soloSponsor = false", () => {
    const r = armarPrioridades(entrada(), 2027, 2026);
    expect(r.prioridades.map((p) => p.corto)).toEqual(["Aduana digital", "Road"]);
    expect(r.soloSponsor).toBe(false);
  });

  it("un Sponsor: solo las suyas, y solo los años donde tiene alguna", () => {
    const r = armarPrioridades(entrada(), null, 2026, { alcance: { todas: false, personaId: ANA } });
    expect(r).toMatchObject({ anio: 2027, anios: [2027], soloSponsor: true });
    expect(r.prioridades.map((p) => p.corto)).toEqual(["Road"]);
    expect(r.prioridades[0].sponsorIds).toEqual([ANA]);
  });

  it("quien no es Sponsor de ninguna (o no está en el directorio) no ve nada", () => {
    expect(armarPrioridades(entrada(), 2027, 2026, { alcance: { todas: false, personaId: LUIS } }))
      .toEqual({ anio: null, anios: [], prioridades: [], soloSponsor: true });
    expect(prioridadesVisibles(entrada(), { todas: false, personaId: null })).toEqual([]);
  });

  it("un enlace a una prioridad que no es suya no la abre: cae en las suyas", () => {
    const r = armarPrioridades(entrada(), null, 2026, { prioridadId: VIEJA, alcance: { todas: false, personaId: ANA } });
    expect(r.anio).toBe(2027);
    expect(r.prioridades.map((p) => p.id)).toEqual([ROAD]);
  });

  it("sponsorsDe y veLaPrioridad sirven para revisar una sola prioridad", () => {
    const est = entrada().estrategia;
    expect(sponsorsDe(est, ROAD)).toEqual([ANA]);
    expect(sponsorsDe(est, ADUANA)).toEqual([]);
    expect(sponsorsDe(est, "no-existe")).toEqual([]);
    expect(veLaPrioridad({ todas: false, personaId: ANA }, { sponsorIds: sponsorsDe(est, ROAD) })).toBe(true);
    expect(veLaPrioridad({ todas: false, personaId: LUIS }, { sponsorIds: sponsorsDe(est, ROAD) })).toBe(false);
    expect(veLaPrioridad({ todas: true }, { sponsorIds: [] })).toBe(true);
  });

  it("esSponsorDeAlguna: Sponsor de alguna prioridad sí; quien solo es PM, o nadie, no", () => {
    const est = entrada().estrategia;
    expect(esSponsorDeAlguna(est, ANA)).toBe(true);
    expect(esSponsorDeAlguna(est, LUIS)).toBe(false); // es PM de Road, no Sponsor
    expect(esSponsorDeAlguna(est, "no-existe")).toBe(false);
  });
});

describe("anioPorDefecto", () => {
  it("el más nuevo sin pasar del año que viene", () => {
    expect(anioPorDefecto([2027, 2026], 2026)).toBe(2027);
    expect(anioPorDefecto([2028, 2027, 2026], 2026)).toBe(2027);
    expect(anioPorDefecto([2026, 2025], 2026)).toBe(2026);
    expect(anioPorDefecto([2030, 2029], 2026)).toBe(2029);
    expect(anioPorDefecto([], 2026)).toBeNull();
  });
});
