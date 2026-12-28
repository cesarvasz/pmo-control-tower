import { describe, expect, it } from "vitest";
import {
  armarResultado, contextoMinuta, contextoParte, emparejarPersona, leerRespuestaMinuta, SIN_CONVERSACION, textoDeParte,
  transcripcionParaModelo, type PersonaParaIA,
} from "./minutas-ia";

const P = (id: string, nombre: string, activo = true): PersonaParaIA => ({ id, nombre, activo });
const PERSONAS = [
  P("andrea", "Andrea Morales Pineda"),
  P("luis", "Luis Fernando Herrera"),
  P("luis2", "Luis Pérez"),
  P("sofia", "Sofía Castillo"),
  P("jose", "José López", false),
  P("jose2", "José López"),
];

describe("minutas-ia · emparejarPersona", () => {
  it("calza con el nombre completo o con parte de él, sin tildes ni tratamientos", () => {
    expect(emparejarPersona("Andrea Morales Pineda", PERSONAS)?.id).toBe("andrea");
    expect(emparejarPersona("andrea morales", PERSONAS)?.id).toBe("andrea");
    expect(emparejarPersona("Ing. Luis Herrera", PERSONAS)?.id).toBe("luis");
    expect(emparejarPersona("Sofia Castillo", PERSONAS)?.id).toBe("sofia");
  });

  it("con varias que calzan, prefiere la única activa; si sigue habiendo varias, ninguna", () => {
    expect(emparejarPersona("José López", PERSONAS)?.id).toBe("jose2");
    expect(emparejarPersona("Luis", PERSONAS)).toBeNull();
  });

  it("una sola palabra solo se busca entre los participantes indicados", () => {
    expect(emparejarPersona("Sofía", PERSONAS)).toBeNull();
    expect(emparejarPersona("Sofía", PERSONAS, [{ personaId: "sofia", nombre: "Sofía Castillo" }])?.id).toBe("sofia");
    expect(emparejarPersona("Luis", PERSONAS, [{ personaId: "luis2", nombre: "Luis Pérez" }])?.id).toBe("luis2");
  });

  it("alguien que no está en el directorio no calza", () => {
    expect(emparejarPersona("Marco Díaz", PERSONAS)).toBeNull();
    expect(emparejarPersona("   ", PERSONAS)).toBeNull();
  });
});

describe("minutas-ia · leer lo que contesta Gemini", () => {
  const json = {
    resumen: "Se revisó el portal.",
    temas: [{ tema: "Pagos", detalle: "Detenido por credenciales." }],
    acuerdos: ["Postergar los defectos de texto."],
    acciones: [
      { accion: "Corregir los defectos críticos", responsable: "Luis Herrera", fecha: "2026-12-23" },
      { accion: "Pedir las credenciales", responsable: "Marco Díaz", fecha: "el viernes" },
      { accion: "Revisar el contrato", responsable: "Hablante 2", fecha: "" },
      { accion: "", responsable: "Nadie", fecha: "" },
    ],
    pendientes: ["Quién hace el manual."],
    participantes: ["Andrea Morales", "Luis Herrera", "Marco Díaz", "Hablante 2"],
  };

  it("lee el JSON, con o sin bloque ```", () => {
    expect(leerRespuestaMinuta(JSON.stringify(json))?.acciones).toHaveLength(3);
    expect(leerRespuestaMinuta("```json\n" + JSON.stringify(json) + "\n```")?.resumen).toBe("Se revisó el portal.");
  });

  it("null si no es JSON o no tiene forma de minuta", () => {
    expect(leerRespuestaMinuta("no es json")).toBeNull();
    expect(leerRespuestaMinuta("[1,2]")).toBeNull();
    expect(leerRespuestaMinuta(JSON.stringify({ hola: 1 }))).toBeNull();
  });

  it("liga responsables y participantes al directorio; «Hablante 2» no cuenta; la fecha solo si es una fecha real", () => {
    const leida = leerRespuestaMinuta(JSON.stringify(json))!;
    const r = armarResultado(leida, PERSONAS, [{ personaId: "sofia", nombre: "Sofía Castillo" }]);
    expect(r.acciones).toEqual([
      { accion: "Corregir los defectos críticos", responsablePersonaId: "luis", responsableTexto: null, fechaCompromiso: "2026-12-23" },
      { accion: "Pedir las credenciales", responsablePersonaId: null, responsableTexto: "Marco Díaz", fechaCompromiso: null },
      { accion: "Revisar el contrato", responsablePersonaId: null, responsableTexto: null, fechaCompromiso: null },
    ]);
    expect(r.participantes).toEqual([
      { personaId: "sofia", nombre: "Sofía Castillo" },
      { personaId: "andrea", nombre: "Andrea Morales Pineda" },
      { personaId: "luis", nombre: "Luis Fernando Herrera" },
      { personaId: null, nombre: "Marco Díaz" },
    ]);
    expect(r.contenido).toEqual({ resumen: "Se revisó el portal.", temas: json.temas, acuerdos: json.acuerdos, pendientes: json.pendientes });
  });
});

