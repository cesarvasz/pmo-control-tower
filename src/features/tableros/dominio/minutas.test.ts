import { describe, expect, it } from "vitest";
import {
  accionesParaGuardar, conEstadoVisible, editaMinuta, fechaCorta, fechaDeArchivo, fechaLarga, marcaAccion, MAX_ARCHIVO_MINUTA, MENSAJE_PROCESO_CORTADO,
  minutaComoTexto, motivoRechazoArchivo, permisoMinutas, seCortoElProceso, tipoArchivoMinuta, tituloDeArchivo, validarEdicion, veMinuta,
  type PermisoMinutas,
} from "./minutas";
import type { ReglaPermiso, UsuarioTableros } from "./permisos";

const PROYECTO = { id: "t-proyecto", categoria: "proyecto" };
const INICIATIVAS = { id: "t-ini", categoria: "iniciativas" };
const PML = { id: "t-pml", categoria: "pml" };
const usuario = (u: Partial<UsuarioTableros> = {}): UsuarioTableros => ({ rolId: "pm", esAdmin: false, personaId: "p-yo", ...u });
const regla = (r: Partial<ReglaPermiso>): ReglaPermiso => ({ rolId: "pm", tableroId: null, categoria: null, nivel: "ver", columnasEditables: [], soloLoMio: false, ...r });
const REGLAS = [
  regla({ categoria: "proyecto", nivel: "ver" }),
  regla({ categoria: "iniciativas", nivel: "editar_valores", soloLoMio: true }),
  regla({ categoria: "pml", nivel: "ver" }),
];

describe("minutas · archivos", () => {
  it("reconoce Word, PDF, texto, subtítulos y audio por la extensión", () => {
    expect(tipoArchivoMinuta("Transcripción reunión.DOCX")).toMatchObject({ formato: "docx", origen: "documento" });
    expect(tipoArchivoMinuta("acta.pdf")?.mime).toBe("application/pdf");
    expect(tipoArchivoMinuta("subtitulos.vtt")?.formato).toBe("subtitulos");
    expect(tipoArchivoMinuta("llamada.m4a")).toMatchObject({ formato: "audio", origen: "audio", mime: "audio/mp4" });
    expect(tipoArchivoMinuta("nota de voz.opus")?.mime).toBe("audio/ogg");
    expect(tipoArchivoMinuta("sin-extension")).toBeNull();
  });

  it("explica por qué no acepta un archivo", () => {
    expect(motivoRechazoArchivo("viejo.doc", 10)).toMatch(/\.docx/);
    expect(motivoRechazoArchivo("grabacion.mp4", 10)).toMatch(/videos no se aceptan/);
    expect(motivoRechazoArchivo("algo.xlsx", 10)).toMatch(/Formato no aceptado/);
    expect(motivoRechazoArchivo("vacio.docx", 0)).toMatch(/vacío/);
    expect(motivoRechazoArchivo("largo.mp3", MAX_ARCHIVO_MINUTA + 1)).toMatch(/MP3 o M4A/);
    expect(motivoRechazoArchivo("bien.docx", 1000)).toBeNull();
  });

  it("el título sugerido sale del nombre del archivo", () => {
    expect(tituloDeArchivo("Seguimiento_semanal  TI.docx")).toBe("Seguimiento semanal TI");
  });

  it("del nombre que pone Meet quita la fecha y «Transcripción», y saca la fecha de la reunión", () => {
    const meet = "Seguimiento PM-024 (2026-12-17 10_03 GMT-6) - Transcripción.docx";
    expect(tituloDeArchivo(meet)).toBe("Seguimiento PM-024");
    expect(fechaDeArchivo(meet)).toBe("2026-12-17");
    expect(tituloDeArchivo("Weekly sync (2026-12-09 14:02 GMT-06:00) - Transcript.pdf")).toBe("Weekly sync");
    const gemini = "Comité de Proyectos - 2026/12/18 09_30 GMT-06_00 - Notas de Gemini.docx";
    expect(tituloDeArchivo(gemini)).toBe("Comité de Proyectos");
    expect(fechaDeArchivo(gemini)).toBe("2026-12-18");
    // Sin fecha en el nombre, o con una que no existe: no se adivina.
    expect(fechaDeArchivo("Reunión con TI.docx")).toBeNull();
    expect(fechaDeArchivo("Acta 2026-13-45.docx")).toBeNull();
    // Si el nombre es solo la fecha, el título se queda con ella (mejor que vacío).
    expect(tituloDeArchivo("2026-12-17.docx")).toBe("2026-12-17");
  });
});

