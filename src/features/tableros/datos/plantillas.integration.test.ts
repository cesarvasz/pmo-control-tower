// Plantillas DE PUNTA A PUNTA contra la base real (lee .env.local): guarda el piloto como plantilla,
// crea un tablero desde ella y comprueba que nace igual. Borra lo que crea (también si falla).
// Necesita el piloto importado (piloto.integration.test.ts). No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/plantillas.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · plantillas (integración)", { timeout: 120_000 }, async () => {
  const { leerTablero, listarTableros } = await import("./tableros");
  const { guardarComoPlantilla, crearDesdePlantilla, listarPlantillas, editarPlantilla, plantillasConClase, claseDePlantilla } = await import("./plantillas");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");
  const { leerDefinicionPlantilla } = await import("./plantillas");
  const { agregarGrupo, editarGrupo, guardarColumnaDef } = await import("../dominio/estructura-plantilla");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const NOMBRE = "Prueba automática · VALOR nueva plantilla";
  let plantillaId = "";
  let nuevoId = "";

  afterAll(async () => {
    if (nuevoId) await getSupabaseAdmin().from("tableros").delete().eq("id", nuevoId);
    if (plantillaId) await getSupabaseAdmin().from("plantillas").delete().eq("id", plantillaId);
  });

  it("guarda el piloto como plantilla y crea un tablero igual", async () => {
    const piloto = (await listarTableros(acceso)).find((t) => t.codigo === "PM-013" && t.mondayBoardId);
    expect(piloto, "piloto PM-013 importado").toBeDefined();
    const original = (await leerTablero(piloto!.id, acceso))!;

    plantillaId = await guardarComoPlantilla(original, { nombre: NOMBRE, conElementos: true }, admin);
    const p = (await listarPlantillas()).find((x) => x.id === plantillaId)!;
    // Cuenta lo que tenga el piloto hoy (antes eran cifras fijas 31/123 y el piloto sigue creciendo).
    expect(p.resumen).toMatchObject({
      grupos: original.grupos.length,
      elementos: original.elementos.filter((e) => !e.parentId).length,
      subelementos: original.elementos.filter((e) => e.parentId).length,
    });

    nuevoId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba desde plantilla", codigo: "TEST-P" }, admin);
    const nuevo = (await leerTablero(nuevoId, acceso))!;
    expect(nuevo.tablero).toMatchObject({ categoria: "proyecto", plantillaId, mondayBoardId: null });
    const forma = (t: typeof original) => t.columnas.map((c) => [c.nivel, c.titulo, c.tipo, c.rol]).sort();
    // Todo lo del piloto está, y además cada columna del item tiene su copia en los subelementos (salvo el ID automático).
    const nuevas = forma(nuevo);
    for (const c of forma(original)) expect(nuevas).toContainEqual(c);
    const titulosSub = new Set(nuevo.columnas.filter((c) => c.nivel === "sub").map((c) => c.titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()));
    for (const c of nuevo.columnas.filter((x) => x.nivel === "item" && x.tipo !== "autonumero")) {
      const llave = c.titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      expect(titulosSub.has(llave) || c.tipo === "formula" || c.tipo === "espejo", `«${c.titulo}» en subelementos`).toBe(true);
    }
    expect(nuevo.grupos.map((g) => [g.titulo, g.fase])).toEqual(original.grupos.map((g) => [g.titulo, g.fase]));
    expect(nuevo.elementos.map((e) => e.nombre).sort()).toEqual(original.elementos.map((e) => e.nombre).sort());

    // Solo valores "de estructura": el Type (lista) sí; status, personas y fechas no.
    const tipo = nuevo.columnas.find((c) => c.rol === "tipo_elemento" && c.nivel === "item")!;
    const status = nuevo.columnas.find((c) => c.rol === "status" && c.nivel === "item")!;
    expect(nuevo.elementos.filter((e) => !e.parentId).every((e) => Array.isArray(e.valores[tipo.id]))).toBe(true);
    expect(nuevo.elementos.some((e) => status.id in e.valores)).toBe(false);
    expect(nuevo.elementos.every((e) => e.responsables.length === 0 && e.mondayItemId === null)).toBe(true);

    // Guardar con el mismo nombre actualiza la versión.
    expect(await guardarComoPlantilla(original, { nombre: NOMBRE }, admin)).toBe(plantillaId);
    expect((await listarPlantillas()).find((x) => x.id === plantillaId)!.version).toBe(2);
  });

  it("edita la plantilla: Clase A/B/C, y solo las que tienen Clase sirven para clasificar", async () => {
    const piloto = (await listarTableros(acceso)).find((t) => t.codigo === "PM-013" && t.mondayBoardId)!;
    const original = (await leerTablero(piloto.id, acceso))!;
    if (!plantillaId) plantillaId = await guardarComoPlantilla(original, { nombre: NOMBRE }, admin);

    // Recién guardada no tiene Clase: no se ofrece ni se puede usar para clasificar.
    expect((await listarPlantillas()).find((x) => x.id === plantillaId)!.clase).toBeNull();
    expect((await plantillasConClase()).some((x) => x.id === plantillaId)).toBe(false);
    await expect(claseDePlantilla(plantillaId)).rejects.toThrow(/no tiene Clase/);

    await editarPlantilla(plantillaId, { clase: "B", descripcion: "  Proyecto clase B  " });
    const p = (await listarPlantillas()).find((x) => x.id === plantillaId)!;
    expect(p).toMatchObject({ nombre: NOMBRE, clase: "B", descripcion: "Proyecto clase B" });
    expect(await claseDePlantilla(plantillaId)).toEqual({ nombre: NOMBRE, clase: "B" });
    expect((await plantillasConClase()).find((x) => x.id === plantillaId)).toMatchObject({ clase: "B" });

    // Guardar de nuevo el tablero con el mismo nombre no le quita la Clase.
    await guardarComoPlantilla(original, { nombre: NOMBRE }, admin);
    expect((await listarPlantillas()).find((x) => x.id === plantillaId)!.clase).toBe("B");

    await expect(editarPlantilla(plantillaId, { clase: "Z" })).rejects.toThrow(/Clase/);
    await expect(editarPlantilla(plantillaId, { nombre: "   " })).rejects.toThrow(/nombre/);
    await expect(editarPlantilla("00000000-0000-4000-8000-000000000000", { clase: "A" })).rejects.toThrow(/no encontrada/);

    await editarPlantilla(plantillaId, { clase: null }); // se le puede quitar
    expect((await listarPlantillas()).find((x) => x.id === plantillaId)!.clase).toBeNull();
  });

  it("edita la estructura: grupos y columnas; lo inválido se rechaza y un tablero nuevo nace con lo editado", async () => {
    const piloto = (await listarTableros(acceso)).find((t) => t.codigo === "PM-013" && t.mondayBoardId)!;
    const original = (await leerTablero(piloto.id, acceso))!;
    if (!plantillaId) plantillaId = await guardarComoPlantilla(original, { nombre: NOMBRE, conElementos: true }, admin);

    const { definicion: antes } = await leerDefinicionPlantilla(plantillaId);
    const { version: v0 } = (await listarPlantillas()).find((x) => x.id === plantillaId)!;

    // Un grupo nuevo al final, otro renombrado, y una columna de texto nueva (al final de las de item).
    let def = agregarGrupo(antes, "Grupo de prueba");
    def = editarGrupo(def, def.grupos[0].clave, { titulo: "Primer grupo editado" });
    def = guardarColumnaDef(def, null, { titulo: "Columna de prueba", tipo: "texto", rol: null, config: {}, nivel: "item", oculta: false });
    await editarPlantilla(plantillaId, { definicion: def });

    const p = (await listarPlantillas()).find((x) => x.id === plantillaId)!;
    expect(p.version).toBe(v0 + 1);
    expect(p.resumen.grupos).toBe(antes.grupos.length + 1);
    expect(p.columnas.some((c) => c.titulo === "Columna de prueba")).toBe(true);
    const { definicion: despues } = await leerDefinicionPlantilla(plantillaId);
    expect(despues.grupos[0].titulo).toBe("Primer grupo editado");
    expect(despues.grupos.at(-1)!.titulo).toBe("Grupo de prueba");
    expect(despues.elementos.length).toBe(antes.elementos.length); // los elementos se conservan

    // Lo inválido no se guarda y la plantilla queda como estaba.
    await expect(editarPlantilla(plantillaId, { definicion: { ...despues, grupos: [] } })).rejects.toThrow(/al menos un grupo/);
    const repetido = guardarColumnaDef(despues, null, { titulo: "Doble rol", tipo: "numero", rol: "costo", config: {}, nivel: "item", oculta: false });
    const conCosto = repetido.columnas.filter((c) => c.rol === "costo" && c.nivel === "item").length;
    if (conCosto > 1) await expect(editarPlantilla(plantillaId, { definicion: repetido })).rejects.toThrow(/rol/);
    await expect(editarPlantilla(plantillaId, { definicion: { ...despues, columnas: [...despues.columnas, { ...despues.columnas[0], clave: "rara", tipo: "no-existe" }] } }))
      .rejects.toThrow(/inválidos/);
    expect((await listarPlantillas()).find((x) => x.id === plantillaId)!.version).toBe(v0 + 1);

    // Un tablero nuevo nace con la estructura editada.
    if (nuevoId) await getSupabaseAdmin().from("tableros").delete().eq("id", nuevoId);
    nuevoId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba estructura editada", codigo: "TEST-E" }, admin);
    const nuevo = (await leerTablero(nuevoId, acceso))!;
    expect(nuevo.grupos.map((g) => g.titulo)).toEqual(despues.grupos.map((g) => g.titulo));
    expect(nuevo.columnas.some((c) => c.titulo === "Columna de prueba")).toBe(true);
  });
});
