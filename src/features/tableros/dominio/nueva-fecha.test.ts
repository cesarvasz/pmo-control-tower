import { describe, expect, it } from "vitest";
import {
  aprobadoresDe, busquedaDeSponsor, leerComentario, leerDetalle, MAX_COMENTARIO, leerMotivoRechazo, leerSolicitud, marcaDeCelda, MAX_DETALLE, MENSAJE_DETALLE, MIN_RAZON, nombresDe, nuevaFechaConAprobacion,
  opcionResponsableAtraso, pideDetalle, puedeResolver, solicitudesDeCelda, sponsorIdsDeIniciativa, textoResponsableAtraso, tienePersona, type EstadoSolicitud,
} from "./nueva-fecha";

const RAZON = "El proveedor entregó tarde el ambiente de pruebas.";
const ERROR_ROL = "Elige el responsable del atraso (PM, CKU, Sponsor o Desarrollador)";

describe("nuevaFechaConAprobacion", () => {
  it("solo la New Limit Date de un proyecto", () => {
    const app = { categoria: "proyecto" };
    expect(nuevaFechaConAprobacion(app, { rol: "nueva_fecha_limite" })).toBe(true);
    expect(nuevaFechaConAprobacion({ categoria: "proyecto" }, { rol: "nueva_fecha_limite" })).toBe(true);
    expect(nuevaFechaConAprobacion(app, { rol: "fecha_limite" })).toBe(false);
    expect(nuevaFechaConAprobacion(app, { rol: null })).toBe(false);
    // Otras categorías: sin cambio.
    expect(nuevaFechaConAprobacion({ categoria: "iniciativas" }, { rol: "nueva_fecha_limite" })).toBe(false);
  });
});

describe("leerSolicitud", () => {
  const ok = { fecha: "2027-02-15", razon: RAZON, responsableRol: "cku" };

  it("acepta fecha, razón y rol responsable (limpios)", () => {
    expect(leerSolicitud({ ...ok, razon: `  ${RAZON}\n\n\n\nMás detalle  ` }, null)).toEqual({
      datos: { fecha: "2027-02-15", razon: `${RAZON}\n\nMás detalle`, responsableRol: "cku", responsableDetalle: null }, errores: [],
    });
    for (const rol of ["pm", "cku", "sponsor"]) expect(leerSolicitud({ ...ok, responsableRol: rol }, null).datos?.responsableRol).toBe(rol);
  });

  it("dice todo lo que falta", () => {
    const r = leerSolicitud({ fecha: "15/02/2027", razon: "corta", responsableRol: " " }, null);
    expect(r.datos).toBeNull();
    expect(r.errores).toEqual(["Elige la nueva fecha", `Explica la razón del cambio (mínimo ${MIN_RAZON} caracteres)`, ERROR_ROL]);
  });

  it("el responsable es un ROL de la lista (PM, CKU, Sponsor): una persona, un id o un rol desconocido no valen", () => {
    for (const malo of ["pku", "Ana López", "a1b2c3d4-0000-4000-8000-000000000000", ""]) {
      expect(leerSolicitud({ ...ok, responsableRol: malo }, null).errores).toEqual([ERROR_ROL]);
    }
    expect(leerSolicitud({ fecha: ok.fecha, razon: ok.razon, responsableId: "p-1" }, null).errores).toEqual([ERROR_ROL]);
  });

  it("textoResponsableAtraso: el rol con su nombre; sin persona, solo el rol; las solicitudes de antes (sin rol) muestran la persona elegida", () => {
    expect(textoResponsableAtraso("cku", "Ana López")).toBe("CKU · Ana López");
    expect(textoResponsableAtraso("sponsor", "Ana López y Luis Pérez")).toBe("Sponsor · Ana López y Luis Pérez");
    expect(textoResponsableAtraso("pm", "")).toBe("PM");
    expect(textoResponsableAtraso(null, "Marta Díaz")).toBe("Marta Díaz");
  });

  describe("Desarrollador: otro desarrollo afectó a este", () => {
    const dev = { ...ok, responsableRol: "desarrollador" };

    it("pide el texto de qué desarrollo lo afectó (obligatorio, mínimo 5 caracteres)", () => {
      expect(leerSolicitud(dev, null).errores).toEqual([MENSAJE_DETALLE]);
      expect(leerSolicitud({ ...dev, responsableDetalle: " SAP " }, null).errores).toEqual([MENSAJE_DETALLE]);
      expect(leerSolicitud({ ...dev, responsableDetalle: "x".repeat(MAX_DETALLE + 1) }, null).errores).toEqual([MENSAJE_DETALLE]);
    });

    it("guarda el texto limpio y en una línea", () => {
      expect(leerSolicitud({ ...dev, responsableDetalle: "  PM-031\n  Integración con SAP " }, null).datos).toEqual({
        fecha: ok.fecha, razon: RAZON, responsableRol: "desarrollador", responsableDetalle: "PM-031 Integración con SAP",
      });
    });

    it("con otro rol el texto se ignora", () => {
      expect(leerSolicitud({ ...ok, responsableDetalle: "PM-031 Integración" }, null).datos?.responsableDetalle).toBeNull();
    });

    it("se muestra con el texto; no tiene persona del proyecto", () => {
      expect(textoResponsableAtraso("desarrollador", "", "PM-031 Integración con SAP")).toBe("Desarrollador · Lo afectó: PM-031 Integración con SAP");
      expect(textoResponsableAtraso("desarrollador", "")).toBe("Desarrollador");
      expect(tienePersona("desarrollador")).toBe(false);
      expect(pideDetalle("desarrollador")).toBe(true);
      expect(pideDetalle("cku")).toBe(false);
      expect(leerDetalle("  Otro\ndesarrollo ")).toBe("Otro desarrollo");
      expect(leerDetalle("abc")).toBeNull();
    });

    it("opciones del selector: el rol con quién lo tiene, o que lo afectó otro desarrollo", () => {
      const nombres = { pm: ["Luis Pérez"], cku: [], sponsor: ["Ana López", "Marta Díaz"] };
      expect(opcionResponsableAtraso("pm", nombres)).toBe("PM · Luis Pérez");
      expect(opcionResponsableAtraso("cku", nombres)).toBe("CKU (sin persona asignada)");
      expect(opcionResponsableAtraso("sponsor", nombres)).toBe("Sponsor · Ana López y Marta Díaz");
      expect(opcionResponsableAtraso("desarrollador", nombres)).toBe("Desarrollador (otro desarrollo afectó a este)");
    });
  });

  it("no pide la misma fecha que ya está vigente; fechas fuera de rango no valen", () => {
    expect(leerSolicitud(ok, "2027-02-15").errores).toEqual(["Esa ya es la New Limit Date vigente"]);
    expect(leerSolicitud({ ...ok, fecha: "2019-12-31" }, null).errores).toEqual(["Elige la nueva fecha"]);
    expect(leerSolicitud({ ...ok, fecha: "2027-02-30" }, null).errores).toEqual(["Elige la nueva fecha"]);
  });

  it("razón demasiado larga", () => {
    expect(leerSolicitud({ ...ok, razon: "x".repeat(1001) }, null).errores[0]).toMatch(/muy larga/);
  });
});