describe("minutas · permisos", () => {
  it("Admin puede todo en cualquier tablero", () => {
    expect(permisoMinutas(usuario({ esAdmin: true }), PROYECTO, [])).toEqual({ ver: true, subir: true, todo: true, soloLasSuyas: false });
  });

  it("el PM de SU proyecto edita todo; en otro proyecto solo ve", () => {
    expect(permisoMinutas(usuario({ pmDe: ["t-proyecto"] }), PROYECTO, REGLAS)).toEqual({ ver: true, subir: true, todo: true, soloLasSuyas: false });
    expect(permisoMinutas(usuario(), PROYECTO, REGLAS)).toEqual({ ver: true, subir: false, todo: false, soloLasSuyas: false });
  });

  it("el backup del PM tiene lo mismo que el PM", () => {
    expect(permisoMinutas(usuario({ backupTableros: ["t-proyecto"] }), PROYECTO, REGLAS).todo).toBe(true);
  });

  it("con «solo lo mío» (Iniciativas) sube, pero solo ve y edita las suyas", () => {
    const p = permisoMinutas(usuario(), INICIATIVAS, REGLAS);
    expect(p).toEqual({ ver: true, subir: true, todo: false, soloLasSuyas: true });
    expect(veMinuta({ estado: "publicada", creadoPor: "otro" }, p, "yo")).toBe(false);
    expect(veMinuta({ estado: "borrador", creadoPor: "yo" }, p, "yo")).toBe(true);
    expect(editaMinuta({ estado: "borrador", creadoPor: "yo" }, p, "yo")).toBe(true);
  });

  it("en el PML, el PM de alguna fila puede subir", () => {
    expect(permisoMinutas(usuario(), PML, REGLAS, true).subir).toBe(true);
    expect(permisoMinutas(usuario(), PML, REGLAS, false).subir).toBe(false);
  });

  it("sin regla para el tablero no ve nada", () => {
    expect(permisoMinutas(usuario({ rolId: "otro" }), PROYECTO, REGLAS).ver).toBe(false);
    expect(veMinuta({ estado: "publicada", creadoPor: null }, { ver: false, subir: false, todo: false, soloLasSuyas: false }, "yo")).toBe(false);
  });

  const lector: PermisoMinutas = { ver: true, subir: false, todo: false, soloLasSuyas: false };
  const editor: PermisoMinutas = { ver: true, subir: true, todo: true, soloLasSuyas: false };
  const quienSube: PermisoMinutas = { ver: true, subir: true, todo: false, soloLasSuyas: false };

  it("los borradores solo los ve quien puede editarlos; las publicadas, todos", () => {
    expect(veMinuta({ estado: "borrador", creadoPor: "otro" }, lector, "yo")).toBe(false);
    expect(veMinuta({ estado: "error", creadoPor: "otro" }, editor, "yo")).toBe(true);
    expect(veMinuta({ estado: "publicada", creadoPor: "otro" }, lector, "yo")).toBe(true);
    expect(veMinuta({ estado: "procesando", creadoPor: "yo" }, quienSube, "yo")).toBe(true);
    expect(veMinuta({ estado: "procesando", creadoPor: "otro" }, quienSube, "yo")).toBe(false);
  });

  it("edita quien edita todo el tablero, o quien la subió mientras pueda subir", () => {
    expect(editaMinuta({ estado: "publicada", creadoPor: "otro" }, editor, "yo")).toBe(true);
    expect(editaMinuta({ estado: "publicada", creadoPor: "otro" }, quienSube, "yo")).toBe(false);
    expect(editaMinuta({ estado: "publicada", creadoPor: "yo" }, quienSube, "yo")).toBe(true);
    expect(editaMinuta({ estado: "publicada", creadoPor: "yo" }, lector, "yo")).toBe(false);
  });

  it("marca una acción: en una publicada, quien la edita o el responsable de la acción", () => {
    const publicada = { estado: "publicada" as const, creadoPor: "otro" };
    expect(marcaAccion(publicada, { responsablePersonaId: "p-yo" }, lector, "yo", "p-yo")).toBe(true);
    expect(marcaAccion(publicada, { responsablePersonaId: "p-otra" }, lector, "yo", "p-yo")).toBe(false);
    expect(marcaAccion(publicada, { responsablePersonaId: null }, editor, "yo", null)).toBe(true);
    expect(marcaAccion({ estado: "borrador", creadoPor: "yo" }, { responsablePersonaId: "p-yo" }, editor, "yo", "p-yo")).toBe(false);
  });
});

