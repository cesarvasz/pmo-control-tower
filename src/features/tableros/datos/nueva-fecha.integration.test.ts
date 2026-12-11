// NEW LIMIT DATE CON APROBACIÓN DEL SPONSOR de punta a punta contra la base real (lee .env.local): un tablero «proyecto» chico, sin iniciativa
// (así la solicitud va a los Admins), donde se pide, rechaza, aprueba y cancela una New Limit Date. Google Chat APAGADO en la prueba (no le
// escribe a nadie). Borra lo que crea (también si falla). No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/nueva-fecha.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");
// Sin Chat: la prueba no le manda tarjetas a los Admins de verdad.
if (ACTIVO) {
  delete process.env.GOOGLE_CHAT_LLAVE;
  delete process.env.GOOGLE_CHAT_URL;
}

describe.skipIf(!ACTIVO)("Tableros · New Limit Date con aprobación (integración)", { timeout: 180_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla } = await import("./plantillas");
  const { ejecutarOperacion } = await import("./operaciones");
  const { listarSolicitudesDeTablero, resolverSolicitud, vistasDe } = await import("./nueva-fecha");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const col = (clave: string, titulo: string, rol: string) => ({ clave, nivel: "item" as const, titulo, tipo: "fecha", rol, config: {}, oculta: false, ancho: null });
  const inicial: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "l", titulo: "Entregables", color: null, fase: "L" }],
    columnas: [
      col("lim", "Limit Date", "fecha_limite"), col("nueva", "New Limit Date", "nueva_fecha_limite"),
      { clave: "resp", nivel: "item" as const, titulo: "Responsable", tipo: "persona", rol: "responsable", config: {}, oculta: false, ancho: null },
    ],
    elementos: [{ clave: "e1", grupo: "l", padre: null, nombre: "Entregable 1", valores: {} }],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId); // se lleva las solicitudes (on delete cascade)
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("se pide con razón y responsable, no se escribe a mano, y solo entra en vigor al aprobarla", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: "Prueba automática · New Limit Date", categoria: "proyecto", definicion: inicial as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba New Limit Date", codigo: "TEST-NF" }, admin);

    const leer = async () => (await leerTablero(tableroId, acceso))!;
    const op = async (datos: Record<string, unknown>) => ejecutarOperacion(admin, acceso, (await leer()).tablero, datos) as Promise<Record<string, unknown>>;
    const t0 = await leer();
    const e1 = t0.elementos[0].id;
    // El tablero trae además las columnas por defecto del nivel subelemento (mismo rol): se elige la del nivel del item, no «la primera».
    const colLimite = t0.columnas.find((c) => c.rol === "fecha_limite" && c.nivel === "item")!.id;
    const colNueva = t0.columnas.find((c) => c.rol === "nueva_fecha_limite" && c.nivel === "item")!.id;
    const nueva = async () => (await leer()).elementos[0].valores[colNueva] ?? null;
    const pedir = (fecha: string, extra: Record<string, unknown> = {}) => op({
      op: "nueva_fecha.solicitar", elementoId: e1, columnaId: colNueva, fecha, razon: "El proveedor entregó tarde el ambiente.", responsableRol: "cku", ...extra,
    });

    // La Limit Date se escribe normal; la New Limit Date, no.
    await op({ op: "valor.cambiar", elementoId: e1, columnaId: colLimite, valor: "2027-01-29" });
    await expect(op({ op: "valor.cambiar", elementoId: e1, columnaId: colNueva, valor: "2027-02-15" })).rejects.toThrow(/aprobación del Sponsor/);

    // Pedirla exige razón y responsable.
    await expect(pedir("2027-02-15", { razon: "corta" })).rejects.toThrow(/razón/);
    await expect(pedir("2027-02-15", { responsableRol: "" })).rejects.toThrow(/rol responsable/);
    await expect(pedir("2027-02-15", { responsableRol: "pku" })).rejects.toThrow(/rol responsable/); // solo PM, CKU o Sponsor

    // Sin iniciativa no hay Sponsor: va a los Admins. Queda pendiente y la celda no cambia. El responsable es el ROL (sin iniciativa, sin nombre).
    const r1 = await pedir("2027-02-15") as { solicitud: { id: string; estado: string; sinSponsor: boolean; aprobadores: unknown[]; responsableRol: string; responsableNombre: string }; avisados: string[] };
    expect(r1.solicitud).toMatchObject({ estado: "pendiente", sinSponsor: true, responsableRol: "cku", responsableNombre: "" });
    expect(r1.solicitud.aprobadores.length).toBeGreaterThan(0);
    expect(r1.avisados).toEqual([]); // Chat apagado
    expect(await nueva()).toBeNull();

    // Lo que ve el Sponsor (tarjeta / página de aprobaciones).
    const [s1] = await listarSolicitudesDeTablero(tableroId);
    const vista = (await vistasDe([s1])).get(s1.id)!;
    expect(vista).toMatchObject({ proyecto: "TEST-NF · Prueba New Limit Date", elemento: "Entregable 1", fecha: "15/02/2027", fechaLimite: "29/01/2027", fechaAnterior: null });

    // Pedir otra mientras hay una pendiente cancela la anterior.
    const r2 = await pedir("2027-02-19") as { solicitud: { id: string } };
    const lista = await listarSolicitudesDeTablero(tableroId);
    expect(lista.find((s) => s.id === r1.solicitud.id)?.estado).toBe("cancelada");
    expect(lista.find((s) => s.id === r2.solicitud.id)?.estado).toBe("pendiente");

    // Solo un aprobador o un Admin la resuelve; rechazar exige motivo.
    const otro = { email: "otro@local", nombre: "Otro", uid: null, esAdmin: false };
    await expect(resolverSolicitud({ id: r2.solicitud.id, decision: "aprobar", quien: otro, via: "app" })).rejects.toThrow(/Solo un Admin/);
    await expect(op({ op: "nueva_fecha.resolver", solicitudId: r2.solicitud.id, decision: "rechazar", motivo: "" })).rejects.toThrow(/motivo/);

    // Rechazada: se descarta y la celda sigue igual.
    const rech = await op({ op: "nueva_fecha.resolver", solicitudId: r2.solicitud.id, decision: "rechazar", motivo: "Falta el plan de mitigación" }) as { solicitud: { estado: string; motivoRechazo: string } };
    expect(rech.solicitud).toMatchObject({ estado: "rechazada", motivoRechazo: "Falta el plan de mitigación" });
    expect(await nueva()).toBeNull();

    // Aprobada: entra en vigor (con historial a nombre de quien aprobó) y ya no se puede resolver otra vez.
    const r3 = await pedir("2027-02-26") as { solicitud: { id: string } };
    await op({ op: "nueva_fecha.resolver", solicitudId: r3.solicitud.id, decision: "aprobar" });
    expect(await nueva()).toBe("2027-02-26");
    const hist = await db.from("tablero_historial").select("usuario_email, despues").eq("elemento_id", e1).eq("columna_id", colNueva);
    expect(hist.data?.some((h) => h.usuario_email === admin.email && h.despues === "2027-02-26")).toBe(true);
    await expect(op({ op: "nueva_fecha.resolver", solicitudId: r3.solicitud.id, decision: "aprobar" })).rejects.toThrow(/ya está aprobada/);

    // La siguiente parte de la vigente; cancelarla la retira sin tocar la celda.
    const r4 = await pedir("2027-03-05") as { solicitud: { id: string; fechaAnterior: string } };
    expect(r4.solicitud.fechaAnterior).toBe("2027-02-26");
    await expect(pedir("2027-02-26")).rejects.toThrow(/ya es la New Limit Date vigente/);
    await op({ op: "nueva_fecha.cancelar", solicitudId: r4.solicitud.id });
    expect((await listarSolicitudesDeTablero(tableroId)).find((s) => s.id === r4.solicitud.id)?.estado).toBe("cancelada");
    expect(await nueva()).toBe("2027-02-26");

    // Medición por item: la aprobación fijó el rol responsable del atraso (el de la solicitud) y ya no se cambia a mano.
    const atrasoRol = async (id: string) => (await db.from("elementos").select("atraso_rol").eq("id", id).single()).data?.atraso_rol ?? null;
    expect(await atrasoRol(e1)).toBe("cku");
    // Solo los proyectos creados desde una iniciativa se miden por item.
    await expect(op({ op: "elemento.atraso_rol", elementoId: e1, rol: "pm" })).rejects.toThrow(/se miden por item/);
    await db.from("tableros").update({ desde_iniciativa: "IN-PRUEBA" }).eq("id", tableroId);
    await expect(op({ op: "elemento.atraso_rol", elementoId: e1, rol: "pm" })).rejects.toThrow(/New Limit Date/);
    // Sin New Limit Date lo elige el PM, sin aprobación; solo PM, CKU o Sponsor; se puede quitar.
    const g = (await leer()).grupos[0].id;
    const e2 = (await op({ op: "elemento.crear", grupoId: g, nombre: "Entregable 2" }) as { id: string }).id;
    expect(await atrasoRol(e2)).toBeNull();
    await expect(op({ op: "elemento.atraso_rol", elementoId: e2, rol: "pku" })).rejects.toThrow(/PM, CKU o Sponsor/);
    await op({ op: "elemento.atraso_rol", elementoId: e2, rol: "sponsor" });
    expect(await atrasoRol(e2)).toBe("sponsor");
    expect((await leer()).elementos.find((e) => e.id === e2)?.atrasoRol).toBe("sponsor");
    await op({ op: "elemento.atraso_rol", elementoId: e2, rol: null });
    expect(await atrasoRol(e2)).toBeNull();
    const h = await db.from("tablero_historial").select("campo, antes, despues").eq("elemento_id", e2).eq("campo", "atraso_rol");
    expect(h.data?.length).toBe(2);
  });
});