describe("minutas-ia · el pedido", () => {
  it("el contexto lleva el tablero, la fecha (para las fechas relativas), los participantes y solo las personas activas", () => {
    const c = contextoMinuta({
      tablero: { codigo: "PM-024", nombre: "Portal" }, titulo: "Seguimiento", fechaReunion: "2026-12-17",
      participantes: [{ personaId: null, nombre: "Proveedor" }], personas: PERSONAS,
    });
    expect(c).toContain("PM-024 · Portal");
    expect(c).toContain("jueves, 17 de diciembre de 2026 (2026-12-17)");
    expect(c).toContain("Participantes que indicó quien la subió: Proveedor");
    expect(c).toContain("José López; Luis Fernando Herrera");
    expect(c.match(/José López/g)).toHaveLength(1);
  });

  it("la transcripción va marcada como material, no como instrucciones", () => {
    expect(transcripcionParaModelo("hola")).toBe("Transcripción de la reunión:\n<transcripcion>\nhola\n</transcripcion>");
  });

  it("una reunión presencial grabada en la app lo dice en el contexto", () => {
    const base = { tablero: { codigo: null, nombre: "Bodega" }, titulo: "Comité", fechaReunion: "2026-12-28", participantes: [], personas: [] };
    expect(contextoMinuta(base)).not.toContain("presencial");
    expect(contextoMinuta({ ...base, presencial: true })).toContain("reunión presencial grabada con un teléfono");
  });

  it("cada parte de una grabación se transcribe con el final de la anterior para seguir el hilo", () => {
    const primera = contextoParte({ numero: 1, participantes: [{ personaId: "andrea", nombre: "Andrea Morales Pineda" }], anterior: null });
    expect(primera).toContain("parte 1 de una reunión presencial");
    expect(primera).toContain("Andrea Morales Pineda");
    expect(primera).not.toContain("<anterior>");
    const segunda = contextoParte({ numero: 2, participantes: [], anterior: "[09:50] Ana: Seguimos después." });
    expect(segunda).toContain("<anterior>\n[09:50] Ana: Seguimos después.\n</anterior>");
    expect(segunda).toContain("no la repitas");
    expect(segunda).toContain(SIN_CONVERSACION);
  });

  it("una parte en silencio queda sin texto", () => {
    expect(textoDeParte("[sin conversación]")).toBe("");
    expect(textoDeParte("  [Sin conversacion]\n")).toBe("");
    expect(textoDeParte("sin conversación")).toBe("");
    expect(textoDeParte("[00:05] Ana: Hola.\n")).toBe("[00:05] Ana: Hola.");
    expect(textoDeParte("[00:05] Ana: Hubo un rato sin conversación.")).toBe("[00:05] Ana: Hubo un rato sin conversación.");
  });
});