describe("minutas · estado", () => {
  const ahora = Date.parse("2026-12-24T18:00:00Z");
  it("un proceso de más de 7 minutos se cortó y se ve como error", () => {
    const viejo = { estado: "procesando" as const, procesandoDesde: "2026-12-24T17:50:00Z", error: null };
    const reciente = { ...viejo, procesandoDesde: "2026-12-24T17:58:00Z" };
    expect(seCortoElProceso(viejo, ahora)).toBe(true);
    expect(seCortoElProceso(reciente, ahora)).toBe(false);
    expect(conEstadoVisible(viejo, ahora)).toEqual({ estado: "error", procesandoDesde: viejo.procesandoDesde, error: MENSAJE_PROCESO_CORTADO });
    expect(conEstadoVisible(reciente, ahora)).toBe(reciente);
    expect(seCortoElProceso({ estado: "borrador", procesandoDesde: null }, ahora)).toBe(false);
  });
});

describe("minutas · guardar un borrador", () => {
  const base = {
    titulo: "  Seguimiento   semanal ", fechaReunion: "2026-12-17",
    participantes: [{ personaId: "11111111-1111-4111-8111-111111111111", nombre: "Andrea" }, { personaId: "11111111-1111-4111-8111-111111111111", nombre: "Andrea otra vez" }, { nombre: "  " }, { nombre: "Proveedor X" }],
    contenido: { resumen: "Línea 1  \r\n\r\n\r\nLínea 2", temas: [{ tema: "Pagos", detalle: "Detenido" }, { tema: "", detalle: "" }], acuerdos: ["Uno", ""], pendientes: ["Manual"] },
    acciones: [
      { id: "22222222-2222-4222-8222-222222222222", accion: "Corregir\nlos defectos", responsablePersonaId: "11111111-1111-4111-8111-111111111111", responsableTexto: "se ignora", fechaCompromiso: "2026-12-23", estado: "hecha" },
      { id: "no-es-uuid", accion: "Llamar al proveedor", responsablePersonaId: null, responsableTexto: " Marco ", fechaCompromiso: "2026-02-30", estado: "x" },
      { accion: "   " },
    ],
  };

  it("limpia y valida lo que manda el navegador", () => {
    const r = validarEdicion(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.edicion.titulo).toBe("Seguimiento semanal");
    expect(r.edicion.participantes).toEqual([{ personaId: "11111111-1111-4111-8111-111111111111", nombre: "Andrea" }, { personaId: null, nombre: "Proveedor X" }]);
    expect(r.edicion.contenido).toEqual({ resumen: "Línea 1\n\nLínea 2", temas: [{ tema: "Pagos", detalle: "Detenido" }], acuerdos: ["Uno"], pendientes: ["Manual"] });
    expect(r.edicion.acciones).toEqual([
      { id: "22222222-2222-4222-8222-222222222222", accion: "Corregir los defectos", responsablePersonaId: "11111111-1111-4111-8111-111111111111", responsableTexto: null, fechaCompromiso: "2026-12-23", estado: "hecha" },
      { id: null, accion: "Llamar al proveedor", responsablePersonaId: null, responsableTexto: "Marco", fechaCompromiso: null, estado: "pendiente" },
    ]);
  });

  it("rechaza sin título o con fecha inválida", () => {
    expect(validarEdicion({ ...base, titulo: " " })).toEqual({ ok: false, error: "La minuta necesita un título" });
    expect(validarEdicion({ ...base, fechaReunion: "2026-13-01" })).toEqual({ ok: false, error: "La fecha de la reunión no es válida" });
    expect(validarEdicion(null).ok).toBe(false);
  });

  it("conserva el id y cuándo se marcó hecha; una recién marcada toma la hora de ahora", () => {
    const actuales = [
      { id: "a1", estado: "hecha" as const, hechaAt: "2026-12-20T10:00:00Z", hechaPor: "u-antes" },
      { id: "a2", estado: "pendiente" as const, hechaAt: null, hechaPor: null },
    ];
    const comun = { accion: "x", responsablePersonaId: null, responsableTexto: null, fechaCompromiso: null };
    const r = accionesParaGuardar([
      { ...comun, id: "a1", estado: "hecha" },
      { ...comun, id: "a2", estado: "hecha" },
      { ...comun, id: "a1", estado: "pendiente" }, // el mismo id dos veces: la segunda es nueva
      { ...comun, id: "de-otra-minuta", estado: "pendiente" },
    ], actuales, "2026-12-24T12:00:00Z", "u-yo");
    expect(r.map((a) => [a.id, a.estado, a.hechaAt, a.hechaPor])).toEqual([
      ["a1", "hecha", "2026-12-20T10:00:00Z", "u-antes"],
      ["a2", "hecha", "2026-12-24T12:00:00Z", "u-yo"],
      [null, "pendiente", null, null],
      [null, "pendiente", null, null],
    ]);
  });
});