describe("leerMotivoRechazo", () => {
  it("obligatorio y con un mínimo", () => {
    expect(leerMotivoRechazo("  Falta el plan de mitigación  ")).toBe("Falta el plan de mitigación");
    expect(leerMotivoRechazo("no")).toBeNull();
    expect(leerMotivoRechazo(null)).toBeNull();
  });
});

describe("puedeResolver", () => {
  const s = { estado: "pendiente" as EstadoSolicitud, aprobadores: [{ email: "sponsor@c807.com", nombre: "Ana" }] };
  it("el aprobador (sin importar mayúsculas) o un Admin; solo mientras está pendiente", () => {
    expect(puedeResolver(s, "Sponsor@C807.com", false)).toBe(true);
    expect(puedeResolver(s, "pm@c807.com", false)).toBe(false);
    expect(puedeResolver(s, "pm@c807.com", true)).toBe(true);
    expect(puedeResolver({ ...s, estado: "aprobada" }, "sponsor@c807.com", true)).toBe(false);
  });
});

describe("aprobadoresDe / nombresDe", () => {
  it("limpia el JSON guardado: correos en minúsculas, sin repetidos, nombre o correo", () => {
    expect(aprobadoresDe([{ email: "Ana@c807.com", nombre: "Ana" }, { email: "ana@c807.com", nombre: "Otra" }, { email: "luis@c807.com" }, null, "x"]))
      .toEqual([{ email: "ana@c807.com", nombre: "Ana" }, { email: "luis@c807.com", nombre: "luis@c807.com" }]);
    expect(aprobadoresDe(null)).toEqual([]);
  });
  it("lista legible", () => {
    expect(nombresDe([{ nombre: "Ana" }])).toBe("Ana");
    expect(nombresDe([{ nombre: "Ana" }, { nombre: "Luis" }, { nombre: "Marta" }])).toBe("Ana, Luis y Marta");
    expect(nombresDe([])).toBe("");
  });
});

