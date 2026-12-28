// Entregable de desarrollo (pasos al elegir el Tipo «Entregable») DE PUNTA A PUNTA contra la base real (lee .env.local): un tablero creado desde una plantilla chica, un entregable de
// desarrollo con sus pasos, reordenarlos, agregar uno, y que la lista de la plantilla mande (y sobreviva a guardar el tablero como plantilla).
// Borra lo que crea (también si falla). No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/entregable.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · entregable con pasos (integración)", { timeout: 120_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla, editarPlantilla, guardarComoPlantilla, leerDefinicionPlantilla } = await import("./plantillas");
  const { ejecutarOperacion } = await import("./operaciones");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");
  const { PASOS_ENTREGABLE_BASE } = await import("../dominio/pasos-entregable");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const NOMBRE = "Prueba automática · entregable con pasos";
  const inicial: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "g1", titulo: "Launch", color: null, fase: "L" }, { clave: "g2", titulo: "Cierre", color: null, fase: null }],
    columnas: [
      { clave: "c1", nivel: "item", titulo: "Notas", tipo: "texto", rol: null, config: {}, oculta: false, ancho: null },
      { clave: "r1", nivel: "item", titulo: "Responsable", tipo: "persona", rol: "responsable", config: { multiple: true }, oculta: false, ancho: null },
      { clave: "f1", nivel: "sub", titulo: "Fase", tipo: "dropdown", rol: null, config: { multiple: false, opciones: [{ id: "L", texto: "L | Launch" }, { id: "O", texto: "O | Operación" }, { id: "R", texto: "R | Resultado" }] }, oculta: false, ancho: null },
    ],
    // Los dos items de Cierre que miden el beneficio de cada entregable de desarrollo (reciben un subelemento por entregable).
    elementos: [
      { clave: "i1", grupo: "g2", padre: null, nombre: "Beneficio confirmado mes 1 (real vs BC)", valores: {} },
      { clave: "i2", grupo: "g2", padre: null, nombre: "Reporte de beneficio a GG / Sponsor", valores: {} },
    ],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId);
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("crea el entregable de desarrollo con los pasos base, se reordenan y se agregan otros", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: NOMBRE, categoria: "libre", definicion: inicial as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba entregable", codigo: "TEST-G" }, admin);
    const t0 = (await leerTablero(tableroId, acceso))!;
    const grupoId = t0.grupos[0].id;
    const op = (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, t0.tablero, datos) as Promise<{ id: string; pasos: number }>;
    // El item ya existe (la pantalla lo crea normal y le pone el Tipo «Entregable»); esta op le agrega los pasos.
    const crearItem = async (nombre: string) => (await op({ op: "elemento.crear", grupoId, nombre })).id;
    const hijos = async (padre: string) => (await leerTablero(tableroId, acceso))!.elementos.filter((e) => e.parentId === padre).sort((a, b) => a.orden - b.orden);

    const devId = await crearItem("Módulo de pagos");
    const dev = (await op({ op: "entregable.pasos", elementoId: devId })) as { id: string; pasos: number; cierre: number };
    expect(dev.pasos).toBe(PASOS_ENTREGABLE_BASE.length);
    expect(dev.cierre).toBe(2); // un subelemento bajo cada item de Cierre
    const item = (await leerTablero(tableroId, acceso))!.elementos.find((e) => e.id === dev.id)!;
    expect(item).toMatchObject({ nombre: "Módulo de pagos", parentId: null, grupoId });
    expect((await hijos(dev.id)).map((e) => e.nombre)).toEqual(PASOS_ENTREGABLE_BASE.map((p) => p.nombre));
    // Cada paso nace con su fase en la columna «Fase» (6 de Launch, 4 de Operación, 1 de Resultado).
    const colFase = t0.columnas.find((c) => c.titulo === "Fase")!;
    expect((await hijos(dev.id)).map((e) => (e.valores[colFase.id] as string[] | undefined)?.[0])).toEqual(PASOS_ENTREGABLE_BASE.map((p) => p.fase));

    // Responsables: «Cierre del entregable» = el PM del proyecto (queda marcado con el rol; esta prueba no nació de una iniciativa, así que aún no tiene persona).
    const colResp = t0.columnas.find((c) => c.nivel === "sub" && c.rol === "responsable")!;
    const lista = await hijos(dev.id);
    const cierre = lista.find((e) => e.nombre === "Cierre del entregable")!;
    const delPm = lista.filter((e) => e.responsableRol === "pm").map((e) => e.nombre);
    expect(cierre.responsableRol).toBe("pm");
    expect(delPm).toEqual(PASOS_ENTREGABLE_BASE.filter((p) => p.rol === "pm").map((p) => p.nombre)); // los 4 pasos del PM quedan marcados con el rol
    expect(lista.some((e) => /beneficio/i.test(e.nombre))).toBe(false); // Beneficio y Reporte ya no son pasos del entregable
    expect(lista.filter((e) => e.valores[colResp.id] !== undefined)).toHaveLength(0); // ninguno tiene persona (los del PM esperan «Reasignar roles»)

    // Los dos items de Cierre reciben un subelemento con el NOMBRE del entregable: el de Beneficio con César Vásquez, el de Reporte con el rol PM.
    const todos = (await leerTablero(tableroId, acceso))!.elementos;
    const itemCierre = (nombre: string) => todos.find((e) => e.parentId === null && e.nombre === nombre)!;
    const subDe = (nombre: string) => todos.filter((e) => e.parentId === itemCierre(nombre).id);
    const sBeneficio = subDe("Beneficio confirmado mes 1 (real vs BC)");
    const sReporte = subDe("Reporte de beneficio a GG / Sponsor");
    expect(sBeneficio.map((e) => e.nombre)).toEqual(["Módulo de pagos"]);
    expect(sReporte.map((e) => e.nombre)).toEqual(["Módulo de pagos"]);
    expect(sBeneficio[0].valores[colResp.id]).toHaveLength(1);
    expect(sBeneficio[0].responsableRol ?? null).toBeNull();
    expect(sReporte[0].responsableRol).toBe("pm");
    expect([sBeneficio[0], sReporte[0]].map((e) => (e.valores[colFase.id] as string[] | undefined)?.[0])).toEqual(["R", "R"]); // los dos con fase R

    // Reordenar: «UAT xCKU» (4.º) sube; el primero no puede subir y el último no puede bajar (sin efecto, sin error).
    const antes = await hijos(dev.id);
    await op({ op: "elemento.reordenar", elementoId: antes[3].id, direccion: -1 });
    await op({ op: "elemento.reordenar", elementoId: antes[0].id, direccion: -1 });
    await op({ op: "elemento.reordenar", elementoId: antes.at(-1)!.id, direccion: 1 });
    const orden = (await hijos(dev.id)).map((e) => e.nombre);
    const N = PASOS_ENTREGABLE_BASE.map((p) => p.nombre);
    expect(orden).toEqual([N[0], N[1], N[3], N[2], ...N.slice(4)]);

    // Arrastrar (elemento.colocar): el último pasa a ser el primero; luego vuelve al final (posición fuera de rango = al extremo); posición mala = error.
    const ultimo = (await hijos(dev.id)).at(-1)!;
    await op({ op: "elemento.colocar", elementoId: ultimo.id, posicion: 0 });
    expect((await hijos(dev.id))[0].id).toBe(ultimo.id);
    expect((await hijos(dev.id)).map((e) => e.orden)).toEqual(N.map((_, i) => i));
    await op({ op: "elemento.colocar", elementoId: ultimo.id, posicion: 99 });
    expect((await hijos(dev.id)).map((e) => e.nombre)).toEqual(orden);
    await expect(op({ op: "elemento.colocar", elementoId: ultimo.id, posicion: -1 })).rejects.toThrow(/Posición inválida/);

    // Agregar un paso propio: va al final.
    await op({ op: "elemento.crear", parentId: dev.id, nombre: "Paso extra" });
    expect((await hijos(dev.id)).map((e) => e.nombre).at(-1)).toBe("Paso extra");
    expect(await hijos(dev.id)).toHaveLength(PASOS_ENTREGABLE_BASE.length + 1);

    // Un entregable que ya tiene subelementos no se toca; un subelemento no puede ser entregable; sin plantilla no hay pasos.
    await expect(op({ op: "entregable.pasos", elementoId: devId })).rejects.toThrow(/ya tiene subelementos/);
    const hijo = (await hijos(devId))[0];
    await expect(op({ op: "entregable.pasos", elementoId: hijo.id })).rejects.toThrow(/subelemento/);
    const suelto = await crearItem("Documento");
    await expect(ejecutarOperacion(admin, acceso, { ...t0.tablero, plantillaId: null }, { op: "entregable.pasos", elementoId: suelto })).rejects.toThrow(/plantilla/);
    expect(await hijos(suelto)).toHaveLength(0);
  });

  it("la lista de pasos de la plantilla manda y sobrevive a guardar el tablero como plantilla", async () => {
    const t0 = (await leerTablero(tableroId, acceso))!;
    const grupoId = t0.grupos[0].id;
    const { definicion } = await leerDefinicionPlantilla(plantillaId);
    expect(definicion.pasosEntregable).toBeUndefined(); // sin lista propia: rige la base

    await editarPlantilla(plantillaId, { definicion: { ...definicion, pasosEntregable: ["Primero", "Segundo", "Segundo", " "] as never } });
    expect((await leerDefinicionPlantilla(plantillaId)).definicion.pasosEntregable).toEqual([{ nombre: "Primero" }, { nombre: "Segundo" }]); // limpia

    // Aunque el tablero ya existía, el próximo entregable usa la lista nueva.
    const nuevoId = ((await ejecutarOperacion(admin, acceso, t0.tablero, { op: "elemento.crear", grupoId, nombre: "Con lista nueva" })) as { id: string }).id;
    const r = (await ejecutarOperacion(admin, acceso, t0.tablero, { op: "entregable.pasos", elementoId: nuevoId })) as { id: string; pasos: number };
    expect(r.pasos).toBe(2);

    // Guardar el tablero con el mismo nombre de la plantilla no le pierde los pasos.
    await guardarComoPlantilla(t0, { nombre: NOMBRE }, admin);
    expect((await leerDefinicionPlantilla(plantillaId)).definicion.pasosEntregable).toEqual([{ nombre: "Primero" }, { nombre: "Segundo" }]);

    // Lista vacía = sin pasos.
    await editarPlantilla(plantillaId, { definicion: { ...(await leerDefinicionPlantilla(plantillaId)).definicion, pasosEntregable: [] } });
    const sinPasosId = ((await ejecutarOperacion(admin, acceso, t0.tablero, { op: "elemento.crear", grupoId, nombre: "Sin pasos" })) as { id: string }).id;
    const vacio = (await ejecutarOperacion(admin, acceso, t0.tablero, { op: "entregable.pasos", elementoId: sinPasosId })) as { pasos: number };
    expect(vacio.pasos).toBe(0);
  });

  it("un entregable «Otro» (desarrollo: false) lleva solo «Lecciones aprendidas con el equipo», y la plantilla puede cambiarlo", async () => {
    const t0 = (await leerTablero(tableroId, acceso))!;
    const grupoId = t0.grupos[0].id;
    const op = (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, t0.tablero, datos) as Promise<{ id: string; pasos: number }>;
    const hijos = async (padre: string) => (await leerTablero(tableroId, acceso))!.elementos.filter((e) => e.parentId === padre).sort((a, b) => a.orden - b.orden).map((e) => e.nombre);
    const nuevo = async (nombre: string) => (await op({ op: "elemento.crear", grupoId, nombre })).id;

    // La plantilla de la prueba tiene la lista de desarrollo vacía (test anterior), pero «Otro» sin lista propia: rige la base.
    const otro = await nuevo("Documento de cierre");
    expect((await op({ op: "entregable.pasos", elementoId: otro, desarrollo: false })).pasos).toBe(1);
    expect(await hijos(otro)).toEqual(["Lecciones aprendidas con el equipo"]);
    // Un entregable «Otro» no usa los items de Cierre: no recibe subelemento allí.
    const cierreOtro = (await leerTablero(tableroId, acceso))!.elementos.filter((e) => e.parentId !== null && e.nombre === "Documento de cierre");
    expect(cierreOtro).toHaveLength(0);

    // La plantilla manda: otra lista para «Otro» (y no mueve la de desarrollo).
    const { definicion } = await leerDefinicionPlantilla(plantillaId);
    await editarPlantilla(plantillaId, { definicion: { ...definicion, pasosEntregableOtro: ["Cierre", "Lecciones"] as never } });
    const otro2 = await nuevo("Otro con lista");
    expect((await op({ op: "entregable.pasos", elementoId: otro2, desarrollo: false })).pasos).toBe(2);
    expect(await hijos(otro2)).toEqual(["Cierre", "Lecciones"]);
    const dev = await nuevo("De desarrollo");
    expect((await op({ op: "entregable.pasos", elementoId: dev })).pasos).toBe(0); // su lista sigue vacía

    // Guardar el tablero como la misma plantilla no pierde la lista de «Otro».
    await guardarComoPlantilla(t0, { nombre: NOMBRE }, admin);
    expect((await leerDefinicionPlantilla(plantillaId)).definicion.pasosEntregableOtro).toEqual([{ nombre: "Cierre" }, { nombre: "Lecciones" }]);
  });
});