describe("minutas · textos", () => {
  it("fechas en español", () => {
    expect(fechaLarga("2026-12-18")).toBe("viernes, 18 de diciembre de 2026");
    expect(fechaCorta("2026-12-18")).toBe("18 dic 2026");
    expect(fechaLarga("no-es-fecha")).toBe("no-es-fecha");
  });

  it("la minuta como texto para pegar en un correo", () => {
    const nombres: Record<string, string> = { p1: "Andrea Morales" };
    const texto = minutaComoTexto({
      titulo: "Seguimiento", fechaReunion: "2026-12-17",
      participantes: [{ personaId: "p1", nombre: "Andrea" }, { personaId: null, nombre: "Proveedor" }],
      contenido: { resumen: "Se revisó el avance.", temas: [{ tema: "Pagos", detalle: "Detenido" }], acuerdos: ["Postergar textos"], pendientes: [] },
      acciones: [
        { id: "a", accion: "Corregir defectos", responsablePersonaId: "p1", responsableTexto: null, fechaCompromiso: "2026-12-23", estado: "hecha", hechaAt: null, hechaPor: null },
        { id: "b", accion: "Hacer el manual", responsablePersonaId: null, responsableTexto: null, fechaCompromiso: null, estado: "pendiente", hechaAt: null, hechaPor: null },
      ],
    }, (id) => nombres[id]);
    expect(texto).toBe([
      "Minuta: Seguimiento", "Fecha: jueves, 17 de diciembre de 2026", "Participantes: Andrea Morales, Proveedor",
      "", "RESUMEN", "Se revisó el avance.",
      "", "TEMAS TRATADOS", "• Pagos: Detenido",
      "", "ACUERDOS Y DECISIONES", "• Postergar textos",
      "", "PLAN DE ACCIÓN", "• Corregir defectos · Andrea Morales · 23 dic 2026 · hecha", "• Hacer el manual · Sin asignar · sin fecha",
    ].join("\n"));
  });
});