describe("leerComentario (opcional al aprobar)", () => {
  it("vacío → null; se limpia; largo → recortado", () => {
    expect(leerComentario("   ")).toBeNull();
    expect(leerComentario(undefined)).toBeNull();
    expect(leerComentario("  Ok \r\n\r\n\r\n sigan ")).toBe("Ok \n\n sigan");
    const largo = leerComentario("x".repeat(MAX_COMENTARIO + 50))!;
    expect(largo.length).toBe(MAX_COMENTARIO);
    expect(largo.endsWith("…")).toBe(true);
  });
});

describe("busquedaDeSponsor (de qué iniciativa sale el Sponsor del proyecto)", () => {
  it("nacido en la app → su Ini ID, aunque tenga código", () => {
    expect(busquedaDeSponsor({ codigo: "PM-2701", nombre: "FI", desdeIniciativa: " IN-189 " })).toEqual({ por: "iniId", valor: "IN-189" });
  });
  it("de Monday → la iniciativa con ese Project ID; PM-013 usa la de PM-003", () => {
    expect(busquedaDeSponsor({ codigo: "pm-012", nombre: "DUCAfast Reg⚡", desdeIniciativa: null })).toEqual({ por: "projectId", valor: "PM-012" });
    expect(busquedaDeSponsor({ codigo: "PM-013", nombre: "TDP ADU 💡" })).toEqual({ por: "projectId", valor: "PM-003" });
  });
  it("DUCAfast SV → Javier Claros (excepción del dashboard); DUCAfast Regional/GT no", () => {
    expect(busquedaDeSponsor({ codigo: "PM-008", nombre: "DUCAfast  SV" })).toEqual({ por: "persona", nombre: "Javier Claros" });
    expect(busquedaDeSponsor({ codigo: "PM-003", nombre: "DUCAfast 2.0 GT" })?.por).toBe("projectId");
  });
  it("sin Ini ID ni código → nada (va a los Admins)", () => {
    expect(busquedaDeSponsor({ codigo: null, nombre: "Suelto" })).toBeNull();
  });
});

describe("sponsorIdsDeIniciativa", () => {
  const columnasIni = [{ id: "rel-est", tipo: "relacion" }, { id: "cku", tipo: "persona" }];
  const espejo = { columna: "rel-est", campo: "col-sponsor" };
  const ligados = [
    { id: "est-1", valores: { "col-sponsor": ["ana", "luis"] } },
    { id: "est-2", valores: { "col-sponsor": ["luis", "marta"] } },
    { id: "est-3", valores: {} },
  ];

  it("los Sponsors de la Estrategia ligada (sin repetidos)", () => {
    expect(sponsorIdsDeIniciativa({ espejo, columnasIni, valoresIni: { "rel-est": ["est-1", "est-2"] }, ligados })).toEqual(["ana", "luis", "marta"]);
  });

  it("sin Estrategia, Estrategia sin Sponsor, o espejo que no viene de una relación: nadie", () => {
    expect(sponsorIdsDeIniciativa({ espejo, columnasIni, valoresIni: {}, ligados })).toEqual([]);
    expect(sponsorIdsDeIniciativa({ espejo, columnasIni, valoresIni: { "rel-est": ["est-3"] }, ligados })).toEqual([]);
    expect(sponsorIdsDeIniciativa({ espejo: { columna: "cku", campo: "email" }, columnasIni, valoresIni: { cku: ["x"] }, ligados })).toEqual([]);
  });
});

describe("solicitudes de una celda", () => {
  const s = (id: string, estado: EstadoSolicitud, creadoAt: string, columnaId = "c1") => ({ id, elementoId: "e1", columnaId, estado, creadoAt });
  const lista = [
    s("a", "rechazada", "2026-12-01T10:00:00Z"),
    s("b", "aprobada", "2026-12-03T10:00:00Z"),
    s("otra", "pendiente", "2026-12-05T10:00:00Z", "c2"),
  ];

  it("historial de la más nueva a la más vieja, solo de esa celda", () => {
    const r = solicitudesDeCelda(lista, "e1", "c1");
    expect(r.historial.map((x) => x.id)).toEqual(["b", "a"]);
    expect(r.pendiente).toBeNull();
    expect(r.ultima?.id).toBe("b");
  });

  it("marca: pendiente gana; rechazada solo si fue lo último que se pidió", () => {
    expect(marcaDeCelda(lista, "e1", "c1")).toBeNull();
    expect(marcaDeCelda(lista, "e1", "c2")).toBe("pendiente");
    expect(marcaDeCelda([...lista, s("c", "rechazada", "2026-12-04T10:00:00Z")], "e1", "c1")).toBe("rechazada");
    expect(marcaDeCelda([...lista, s("c", "rechazada", "2026-12-04T10:00:00Z"), s("d", "pendiente", "2026-12-06T10:00:00Z")], "e1", "c1")).toBe("pendiente");
    expect(marcaDeCelda([], "e1", "c1")).toBeNull();
  });
});
