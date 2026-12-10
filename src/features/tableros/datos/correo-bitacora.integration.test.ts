// Correo a la bitácora de un PROYECTO de punta a punta contra la base real (lee .env.local): un proyecto creado desde una plantilla chica
// propia nace con su «ID» (TEST-M-001…), cada entregable y actividad tiene su dirección, y un correo a esa dirección queda en SU bitácora
// una sola vez. Borra lo que crea (también si falla). No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/correo-bitacora.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · correo a la bitácora de un proyecto (integración)", { timeout: 120_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla } = await import("./plantillas");
  const { asegurarIdsElementos } = await import("./ids-elemento");
  const { correoDeElemento, recibirCorreo } = await import("./correo-bitacora");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");

  // Una cuenta de prueba (solo en este proceso): las direcciones salen «pruebas-bitacora+…@c807.com».
  process.env.BITACORA_CORREO = "pruebas-bitacora@c807.com";

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const definicion: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "g1", titulo: "L | Launch", color: null, fase: "L" }],
    columnas: [{ clave: "c1", nivel: "item", titulo: "Notas", tipo: "texto", rol: null, config: {}, oculta: false, ancho: null }],
    elementos: [
      { clave: "e1", grupo: "g1", padre: null, nombre: "Entregable A", valores: {} },
      { clave: "s1", grupo: null, padre: "e1", nombre: "Actividad A1", valores: {} },
      { clave: "e2", grupo: "g1", padre: null, nombre: "Entregable B", valores: {} },
    ],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId); // en cascada: elementos, bitácora y bitacora_correos
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("el proyecto nace con su ID y el correo a la dirección de una actividad queda en su bitácora", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: "Prueba automática · correo de bitácora", categoria: "libre", definicion: definicion as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba correo de bitácora", codigo: "TEST-M", categoria: "proyecto" }, admin);

    // Nace con la columna «ID» en los dos niveles y un solo contador, en el orden del tablero (entregable → sus actividades).
    const t = (await leerTablero(tableroId, acceso))!;
    const idItem = t.columnas.find((c) => c.nivel === "item" && c.rol === "id_elemento")!;
    const idSub = t.columnas.find((c) => c.nivel === "sub" && c.rol === "id_elemento")!;
    expect(idItem && idSub).toBeTruthy();
    const por = (nombre: string) => t.elementos.find((e) => e.nombre === nombre)!;
    expect(por("Entregable A").valores[idItem.id]).toBe("TEST-M-001");
    expect(por("Actividad A1").valores[idSub.id]).toBe("TEST-M-002");
    expect(por("Entregable B").valores[idItem.id]).toBe("TEST-M-003");
    expect(await asegurarIdsElementos(tableroId)).toBe(0); // ya está: no renumera

    // Cada entregable y actividad tiene su dirección.
    const actividad = por("Actividad A1");
    const direccion = (await correoDeElemento(t, actividad.id))!;
    expect(direccion).toMatch(/^pruebas-bitacora\+test-m-002\.[a-z2-9]{6}@c807\.com$/);
    expect(await correoDeElemento(t, por("Entregable A").id)).toMatch(/^pruebas-bitacora\+test-m-001\./);

    const correo = {
      mensajeId: `<prueba-correo-bitacora-${Date.now()}@local>`, de: { email: "Alguien.Prueba@c807.com", nombre: "Alguien" }, para: [direccion],
      asunto: "Avance de la actividad", texto: "Ya quedó.\n\nEl lun, 7 dic 2026 a las 9:00, Otra <otra@c807.com> escribió:\n> ¿Cómo va?", adjuntos: [],
    };
    const [r] = await recibirCorreo(correo);
    expect(r).toMatchObject({ estado: "creado", elemento: "TEST-M-002 · Actividad A1" });
    const leer = async () => (await db.from("elemento_comentarios").select("texto, autor_email, elemento_id").eq("tablero_id", tableroId).is("borrado_at", null)).data ?? [];
    expect(await leer()).toEqual([{ texto: "✉️ Por correo · Avance de la actividad\n\nYa quedó.", autor_email: "alguien.prueba@c807.com", elemento_id: actividad.id }]);

    // El mismo correo otra vez (el script reintentó) no se duplica.
    expect((await recibirCorreo(correo))[0].estado).toBe("repetido");
    // Otra etiqueta (adivinada), o un remitente de fuera: no entra.
    const otraEtiqueta = direccion.replace(/\.([a-z2-9]{6})@/, (_m, e: string) => `.${e === "aaaaaa" ? "bbbbbb" : "aaaaaa"}@`);
    expect((await recibirCorreo({ ...correo, mensajeId: `${correo.mensajeId}-2`, para: [otraEtiqueta] }))[0].estado).toBe("ignorado");
    expect((await recibirCorreo({ ...correo, mensajeId: `${correo.mensajeId}-3`, de: { email: "x@gmail.com", nombre: "" } }))[0].estado).toBe("ignorado");
    expect(await leer()).toHaveLength(1);
  });
});
