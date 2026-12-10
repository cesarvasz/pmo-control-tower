// Costos de software (popup del Plan Cost) DE PUNTA A PUNTA contra la base real (lee .env.local): agregar, cambiar, quitar (se archiva) y el
// historial. Borra lo que crea (también si falla; el tablero se borra en cascada con sus costos). No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/costos-software.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · costos de software (integración)", { timeout: 120_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla } = await import("./plantillas");
  const { ejecutarOperacion } = await import("./operaciones");
  const { leerCostosSoftware } = await import("./costos-software");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const inicial: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "g1", titulo: "Launch", color: null, fase: "L" }],
    columnas: [{ clave: "c1", nivel: "item", titulo: "Plan Cost $", tipo: "costo_cpm", rol: "costo_plan", config: { modo: "plan" }, oculta: true, ancho: null }],
    elementos: [],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId);
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("agrega, cambia y quita (archiva) los costos, y deja historial", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: "Prueba automática · costos de software", categoria: "libre", definicion: inicial as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba costos de software", codigo: "TEST-SW" }, admin);
    const t = (await leerTablero(tableroId, acceso))!;
    const guardar = (lineas: unknown) => ejecutarOperacion(admin, acceso, t.tablero, { op: "costos_software.guardar", lineas }) as Promise<{ costosSoftware: { id: string; descripcion: string; monto: number }[] }>;

    const r1 = await guardar([{ descripcion: "Licencias Jira", monto: "1,200.50" }, { descripcion: "AWS", monto: 300 }]);
    expect(r1.costosSoftware.map((x) => [x.descripcion, x.monto])).toEqual([["Licencias Jira", 1200.5], ["AWS", 300]]);

    const [jira, aws] = r1.costosSoftware;
    const r2 = await guardar([{ id: aws.id, descripcion: "AWS anual", monto: 3600 }, { descripcion: "Figma", monto: 45 }]);
    expect(r2.costosSoftware.map((x) => x.descripcion)).toEqual(["AWS anual", "Figma"]);
    expect(await leerCostosSoftware(tableroId)).toEqual(r2.costosSoftware);

    // Jira se quitó: no se borra, queda archivado.
    const archivado = (await db.from("costos_software").select("archivado_at").eq("id", jira.id).single()).data!;
    expect(archivado.archivado_at).not.toBeNull();
    const hist = (await db.from("tablero_historial").select("campo").eq("tablero_id", tableroId).eq("campo", "costos_software")).data!;
    expect(hist).toHaveLength(2);

    // Lo inválido no se guarda.
    await expect(guardar([{ descripcion: "", monto: 5 }])).rejects.toThrow("Falta la descripción");
    await expect(guardar([{ id: jira.id, descripcion: "Jira", monto: 5 }])).rejects.toThrow("ya no existe");
    expect((await leerCostosSoftware(tableroId)).length).toBe(2);
  });
});
