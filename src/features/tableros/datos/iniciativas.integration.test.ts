// «✓ Completar» la Meeting 1 y la Meeting 2 de una iniciativa, DE PUNTA A PUNTA contra la base real (lee .env.local). Crea un tablero de
// prueba, lo usa y lo BORRA al final (también si falla).
// No corre en `npm test` ni en CI: solo con  TABLEROS_IT=1 npx vitest run src/features/tableros/datos/iniciativas.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Iniciativas · completar la Meeting 1 y la Meeting 2 (integración)", { timeout: 120_000 }, async () => {
  const { crearTablero, leerTablero, leerHistorial } = await import("./tableros");
  const { ejecutarOperacion } = await import("./operaciones");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");
  const db = () => getSupabaseAdmin();

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a002", email: "prueba-iniciativas@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  let tableroId = "";
  const plantillasIds: string[] = [];
  const proyectosIds: string[] = [];

  afterAll(async () => {
    if (tableroId) await db().from("tableros").delete().eq("id", tableroId);
    // El proyecto que nace de la iniciativa de prueba, su Clase y lo que el dashboard haya guardado de él (se borra con el tablero en cascada)
    for (const id of proyectosIds) {
      await db().from("clasificacion").delete().eq("id", id);
      await db().from("tableros").delete().eq("id", id);
    }
    if (plantillasIds.length) await db().from("plantillas").delete().in("id", plantillasIds);
  });

  it("anota Meet 1 / Meet 2 y la hora, mueve el Status a la etapa de la siguiente acción y lo deja en el historial", async () => {
    tableroId = await crearTablero({ nombre: "Prueba automática de iniciativas", codigo: "TESTINI", categoria: "iniciativas" }, admin);
    let t = (await leerTablero(tableroId, acceso))!;
    const run = (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, t.tablero, datos);
    const recargar = async () => { t = (await leerTablero(tableroId, acceso))!; };

    // Las etiquetas del Status y la columna Meet 1 (como en el tablero real)
    const colStatus = t.columnas.find((c) => c.rol === "status")!;
    const etiquetas = ["New", "Meeting 1", "Aprobada", 'PM "A"', 'PM "B"', 'PM "C"', "Plan Futuro", "Sin Valor Def"].map((texto, i) => ({ id: String(i + 1), texto, color: "#579bfc", categoria: "en_curso" }));
    await run({ op: "columna.editar", columnaId: colStatus.id, config: { etiquetas } });
    await run({ op: "columna.crear", nivel: "item", titulo: "Ini ID", tipo: "autonumero", rol: null, config: { prefijo: "IN-" } });
    await run({ op: "columna.crear", nivel: "item", titulo: "Meet 1", tipo: "fecha", rol: null });
    await run({ op: "columna.crear", nivel: "item", titulo: "Meet 2", tipo: "fecha", rol: null });
    await run({ op: "columna.crear", nivel: "item", titulo: "Plan Futuro", tipo: "fecha", rol: null });
    await run({ op: "columna.crear", nivel: "item", titulo: "En Espera", tipo: "fecha", rol: null });
    await run({ op: "columna.crear", nivel: "item", titulo: "PKU", tipo: "checkbox", rol: null });
    await run({ op: "columna.crear", nivel: "item", titulo: "Project ID", tipo: "texto", rol: null });
    await recargar();
    const colProjectId = t.columnas.find((c) => c.titulo === "Project ID")!;
    const colPku = t.columnas.find((c) => c.titulo === "PKU")!;
    const colPlanFuturo = t.columnas.find((c) => c.titulo === "Plan Futuro" && c.tipo === "fecha")!;
    const colEspera = t.columnas.find((c) => c.titulo === "En Espera")!;
    const colMeet1 = t.columnas.find((c) => c.titulo === "Meet 1")!;
    const colIniId = t.columnas.find((c) => c.tipo === "autonumero")!;
    const colMeet2 = t.columnas.find((c) => c.titulo === "Meet 2")!;
    const idDe = (texto: string) => etiquetas.find((e) => e.texto === texto)!.id;
    const nueva = async (nombre: string) => {
      const { id } = (await run({ op: "elemento.crear", grupoId: t.grupos[0].id, nombre, valores: { [colStatus.id]: idDe("New") } })) as { id: string };
      return id;
    };
    const lee = async (id: string) => { await recargar(); return t.elementos.find((e) => e.id === id)!.valores; };
    const hoyGT = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);

    const a = await nueva("Iniciativa A");
    // Validaciones: una acción fuera de la lista no pasa (Aprobada ya no pide la Clase)
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: a, siguiente: "Cambio estrategia" })).rejects.toThrow(/siguiente acción/);
    expect((await lee(a))[colStatus.id]).toBe(idDe("New")); // nada se escribió a medias

    // Completar → Meeting 2: el Status pasa a «Meeting 1» (ya hubo M1, falta M2) y se anota el día
    const r = (await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: a, siguiente: "Meeting 2" })) as { completadaAt: string };
    expect(Date.now() - Date.parse(r.completadaAt)).toBeLessThan(60_000);
    const va = await lee(a);
    expect(va[colStatus.id]).toBe(idDe("Meeting 1"));
    expect(va[colMeet1.id]).toBe(hoyGT);

    // El historial dice qué se completó y cuándo
    const h = (await leerHistorial(tableroId, a)) as { campo: string; despues: { accion?: string; siguiente?: string } | null; fecha: string }[];
    const accion = h.find((c) => c.campo === "accion");
    expect(accion?.despues).toEqual({ accion: "Meeting 1", siguiente: "Meeting 2" });
    expect(Math.abs(Date.parse(accion!.fecha) - Date.parse(r.completadaAt))).toBeLessThan(60_000);

    // Ya no está pendiente
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: a, siguiente: "Plan Futuro" })).rejects.toThrow(/ya no está pendiente/);

    // Meeting 2: no se puede completar estando en New; estando en «Meeting 1» no ofrece la Meeting 2 otra vez
    const sinM1 = await nueva("Iniciativa sin Meeting 1");
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: sinM1, siguiente: "Plan Futuro" })).rejects.toThrow(/Meeting 2 ya no está pendiente/);
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: a, siguiente: "Meeting 2" })).rejects.toThrow(/siguiente acción/);
    expect((await lee(a))[colStatus.id]).toBe(idDe("Meeting 1")); // nada se escribió a medias
    const r2 = (await run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: a, siguiente: "Aprobada" })) as { completadaAt: string };
    const va2 = await lee(a);
    expect(va2[colStatus.id]).toBe(idDe("Aprobada")); // aprobada SIN Clase: la asigna un Admin después
    expect(va2[colMeet2.id]).toBe(hoyGT);
    expect(va2[colMeet1.id]).toBe(hoyGT); // la de la Meeting 1 no se tocó
    const h2 = (await leerHistorial(tableroId, a)) as { campo: string; despues: { accion?: string; siguiente?: string; clase?: string } | null; fecha: string }[];
    const m2 = h2.find((c) => c.campo === "accion" && c.despues?.accion === "Meeting 2");
    expect(m2?.despues).toEqual({ accion: "Meeting 2", siguiente: "Aprobada" });
    expect(Math.abs(Date.parse(m2!.fecha) - Date.parse(r2.completadaAt))).toBeLessThan(60_000);
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: a, siguiente: "Plan Futuro" })).rejects.toThrow(/ya no está pendiente/);

    // La Meeting 2 también lleva a Plan Futuro (con la fecha en que se retoma) y a Sin Beneficio Definido (En Espera = hoy)
    const x = await nueva("Iniciativa → Plan Futuro");
    await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: x, siguiente: "Meeting 2" });
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: x, siguiente: "Plan Futuro" })).rejects.toThrow(/fecha en que se va a retomar/);
    await expect(run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: x, siguiente: "Plan Futuro", fecha: hoyGT })).rejects.toThrow(/posterior a hoy/);
    expect((await lee(x))[colStatus.id]).toBe(idDe("Meeting 1")); // nada se escribió a medias
    await run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: x, siguiente: "Plan Futuro", fecha: "2099-03-01" });
    const vx = await lee(x);
    expect(vx[colStatus.id]).toBe(idDe("Plan Futuro"));
    expect(vx[colPlanFuturo.id]).toBe("2099-03-01");
    expect(vx[colEspera.id]).toBeUndefined();
    const hx = (await leerHistorial(tableroId, x)) as { campo: string; despues: { accion?: string; fecha?: string } | null }[];
    expect(hx.find((c) => c.campo === "accion" && c.despues?.accion === "Meeting 2")?.despues).toEqual({ accion: "Meeting 2", siguiente: "Plan Futuro", fecha: "2099-03-01" });

    // «Cambiar fecha» de Plan Futuro: solo en esa etapa, posterior a hoy y distinta de la que tiene; el Status no se mueve
    await expect(run({ op: "iniciativa.plan_futuro", elementoId: x, fecha: hoyGT })).rejects.toThrow(/posterior a hoy/);
    await expect(run({ op: "iniciativa.plan_futuro", elementoId: x, fecha: "2099-03-01" })).rejects.toThrow(/misma fecha/);
    await expect(run({ op: "iniciativa.plan_futuro", elementoId: a, fecha: "2099-04-01" })).rejects.toThrow(/en Plan Futuro/); // a no está en Plan Futuro
    await run({ op: "iniciativa.plan_futuro", elementoId: x, fecha: "2099-04-15" });
    expect((await lee(x))[colPlanFuturo.id]).toBe("2099-04-15");
    expect((await lee(x))[colStatus.id]).toBe(idDe("Plan Futuro"));
    await run({ op: "iniciativa.plan_futuro", elementoId: x, fecha: "2099-03-01" }); // de vuelta a la original (lo de abajo la espera)
    expect((await lee(x))[colPlanFuturo.id]).toBe("2099-03-01");

    const y = await nueva("Iniciativa → Sin Beneficio Definido");
    await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: y, siguiente: "Meeting 2" });
    await run({ op: "iniciativa.completar", accion: "Meeting 2", elementoId: y, siguiente: "Sin Beneficio Definido" });
    const vy = await lee(y);
    expect(vy[colStatus.id]).toBe(idDe("Sin Valor Def"));
    expect(vy[colEspera.id]).toBe(hoyGT); // de aquí corren los recordatorios de Sin Valor Def
    expect(vy[colPlanFuturo.id]).toBeUndefined();

    // Plan Futuro también se completa: solo hacia Sin Beneficio Definido o Aprobada, sin tocar la fecha en que se iba a retomar
    await expect(run({ op: "iniciativa.completar", accion: "Plan Futuro", elementoId: x, siguiente: "Meeting 2" })).rejects.toThrow(/siguiente acción/);
    await expect(run({ op: "iniciativa.completar", accion: "Plan Futuro", elementoId: a, siguiente: "Sin Beneficio Definido" })).rejects.toThrow(/ya no está pendiente/); // a ya está aprobada
    expect((await lee(x))[colStatus.id]).toBe(idDe("Plan Futuro")); // nada se escribió a medias
    await run({ op: "iniciativa.completar", accion: "Plan Futuro", elementoId: x, siguiente: "Aprobada" });
    const vpf = await lee(x);
    expect(vpf[colStatus.id]).toBe(idDe("Aprobada"));
    expect(vpf[colPlanFuturo.id]).toBe("2099-03-01"); // la fecha en que se iba a retomar se conserva
    const hpf = (await leerHistorial(tableroId, x)) as { campo: string; despues: { accion?: string; siguiente?: string; clase?: string } | null }[];
    expect(hpf.find((c) => c.campo === "accion" && c.despues?.accion === "Plan Futuro")?.despues).toEqual({ accion: "Plan Futuro", siguiente: "Aprobada" });

    const z = await nueva("Iniciativa Plan Futuro → Sin Beneficio Definido");
    await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: z, siguiente: "Plan Futuro", fecha: "2099-05-01" });
    await run({ op: "iniciativa.completar", accion: "Plan Futuro", elementoId: z, siguiente: "Sin Beneficio Definido" });
    const vz = await lee(z);
    expect(vz[colStatus.id]).toBe(idDe("Sin Valor Def"));
    expect(vz[colEspera.id]).toBe(hoyGT); // como Sin Valor Def: de aquí corren sus recordatorios

    // Sin Beneficio Definido: solo «Completar» (cerrarla) o Aprobada
    await expect(run({ op: "iniciativa.completar", accion: "Sin Beneficio Definido", elementoId: y, siguiente: "Plan Futuro", fecha: "2099-01-01" })).rejects.toThrow(/siguiente acción/);
    expect((await lee(y))[colPku.id]).toBeUndefined();
    await run({ op: "iniciativa.completar", accion: "Sin Beneficio Definido", elementoId: y, siguiente: "Completar" });
    const vy2 = await lee(y);
    expect(vy2[colStatus.id]).toBe(idDe("Sin Valor Def")); // el mismo status
    expect(vy2[colPku.id]).toBe(true); // los recordatorios se pausan
    expect(vy2[colEspera.id]).toBe(hoyGT);
    const hy = (await leerHistorial(tableroId, y)) as { campo: string; despues: { accion?: string; resultado?: string } | null }[];
    expect(hy.find((c) => c.campo === "accion" && c.despues?.accion === "Sin Beneficio Definido")?.despues).toEqual({ accion: "Sin Beneficio Definido", resultado: "sin-aprobar" });
    // Los campos calculados leen el cierre del historial (por elemento, en el día de Guatemala)
    const cierres = await (await import("./calculadas-app")).leerCierres(tableroId);
    expect(cierres.get(y)).toBe(hoyGT);
    expect(cierres.has(z)).toBe(false);
    // ya cerrada: no se completa ni se aprueba después
    await expect(run({ op: "iniciativa.completar", accion: "Sin Beneficio Definido", elementoId: y, siguiente: "Completar" })).rejects.toThrow(/ya se cerró sin aprobar/);
    await expect(run({ op: "iniciativa.completar", accion: "Sin Beneficio Definido", elementoId: y, siguiente: "Aprobada" })).rejects.toThrow(/ya se cerró sin aprobar/);
    expect((await lee(y))[colStatus.id]).toBe(idDe("Sin Valor Def"));

    // Sin Beneficio Definido → Aprobada (sin Clase): pasa a «Aprobada» y no marca PKU
    await run({ op: "iniciativa.completar", accion: "Sin Beneficio Definido", elementoId: z, siguiente: "Aprobada" });
    const vz2 = await lee(z);
    expect(vz2[colStatus.id]).toBe(idDe("Aprobada"));
    expect(vz2[colPku.id]).toBeUndefined();

    // Eliminar una iniciativa: solo un Admin (se archiva: deja de verse, pero su historial se conserva)
    const accesoPm: Acceso = { usuario: { rolId: "pm", esAdmin: false, personaId: null }, reglas: [] };
    const runPm = (datos: Record<string, unknown>) => ejecutarOperacion(admin, accesoPm, t.tablero, datos);
    const borrar = await nueva("Iniciativa para eliminar");
    await expect(runPm({ op: "iniciativa.eliminar", elementoId: borrar })).rejects.toThrow(/Solo un Admin/);
    await expect(runPm({ op: "elemento.archivar", elementoId: borrar })).rejects.toThrow(); // tampoco por el archivado genérico
    expect((await lee(borrar))).toBeDefined(); // sigue ahí
    await run({ op: "iniciativa.eliminar", elementoId: borrar });
    await recargar();
    expect(t.elementos.some((e) => e.id === borrar)).toBe(false); // ya no se ve
    expect(t.elementos.some((e) => e.id === a)).toBe(true); // las demás siguen
    const hb = (await leerHistorial(tableroId, borrar)) as { campo: string }[];
    expect(hb.some((c) => c.campo === "archivado")).toBe(true); // queda constancia
    await expect(run({ op: "iniciativa.eliminar", elementoId: borrar })).rejects.toThrow(/ya no existe/);
    const { data: guardada } = await db().from("elementos").select("id, archivado_at").eq("id", borrar).single();
    expect(guardada?.archivado_at).not.toBeNull(); // archivada, no borrada de la base

    // Una acción que no se completa con el botón
    await expect(run({ op: "iniciativa.completar", accion: "Aprobada", elementoId: a, siguiente: "Sin Beneficio Definido" })).rejects.toThrow(/no se completa/);

    // Aprobada (sin Clase) → «Aprobada»; Plan Futuro y Sin Beneficio Definido → sus etapas
    const b = await nueva("Iniciativa B");
    await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: b, siguiente: "Aprobada" });
    expect((await lee(b))[colStatus.id]).toBe(idDe("Aprobada"));
    const c = await nueva("Iniciativa C");
    await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: c, siguiente: "Plan Futuro", fecha: "2099-01-15" });
    expect((await lee(c))[colStatus.id]).toBe(idDe("Plan Futuro"));
    expect((await lee(c))[colPlanFuturo.id]).toBe("2099-01-15");
    const d = await nueva("Iniciativa D");
    await run({ op: "iniciativa.completar", accion: "Meeting 1", elementoId: d, siguiente: "Sin Beneficio Definido" });
    expect((await lee(d))[colStatus.id]).toBe(idDe("Sin Valor Def"));
    expect((await lee(d))[colEspera.id]).toBe(hoyGT);

    // Clasificar (pestaña «Aprobadas»): a una aprobada sin Clase un Admin le elige una PLANTILLA (que ya trae su Clase) y el Status pasa a PM "X".
    // Además la app CREA el proyecto desde esa plantilla, lo enlaza por Project ID y le guarda la Clase.
    const iniB = String((await lee(b))[colIniId.id]);
    expect(iniB).toMatch(/^IN-[0-9]+$/);
    const defPlantilla = {
      version: 1,
      grupos: [{ clave: "g1", titulo: "Launch", color: null, fase: "L" }],
      columnas: [
        { clave: "st", nivel: "item", titulo: "Status", tipo: "status", rol: "status", config: {}, oculta: false, ancho: null },
        { clave: "re", nivel: "item", titulo: "Responsable", tipo: "persona", rol: "responsable", config: {}, oculta: false, ancho: null },
        { clave: "fl", nivel: "item", titulo: "Fecha límite", tipo: "fecha", rol: "fecha_limite", config: {}, oculta: false, ancho: null },
        { clave: "fr", nivel: "item", titulo: "Fin real", tipo: "fecha", rol: "fin_real", config: {}, oculta: false, ancho: null },
        { clave: "co", nivel: "item", titulo: "Costo", tipo: "numero", rol: "costo", config: {}, oculta: false, ancho: null },
      ],
      elementos: [{ clave: "e1", grupo: "g1", padre: null, nombre: "Entregable de la plantilla", valores: {} }],
    };
    const nuevaPlantilla = async (nombre: string, clase: string | null) => {
      const { data } = await db().from("plantillas").insert({ nombre, categoria: "libre", clase, definicion: defPlantilla }).select("id").single();
      plantillasIds.push(data!.id);
      return data!.id;
    };
    const plB = await nuevaPlantilla("Prueba automática IT · Clase B", "B");
    const plC = await nuevaPlantilla("Prueba automática IT · Clase C", "C");
    const plSin = await nuevaPlantilla("Prueba automática IT · sin Clase", null);

    await expect(run({ op: "iniciativa.clasificar", iniId: iniB, plantillaId: "no-es-un-uuid" })).rejects.toThrow(/plantillaId/);
    await expect(run({ op: "iniciativa.clasificar", iniId: iniB, plantillaId: plSin })).rejects.toThrow(/no tiene Clase/);
    await expect(run({ op: "iniciativa.clasificar", iniId: "IN-999999", plantillaId: plB })).rejects.toThrow(/No encontré/);
    await expect(run({ op: "iniciativa.clasificar", iniId: String((await lee(c))[colIniId.id]), plantillaId: plB })).rejects.toThrow(/aprobada/); // c sigue en Plan Futuro
    await expect(runPm({ op: "iniciativa.clasificar", iniId: iniB, plantillaId: plB })).rejects.toThrow(/permiso/); // sin «Clasificar» ni ser Admin
    expect((await lee(b))[colStatus.id]).toBe(idDe("Aprobada")); // nada se escribió a medias
    expect((await lee(b))[colProjectId.id]).toBeUndefined();
    expect((await db().from("tableros").select("id").eq("desde_iniciativa", iniB)).data).toEqual([]); // ni se creó un proyecto

    // Con una plantilla: Clase B, proyecto nuevo (PM-0XX) enlazado y con su Clase
    const cl1 = (await run({ op: "iniciativa.clasificar", iniId: iniB, plantillaId: plB })) as { clase: string; proyecto: { id: string; codigo: string; nombre: string; creado: boolean } | null };
    expect(cl1.clase).toBe("B");
    expect(cl1.proyecto).toMatchObject({ creado: true, nombre: "Iniciativa B" });
    expect(cl1.proyecto!.codigo).toMatch(/^PM-[0-9]{3,}$/);
    const proyectoId = cl1.proyecto!.id;
    proyectosIds.push(proyectoId); // se borra al final aunque algo falle
    expect((await lee(b))[colStatus.id]).toBe(idDe('PM "B"'));
    expect((await lee(b))[colProjectId.id]).toBe(cl1.proyecto!.codigo); // enlazada: así las métricas la unen con su proyecto
    const proyecto = (await leerTablero(proyectoId, acceso))!;
    expect(proyecto.tablero).toMatchObject({ categoria: "proyecto", codigo: cl1.proyecto!.codigo, nombre: "Iniciativa B", mondayBoardId: null, desdeIniciativa: iniB, sincronizaMonday: false });
    expect(proyecto.elementos.map((e) => e.nombre)).toEqual(["Entregable de la plantilla"]); // la estructura y elementos de la plantilla
    const { data: clasif } = await db().from("clasificacion").select("clase").eq("id", proyectoId).single();
    expect(clasif?.clase).toBe("B");

    // Se corrige con otra plantilla: cambia la Clase, pero NO nace un segundo proyecto
    const cl2 = (await run({ op: "iniciativa.clasificar", iniId: iniB, plantillaId: plC })) as { proyecto: { id: string; creado: boolean } | null };
    expect(cl2.proyecto).toMatchObject({ id: proyectoId, creado: false });
    expect((await lee(b))[colStatus.id]).toBe(idDe('PM "C"'));
    expect((await db().from("clasificacion").select("clase").eq("id", proyectoId).single()).data?.clase).toBe("C");
    expect((await db().from("tableros").select("id").eq("desde_iniciativa", iniB)).data).toHaveLength(1);
    const hb2 = (await leerHistorial(tableroId, b)) as { campo: string; despues: { accion?: string; clase?: string; plantilla?: string; proyecto?: string } | null }[];
    const clasificados = hb2.filter((h) => h.campo === "accion" && h.despues?.accion === "Clasificar").map((h) => h.despues!);
    expect(clasificados.map((x) => x.clase).sort()).toEqual(["B", "C"]);
    expect(clasificados.every((x) => x.proyecto === cl1.proyecto!.codigo)).toBe(true);
    expect(clasificados.map((x) => x.plantilla).sort()).toEqual(["Prueba automática IT · Clase B", "Prueba automática IT · Clase C"]);

    // Una iniciativa que YA tiene su proyecto (un Project ID de Monday): solo cambia su Clase, no se crea nada
    const { id: eId } = (await run({ op: "elemento.crear", grupoId: t.grupos[0].id, nombre: "Iniciativa con proyecto de Monday", valores: { [colStatus.id]: idDe("Aprobada"), [colProjectId.id]: "PM-005" } })) as { id: string };
    const iniE = String((await lee(eId))[colIniId.id]);
    const cl3 = (await run({ op: "iniciativa.clasificar", iniId: iniE, plantillaId: plB })) as { proyecto: unknown };
    expect(cl3.proyecto).toBeNull();
    expect((await lee(eId))[colStatus.id]).toBe(idDe('PM "B"'));
    expect((await lee(eId))[colProjectId.id]).toBe("PM-005");
    expect((await db().from("tableros").select("id").eq("desde_iniciativa", iniE)).data).toEqual([]);

    // El proyecto ya cuenta en las métricas aunque no venga de Monday (los demás tableros nacidos en la app, no)
    const { leerFuenteTableros, proyectosDeIniciativas, proyectoDesdeTableros } = await import("./fuente-dashboard");
    const fuente = await leerFuenteTableros({ paraLaApp: true });
    expect(fuente.projBoards.map((x) => x.id)).toContain(proyectoId);
    expect(fuente.projRaw.find((x) => x.id === proyectoId)?.items_page.items).toHaveLength(1);
    expect(fuente.projBoards.map((x) => x.id)).not.toContain(tableroId); // el tablero de prueba de iniciativas no es un proyecto
    const propios = await proyectosDeIniciativas();
    expect(propios.projBoards.map((x) => x.id)).toContain(proyectoId);
    expect(propios.projRaw.find((x) => x.id === proyectoId)?.name).toBe(`${cl1.proyecto!.codigo} | Iniciativa B`);

    // «Datos faltantes»: se revisa lo que ven las métricas (el proyecto procesado y enlazado con su iniciativa)
    const { projProcess, projEnrichBoards, buildIniLookup } = await import("@/lib/proj");
    const { revisarProyecto } = await import("../dominio/revision-proyecto");
    const ctx = await proyectoDesdeTableros(proyectoId);
    const items = projProcess(ctx.projRaw!.name, ctx.projRaw!.id, ctx.projRaw!.items_page.items);
    const board = projEnrichBoards(ctx.allBoardsMeta, items, buildIniLookup(ctx.iniItems, ctx.hrItems)).find((x) => x.id === proyectoId) ?? null;
    expect(board).not.toBeNull();
    const rev = revisarProyecto({ clase: "C", board, items, grupos: proyecto.grupos.map((g) => g.titulo), columnas: proyecto.columnas, categoria: "proyecto" });
    const por = (clave: string) => rev.puntos.find((p) => p.clave === clave)!;
    expect(por("clase").ok).toBe(true);
    expect(por("launch").ok).toBe(true); // el grupo «Launch» de la plantilla
    expect(por("roles").ok).toBe(true); // la plantilla trae las columnas con rol que piden las métricas
    expect(por("pm").ok).toBe(false); // la iniciativa de prueba no tiene PM ni CKU
    expect(por("cku").ok).toBe(false);
    expect(por("actividades").ok).toBe(false); // el entregable de la plantilla no trae actividades
    expect(rev.completo).toBe(false);
  });
});
