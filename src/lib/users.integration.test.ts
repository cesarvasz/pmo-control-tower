// Ligar la cuenta nueva a su persona del directorio y darle el rol Sponsor si es Sponsor de una prioridad (2026-12-29), DE PUNTA A
// PUNTA contra la base real (lee .env.local): crea personas, cuentas de Auth con el mismo correo y, para el Sponsor, un item
// temporal SIN Año en Estrategia (sin Año no sale en Prioridades); entra por primera vez (ensureUser) y revisa. Lo BORRA todo al
// final (también si falla). No corre en `npm test` ni en CI: solo con  USUARIOS_IT=1 npx vitest run src/lib/users.integration.test.ts

import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

const ACTIVO = process.env.USUARIOS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Usuarios · la cuenta nueva se liga a su persona del directorio (integración)", { timeout: 60_000 }, async () => {
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");
  const { ensureUser } = await import("@/lib/users");
  const db = () => getSupabaseAdmin();

  const usuarios: string[] = [];
  const personas: string[] = [];
  const itemsEstrategia: string[] = [];

  const crearCuenta = async (email: string) => {
    const r = await db().auth.admin.createUser({ email, email_confirm: true });
    if (r.error || !r.data.user) throw new Error(`No se pudo crear la cuenta de prueba: ${r.error?.message}`);
    usuarios.push(r.data.user.id);
    return r.data.user.id;
  };
  const crearPersona = async (email: string, appUserId: string | null = null) => {
    const r = await db().from("personas").insert({ nombre: `Prueba liga ${email}`, email, activo: true, app_user_id: appUserId })
      .select("id").single();
    if (r.error || !r.data) throw new Error(`No se pudo crear la persona de prueba: ${r.error?.message}`);
    personas.push(r.data.id);
    return r.data.id;
  };
  const ligadaA = async (personaId: string) =>
    (await db().from("personas").select("app_user_id").eq("id", personaId).single()).data?.app_user_id ?? null;

  afterAll(async () => {
    if (itemsEstrategia.length) await db().from("elementos").delete().in("id", itemsEstrategia);
    if (personas.length) await db().from("personas").delete().in("id", personas);
    for (const id of usuarios) await db().auth.admin.deleteUser(id); // borra también su app_users
  });

  it("la persona que ya estaba en el directorio queda ligada al entrar por primera vez", async () => {
    const email = `prueba-liga-${randomUUID().slice(0, 8)}@example.com`;
    const personaId = await crearPersona(email);
    const uid = await crearCuenta(email);
    const cuenta = await ensureUser({ uid, email, name: "Prueba liga" });
    expect(await ligadaA(personaId)).toBe(uid);
    expect(cuenta.role_id).toBeNull(); // no es Sponsor de nada: sigue en espera
  });

  it("la persona que es Sponsor de una prioridad entra con el rol Sponsor y Prioridades de página principal", async () => {
    const { tableroDeEstrategia } = await import("@/features/tableros/datos/estrategia-app");
    const estId = await tableroDeEstrategia();
    if (!estId) throw new Error("No hay tablero Estrategia");
    const sponsor = (await db().from("tablero_columnas").select("id").eq("tablero_id", estId).eq("tipo", "persona")
      .eq("titulo", "Sponsor").is("archivada_at", null).single()).data;
    if (!sponsor) throw new Error("Estrategia sin columna Sponsor");
    const rol = (await db().from("roles").select("id, name")).data?.find((r) => r.name.trim().toLowerCase() === "sponsor");
    if (!rol) throw new Error("No existe el rol Sponsor");

    const email = `prueba-sponsor-${randomUUID().slice(0, 8)}@example.com`;
    const personaId = await crearPersona(email);
    const grupo = (await db().from("tablero_grupos").select("id").eq("tablero_id", estId).is("archivado_at", null)
      .order("orden").limit(1).single()).data;
    if (!grupo) throw new Error("Estrategia sin grupos");
    const item = await db().from("elementos").insert({ tablero_id: estId, grupo_id: grupo.id, nombre: "Prueba rol Sponsor (temporal)",
      orden: 999999, valores: { [sponsor.id]: [personaId] } }).select("id").single();
    if (item.error || !item.data) throw new Error(`No se pudo crear el item de prueba: ${item.error?.message}`);
    itemsEstrategia.push(item.data.id);

    const uid = await crearCuenta(email);
    const cuenta = await ensureUser({ uid, email, name: "Prueba Sponsor" });
    expect(await ligadaA(personaId)).toBe(uid);
    expect(cuenta).toMatchObject({ role_id: rol.id, default_page: "prioridades" });
  });

  it("no le quita la persona a otra cuenta ni liga si no hay persona con ese correo", async () => {
    const email = `prueba-liga-${randomUUID().slice(0, 8)}@example.com`;
    const duena = await crearCuenta(`otra-${email}`);
    await ensureUser({ uid: duena, email: `otra-${email}`, name: "Dueña" });
    const personaId = await crearPersona(email, duena); // ya ligada a otra cuenta
    const uid = await crearCuenta(email);
    await ensureUser({ uid, email, name: "Prueba liga" });
    expect(await ligadaA(personaId)).toBe(duena);

    const sinPersona = `prueba-sin-${randomUUID().slice(0, 8)}@example.com`;
    const uid2 = await crearCuenta(sinPersona);
    await expect(ensureUser({ uid: uid2, email: sinPersona, name: "Sin persona" })).resolves.toMatchObject({ id: uid2, role_id: null });
  });
});
