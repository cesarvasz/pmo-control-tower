// CPM AUTOMÁTICO DE PUNTA A PUNTA contra la base real (lee .env.local): un tablero «proyecto» chico (Kick Off, un entregable con subelementos y un cierre) al
// que se le pone la fecha de inicio, se le capturan los Days, se reordena y se le quita la fecha. Borra lo que crea (también si falla).
// No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/cronograma-auto.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · CPM automático (integración)", { timeout: 180_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla } = await import("./plantillas");
  const { ejecutarOperacion } = await import("./operaciones");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const col = (clave: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string) =>
    ({ clave, nivel, titulo, tipo, rol, config: {}, oculta: false, ancho: null });
  const inicial: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "v", titulo: "V | Valuación", color: null, fase: "V" }, { clave: "l", titulo: "Entregables", color: null, fase: "L" }, { clave: "c", titulo: "Cierre", color: null, fase: null }],
    columnas: [
      col("p", "item", "CPM", "timeline", "plan"), col("d", "item", "Days", "numero", "dias_plan"),
      col("ps", "sub", "CPM", "timeline", "plan"), col("ds", "sub", "Days", "numero", "dias_plan"),
    ],
    elementos: [
      { clave: "kick", grupo: "v", padre: null, nombre: "Kick Off", valores: {} },
      { clave: "e1", grupo: "l", padre: null, nombre: "Entregable 1", valores: {} },
      { clave: "s1", grupo: null, padre: "e1", nombre: "Paso 1", valores: {} },
      { clave: "s2", grupo: null, padre: "e1", nombre: "Paso 2", valores: {} },
      { clave: "cierre", grupo: "c", padre: null, nombre: "Cierre", valores: {} },
    ],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId);
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("con fecha de inicio el CPM sale en cadena de los Días, se mueve con el orden, no se escribe a mano y al quitar la fecha se conserva", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: "Prueba automática · CPM automático", categoria: "proyecto", definicion: inicial as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba CPM", codigo: "TEST-CPM" }, admin);

    const leer = async () => (await leerTablero(tableroId, acceso))!;
    const op = async (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, (await leer()).tablero, datos) as Promise<Record<string, unknown>>;
    const t0 = await leer();
    const id = (nombre: string) => t0.elementos.find((e) => e.nombre === nombre)!.id;
    const colum = (nivel: "item" | "sub", rol: string) => t0.columnas.find((c) => c.nivel === nivel && c.rol === rol)!;
    const cpm = async (nombre: string) => (await leer()).elementos.find((e) => e.nombre === nombre)!.valores[(colum(nombre.startsWith("Paso") ? "sub" : "item", "plan")).id] ?? null;
    const dias = (nombre: string, valor: number | null) => op({
      op: "valor.cambiar", elementoId: id(nombre), columnaId: colum(nombre.startsWith("Paso") ? "sub" : "item", "dias_plan").id, valor,
    });

    // Sin fecha de inicio, el CPM sigue siendo manual: los Días no mueven nada.
    await dias("Kick Off", 2);
    expect(await cpm("Kick Off")).toBeNull();

    // Con fecha de inicio (lunes 2026-01-05): lo que ya tiene Días se calcula.
    await op({ op: "tablero.fecha_inicio", fechaInicio: "2026-01-05" });
    expect(await cpm("Kick Off")).toEqual({ desde: "2026-01-05", hasta: "2026-01-06" });

    // Los subelementos van en cadena después del Kick Off; el entregable toma el mínimo y el máximo de ellos; el cierre sigue al entregable.
    await dias("Paso 1", 3);
    await dias("Paso 2", 2);
    await dias("Cierre", 1);
    expect(await cpm("Paso 1")).toEqual({ desde: "2026-01-07", hasta: "2026-01-09" });
    expect(await cpm("Paso 2")).toEqual({ desde: "2026-01-12", hasta: "2026-01-13" });
    expect(await cpm("Entregable 1")).toEqual({ desde: "2026-01-07", hasta: "2026-01-13" });
    expect(await cpm("Cierre")).toEqual({ desde: "2026-01-14", hasta: "2026-01-14" });

    // Cambiar los Días de uno mueve a los que le siguen.
    await dias("Kick Off", 4);
    expect(await cpm("Paso 1")).toEqual({ desde: "2026-01-09", hasta: "2026-01-13" });
    expect(await cpm("Cierre")).toEqual({ desde: "2026-01-16", hasta: "2026-01-16" });

    // Subir un paso (cambia de posición): su fecha se recalcula en base al anterior.
    await op({ op: "elemento.reordenar", elementoId: id("Paso 2"), direccion: -1 });
    expect(await cpm("Paso 2")).toEqual({ desde: "2026-01-09", hasta: "2026-01-12" });
    expect(await cpm("Paso 1")).toEqual({ desde: "2026-01-13", hasta: "2026-01-15" });

    // Sin Días no hay CPM (se limpia) y la cadena sigue desde el último fin calculado.
    await dias("Paso 2", null);
    expect(await cpm("Paso 2")).toBeNull();
    expect(await cpm("Paso 1")).toEqual({ desde: "2026-01-09", hasta: "2026-01-13" });

    // El CPM calculado no se escribe a mano.
    await expect(op({ op: "valor.cambiar", elementoId: id("Cierre"), columnaId: colum("item", "plan").id, valor: { desde: "2026-02-01", hasta: "2026-02-02" } })).rejects.toThrow(/se calcula solo/);

    // Solo un Admin cambia el inicio del proyecto: quien no lo es (aunque edite el tablero) recibe 403 y la fecha no cambia.
    const noAdmin: Acceso = { usuario: { rolId: "pm", esAdmin: false, personaId: null }, reglas: [] };
    await expect(ejecutarOperacion(admin, noAdmin, (await leer()).tablero, { op: "tablero.fecha_inicio", fechaInicio: "2026-03-02" })).rejects.toThrow(/Solo un Admin/);
    expect((await leer()).tablero.fechaInicio).toBe("2026-01-05");

    // Mover la fecha de inicio mueve todo; una fecha inválida se rechaza.
    await op({ op: "tablero.fecha_inicio", fechaInicio: "2026-02-02" });
    expect(await cpm("Kick Off")).toEqual({ desde: "2026-02-02", hasta: "2026-02-05" });
    await expect(op({ op: "tablero.fecha_inicio", fechaInicio: "2026-02-30" })).rejects.toThrow(/no es válida/);

    // Quitar la fecha: el CPM vuelve a ser manual y conserva lo que tenía.
    await op({ op: "tablero.fecha_inicio", fechaInicio: null });
    expect(await cpm("Kick Off")).toEqual({ desde: "2026-02-02", hasta: "2026-02-05" });
    await op({ op: "valor.cambiar", elementoId: id("Cierre"), columnaId: colum("item", "plan").id, valor: { desde: "2026-03-02", hasta: "2026-03-03" } });
    expect(await cpm("Cierre")).toEqual({ desde: "2026-03-02", hasta: "2026-03-03" });
  });
});
