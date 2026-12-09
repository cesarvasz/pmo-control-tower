// «Agregar entregable» DE PUNTA A PUNTA contra la base real (lee .env.local): un tablero creado desde una plantilla chica, un entregable de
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
    grupos: [{ clave: "g1", titulo: "Launch", color: null, fase: "L" }],
    columnas: [{ clave: "c1", nivel: "item", titulo: "Notas", tipo: "texto", rol: null, config: {}, oculta: false, ancho: null }],
    elementos: [],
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
    const hijos = async (padre: string) => (await leerTablero(tableroId, acceso))!.elementos.filter((e) => e.parentId === padre).sort((a, b) => a.orden - b.orden);

    const dev = await op({ op: "entregable.crear", grupoId, nombre: "  Módulo de pagos ", desarrollo: true });
    expect(dev.pasos).toBe(PASOS_ENTREGABLE_BASE.length);
    const item = (await leerTablero(tableroId, acceso))!.elementos.find((e) => e.id === dev.id)!;
    expect(item).toMatchObject({ nombre: "Módulo de pagos", parentId: null, grupoId });
    expect((await hijos(dev.id)).map((e) => e.nombre)).toEqual([...PASOS_ENTREGABLE_BASE]);

    // Reordenar: «UAT xCKU» (4.º) sube; el primero no puede subir y el último no puede bajar (sin efecto, sin error).
    const antes = await hijos(dev.id);
    await op({ op: "elemento.reordenar", elementoId: antes[3].id, direccion: -1 });
    await op({ op: "elemento.reordenar", elementoId: antes[0].id, direccion: -1 });
    await op({ op: "elemento.reordenar", elementoId: antes.at(-1)!.id, direccion: 1 });
    const orden = (await hijos(dev.id)).map((e) => e.nombre);
    expect(orden).toEqual([PASOS_ENTREGABLE_BASE[0], PASOS_ENTREGABLE_BASE[1], PASOS_ENTREGABLE_BASE[3], PASOS_ENTREGABLE_BASE[2], PASOS_ENTREGABLE_BASE[4], PASOS_ENTREGABLE_BASE[5]]);

    // Agregar un paso propio: va al final.
    await op({ op: "elemento.crear", parentId: dev.id, nombre: "Paso extra" });
    expect((await hijos(dev.id)).map((e) => e.nombre).at(-1)).toBe("Paso extra");
    expect(await hijos(dev.id)).toHaveLength(PASOS_ENTREGABLE_BASE.length + 1);

    // Un entregable que no es de desarrollo no lleva pasos.
    const otro = await op({ op: "entregable.crear", grupoId, nombre: "Documento", desarrollo: false });
    expect(otro.pasos).toBe(0);
    expect(await hijos(otro.id)).toHaveLength(0);

    // Sin nombre, o en un tablero que no nació de una plantilla: no se crea.
    await expect(op({ op: "entregable.crear", grupoId, nombre: "  ", desarrollo: true })).rejects.toThrow(/nombre/);
    await expect(ejecutarOperacion(admin, acceso, { ...t0.tablero, plantillaId: null }, { op: "entregable.crear", grupoId, nombre: "X", desarrollo: true }))
      .rejects.toThrow(/plantilla/);
  });

  it("la lista de pasos de la plantilla manda y sobrevive a guardar el tablero como plantilla", async () => {
    const t0 = (await leerTablero(tableroId, acceso))!;
    const grupoId = t0.grupos[0].id;
    const { definicion } = await leerDefinicionPlantilla(plantillaId);
    expect(definicion.pasosEntregable).toBeUndefined(); // sin lista propia: rige la base

    await editarPlantilla(plantillaId, { definicion: { ...definicion, pasosEntregable: ["Primero", "Segundo", "Segundo", " "] } });
    expect((await leerDefinicionPlantilla(plantillaId)).definicion.pasosEntregable).toEqual(["Primero", "Segundo"]); // limpia

    // Aunque el tablero ya existía, el próximo entregable usa la lista nueva.
    const r = (await ejecutarOperacion(admin, acceso, t0.tablero, { op: "entregable.crear", grupoId, nombre: "Con lista nueva", desarrollo: true })) as { id: string; pasos: number };
    expect(r.pasos).toBe(2);

    // Guardar el tablero con el mismo nombre de la plantilla no le pierde los pasos.
    await guardarComoPlantilla(t0, { nombre: NOMBRE }, admin);
    expect((await leerDefinicionPlantilla(plantillaId)).definicion.pasosEntregable).toEqual(["Primero", "Segundo"]);

    // Lista vacía = sin pasos.
    await editarPlantilla(plantillaId, { definicion: { ...(await leerDefinicionPlantilla(plantillaId)).definicion, pasosEntregable: [] } });
    const vacio = (await ejecutarOperacion(admin, acceso, t0.tablero, { op: "entregable.crear", grupoId, nombre: "Sin pasos", desarrollo: true })) as { pasos: number };
    expect(vacio.pasos).toBe(0);
  });
});
