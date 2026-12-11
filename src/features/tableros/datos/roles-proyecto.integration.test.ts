// Responsable por ROL DE PUNTA A PUNTA contra la base real (lee .env.local): un tablero «proyecto» creado desde una plantilla chica con un elemento marcado con el rol PM,
// marcar y quitar el rol con la op, que elegir a una persona a mano saque al elemento del rol, que la plantilla guarde la marca y que «Reasignar roles» pida una iniciativa.
// Borra lo que crea (también si falla). No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/roles-proyecto.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · responsable por rol (integración)", { timeout: 120_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla, guardarComoPlantilla, leerDefinicionPlantilla } = await import("./plantillas");
  const { ejecutarOperacion } = await import("./operaciones");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const NOMBRE = "Prueba automática · responsable por rol";
  const inicial: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "g1", titulo: "Entregables", color: null, fase: null }],
    columnas: [{ clave: "r", nivel: "item", titulo: "Responsable", tipo: "persona", rol: "responsable", config: { multiple: true }, oculta: false, ancho: null }],
    elementos: [{ clave: "e1", grupo: "g1", padre: null, nombre: "Cierre", valores: {}, responsableRol: "pm" }],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId);
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("el elemento nace marcado, se marca y desmarca con la op, y elegir a una persona a mano lo saca del rol", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: NOMBRE, categoria: "proyecto", definicion: inicial as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba rol", codigo: "TEST-R" }, admin);
    const t0 = (await leerTablero(tableroId, acceso))!;
    const op = (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, t0.tablero, datos) as Promise<Record<string, unknown>>;
    const leer = async (id: string) => (await leerTablero(tableroId, acceso))!.elementos.find((e) => e.id === id)!;
    const colResp = t0.columnas.find((c) => c.rol === "responsable" && c.nivel === "item")!;
    const cierre = t0.elementos.find((e) => e.nombre === "Cierre")!;
    expect(cierre.responsableRol).toBe("pm"); // la marca de la plantilla llega al proyecto

    // Quitar y volver a poner el rol (el tablero no nació de una iniciativa: queda marcado, sin persona).
    expect(await op({ op: "elemento.rol_responsable", elementoId: cierre.id, rol: null })).toEqual({ rol: null, asignados: null });
    expect((await leer(cierre.id)).responsableRol).toBeNull();
    expect(await op({ op: "elemento.rol_responsable", elementoId: cierre.id, rol: "cku" })).toEqual({ rol: "cku", asignados: null });
    expect((await leer(cierre.id)).responsableRol).toBe("cku");
    await expect(op({ op: "elemento.rol_responsable", elementoId: cierre.id, rol: "sponsor" })).rejects.toThrow(/rol/);

    // Elegir a una persona a mano en la celda lo saca del rol.
    const persona = (await db.from("personas").select("id").limit(1).single()).data!.id;
    await op({ op: "valor.cambiar", elementoId: cierre.id, columnaId: colResp.id, valor: [persona] });
    const despues = await leer(cierre.id);
    expect(despues.responsableRol).toBeNull();
    expect(despues.valores[colResp.id]).toEqual([persona]);
  });

  it("el Responsable principal y los secundarios: cambiar solo a los secundarios no lo saca del rol; cambiar al principal sí", async () => {
    const db = getSupabaseAdmin();
    const t0 = (await leerTablero(tableroId, acceso))!;
    const op = (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, t0.tablero, datos) as Promise<Record<string, unknown>>;
    const leer = async (id: string) => (await leerTablero(tableroId, acceso))!.elementos.find((e) => e.id === id)!;
    const colResp = t0.columnas.find((c) => c.rol === "responsable" && c.nivel === "item")!;
    const cierre = t0.elementos.find((e) => e.nombre === "Cierre")!;
    const [a, b, c] = (await db.from("personas").select("id").limit(3)).data!.map((p) => p.id);
    await op({ op: "valor.cambiar", elementoId: cierre.id, columnaId: colResp.id, valor: [a, b] });
    await op({ op: "elemento.rol_responsable", elementoId: cierre.id, rol: "pm" }); // sin iniciativa: solo la marca, la lista no cambia
    expect((await leer(cierre.id)).responsableRol).toBe("pm");
    expect((await leer(cierre.id)).valores[colResp.id]).toEqual([a, b]);
    await op({ op: "valor.cambiar", elementoId: cierre.id, columnaId: colResp.id, valor: [a, c] }); // solo cambian los secundarios
    expect((await leer(cierre.id)).responsableRol).toBe("pm");
    await op({ op: "valor.cambiar", elementoId: cierre.id, columnaId: colResp.id, valor: [c, a] }); // cambia el principal
    expect((await leer(cierre.id)).responsableRol).toBeNull();
    expect((await leer(cierre.id)).valores[colResp.id]).toEqual([c, a]);
  });

  it("«Reasignar roles» necesita que el proyecto haya nacido de una iniciativa", async () => {
    const t0 = (await leerTablero(tableroId, acceso))!;
    await expect(ejecutarOperacion(admin, acceso, t0.tablero, { op: "proyecto.roles" })).rejects.toThrow(/no nació de una iniciativa/);
  });

  it("guardar el tablero como plantilla conserva la marca de rol", async () => {
    const t0 = (await leerTablero(tableroId, acceso))!;
    const cierre = t0.elementos.find((e) => e.nombre === "Cierre")!;
    await ejecutarOperacion(admin, acceso, t0.tablero, { op: "elemento.rol_responsable", elementoId: cierre.id, rol: "pm" });
    const t1 = (await leerTablero(tableroId, acceso))!;
    await guardarComoPlantilla(t1, { nombre: NOMBRE, conElementos: true }, admin);
    const { definicion } = await leerDefinicionPlantilla(plantillaId);
    expect(definicion.elementos.find((e) => e.nombre === "Cierre")?.responsableRol).toBe("pm");
  });
});
