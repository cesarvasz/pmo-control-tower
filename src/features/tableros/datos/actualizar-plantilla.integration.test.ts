// «Actualizar a la plantilla» DE PUNTA A PUNTA contra la base real (lee .env.local): una plantilla chica propia, un tablero creado desde ella,
// la plantilla crece, y el tablero la alcanza SIN perder lo que tenía ni resucitar lo que se archivó. Borra lo que crea (también si falla).
// No corre en `npm test` ni en CI:
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/actualizar-plantilla.integration.test.ts

import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/permissions";
import type { Acceso } from "./tableros";
import type { DefinicionTablero } from "../dominio/definicion";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · actualizar a la plantilla (integración)", { timeout: 120_000 }, async () => {
  const { leerTablero } = await import("./tableros");
  const { crearDesdePlantilla, editarPlantilla } = await import("./plantillas");
  const { revisarActualizacion, aplicarActualizacion } = await import("./actualizar-plantilla");
  const { getSupabaseAdmin } = await import("@/lib/supabase-admin");

  const admin: AppUser = {
    uid: "00000000-0000-4000-8000-00000000a001", email: "prueba-tableros@local", displayName: "Prueba", roleId: "admin", roleName: "Admin",
    permissions: { pages: {}, actions: { manage_roles: true }, groups: {} }, defaultPage: null,
  };
  const acceso: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
  const col = (clave: string, titulo: string, tipo: string, rol: string | null = null, config: unknown = {}) =>
    ({ clave, nivel: "item" as const, titulo, tipo, rol, config, oculta: false, ancho: null });
  const enCurso = { id: "1", texto: "En curso", color: "#fdab3d", categoria: "en_curso" };
  const hecho = { id: "2", texto: "Hecho", color: "#00c875", categoria: "hecho" };
  const inicial: DefinicionTablero = {
    version: 1,
    grupos: [{ clave: "g1", titulo: "Launch", color: null, fase: "L" }],
    columnas: [col("c1", "Notas", "texto"), col("c3", "Estado", "status", null, { etiquetas: [enCurso] })],
    elementos: [{ clave: "e1", grupo: "g1", padre: null, nombre: "Entregable A", valores: {} }],
  };
  let plantillaId = "";
  let tableroId = "";

  afterAll(async () => {
    const db = getSupabaseAdmin();
    if (tableroId) await db.from("tableros").delete().eq("id", tableroId);
    if (plantillaId) await db.from("plantillas").delete().eq("id", plantillaId);
  });

  it("el tablero alcanza a la plantilla: agrega lo nuevo, respeta lo archivado y se queda al día", async () => {
    const db = getSupabaseAdmin();
    const p = await db.from("plantillas").insert({ nombre: "Prueba automática · actualizar tablero", categoria: "libre", definicion: inicial as never, creado_por: admin.uid }).select("id").single();
    expect(p.error).toBeNull();
    plantillaId = p.data!.id;
    tableroId = await crearDesdePlantilla(plantillaId, { nombre: "Prueba actualizar desde plantilla", codigo: "TEST-U" }, admin);
    const recien = (await leerTablero(tableroId, acceso))!;

    // Recién creado, ya está al día, y sus subelementos llevan las columnas del item padre.
    expect((await revisarActualizacion(recien.tablero)).resumen.vacio).toBe(true);
    expect(recien.columnas.filter((c) => c.nivel === "sub").map((c) => c.titulo)).toEqual(["Notas", "Estado", "Alertas"]); // y «Alertas», que lleva todo tablero

    // El equipo archivó «Entregable A»: aunque la plantilla lo siga teniendo, no vuelve.
    const entregableA = recien.elementos.find((e) => e.nombre === "Entregable A")!;
    await db.from("elementos").update({ archivado_at: new Date().toISOString() }).eq("id", entregableA.id);
    // …y escribió algo en la columna que ya existía: no se pierde.
    const notas = recien.columnas.find((c) => c.titulo === "Notas")!;

    // La plantilla crece: grupo, columna con rol, un entregable con su actividad, y un hito en el grupo nuevo.
    await editarPlantilla(plantillaId, {
      definicion: {
        ...inicial,
        grupos: [...inicial.grupos, { clave: "g2", titulo: "Operación", color: null, fase: "O" }],
        // «Estado» gana una etiqueta y pasa al principio; «Costo» es nueva.
        columnas: [col("c3", "Estado", "status", null, { etiquetas: [enCurso, hecho] }), col("c1", "Notas", "texto"), col("c2", "Costo", "numero", "costo")],
        elementos: [
          ...inicial.elementos,
          { clave: "e2", grupo: "g1", padre: null, nombre: "Entregable B", valores: {} },
          { clave: "s1", grupo: null, padre: "e2", nombre: "Actividad B1", valores: {} },
          { clave: "e3", grupo: "g2", padre: null, nombre: "Hito de operación", valores: {} },
        ],
      },
    });

    const revision = await revisarActualizacion(recien.tablero);
    expect(revision.resumen).toMatchObject({ grupos: ["Operación"], items: 2, subelementos: 1, vacio: false });
    expect(revision.resumen.columnas.map((c) => `${c.nivel}:${c.titulo}`).sort()).toEqual(["item:Costo", "sub:Costo"]); // y su copia en subelementos
    expect(revision.plantilla.version).toBe(2);

    expect(revision.resumen.etiquetas.map((x) => `${x.nivel}:${x.titulo}:${x.agregadas.join()}`).sort()).toEqual(["item:Estado:Hecho", "sub:Estado:Hecho"]);
    expect(revision.resumen.reordenadas).toEqual({ item: 2, sub: 2 });

    await aplicarActualizacion(recien.tablero, admin);
    const ahora = (await leerTablero(tableroId, acceso))!;
    expect(ahora.grupos.map((g) => g.titulo)).toEqual(["Launch", "Operación"]);
    expect(ahora.grupos[1].fase).toBe("O");
    // Las etiquetas nuevas entran (con las de siempre) y las columnas quedan en el orden de la plantilla, en los dos niveles.
    for (const nivel of ["item", "sub"] as const) {
      const delNivel = ahora.columnas.filter((c) => c.nivel === nivel).sort((a, b) => a.orden - b.orden);
      expect(delNivel.map((c) => c.titulo)).toEqual(["Estado", "Notas", "Costo", "Alertas"]); // «Alertas» sigue al final
      expect((delNivel[0].config as { etiquetas: { texto: string }[] }).etiquetas.map((e) => e.texto)).toEqual(["En curso", "Hecho"]);
    }
    const costo = ahora.columnas.find((c) => c.titulo === "Costo" && c.nivel === "item")!;
    expect(costo).toMatchObject({ tipo: "numero", rol: "costo" });
    expect(ahora.columnas.find((c) => c.titulo === "Costo" && c.nivel === "sub")).toMatchObject({ tipo: "numero", rol: "costo" });
    expect(ahora.columnas.find((c) => c.id === notas.id)).toBeDefined();
    const nombres = ahora.elementos.map((e) => e.nombre).sort();
    expect(nombres).toEqual(["Actividad B1", "Entregable B", "Hito de operación"]); // «Entregable A» sigue archivado
    const b = ahora.elementos.find((e) => e.nombre === "Entregable B")!;
    expect(ahora.elementos.find((e) => e.nombre === "Actividad B1")!.parentId).toBe(b.id);
    expect(b.grupoId).toBe(ahora.grupos[0].id);
    expect(ahora.elementos.find((e) => e.nombre === "Hito de operación")!.grupoId).toBe(ahora.grupos[1].id);

    // Ya está al día; volver a aplicar no duplica nada.
    expect((await revisarActualizacion(ahora.tablero)).resumen.vacio).toBe(true);
    await aplicarActualizacion(ahora.tablero, admin);
    expect((await leerTablero(tableroId, acceso))!.elementos).toHaveLength(3);

    // Una columna que el equipo ya tenía (mismo título) pero sin el rol: lo recibe si está libre.
    await db.from("tablero_columnas").update({ rol: null }).eq("id", costo.id);
    const sinRol = await revisarActualizacion((await leerTablero(tableroId, acceso))!.tablero);
    expect(sinRol.resumen.roles).toEqual([{ titulo: "Costo", rol: "costo" }]);
    await aplicarActualizacion(ahora.tablero, admin);
    expect((await leerTablero(tableroId, acceso))!.columnas.find((c) => c.id === costo.id)!.rol).toBe("costo");
  });

  it("las etiquetas del tablero quedan como las de la plantilla: renombradas, fusionadas con su repetida (sus elementos se pasan) y sin las que sobran", async () => {
    const db = getSupabaseAdmin();
    const { leerDefinicionPlantilla } = await import("./plantillas");
    const antes = (await leerTablero(tableroId, acceso))!;
    const estado = antes.columnas.find((c) => c.titulo === "Estado" && c.nivel === "item")!;
    const elemento = antes.elementos.find((e) => !e.parentId)!;
    // El tablero tiene una repetida de «Hecho» (id 7) que un elemento ya usa, y una etiqueta propia sin uso (id 8).
    const etiquetas = (estado.config as { etiquetas: unknown[] }).etiquetas;
    await db.from("tablero_columnas").update({ config: { etiquetas: [...etiquetas, { id: "7", texto: "Hecho", color: "#00c875", categoria: "hecho" }, { id: "8", texto: "Mía sin uso", color: "#111111", categoria: "hecho" }] } as never }).eq("id", estado.id);
    await db.from("elementos").update({ valores: { ...elemento.valores, [estado.id]: "7" } as never }).eq("id", elemento.id);
    // La plantilla renombra «En curso» a «En marcha».
    const { definicion } = await leerDefinicionPlantilla(plantillaId);
    await editarPlantilla(plantillaId, { definicion: { ...definicion, columnas: definicion.columnas.map((c) => (c.titulo === "Estado" ? { ...c, config: { etiquetas: [{ ...enCurso, texto: "En marcha" }, hecho] } } : c)) } });

    const revision = await revisarActualizacion((await leerTablero(tableroId, acceso))!.tablero);
    const item = revision.resumen.etiquetas.find((x) => x.nivel === "item")!;
    expect(item.renombradas).toEqual([{ de: "En curso", a: "En marcha" }]);
    expect(item.fusionadas).toEqual([{ de: "Hecho", a: "Hecho" }]);
    expect(item.quitadas).toEqual(["Mía sin uso"]);

    await aplicarActualizacion((await leerTablero(tableroId, acceso))!.tablero, admin);
    const ahora = (await leerTablero(tableroId, acceso))!;
    for (const nivel of ["item", "sub"] as const) {
      const col = ahora.columnas.find((c) => c.titulo === "Estado" && c.nivel === nivel)!;
      expect((col.config as { etiquetas: { id: string; texto: string }[] }).etiquetas.map((e) => `${e.id}:${e.texto}`)).toEqual(["1:En marcha", "2:Hecho"]);
    }
    expect(ahora.elementos.find((e) => e.id === elemento.id)!.valores[estado.id]).toBe("2"); // pasó de la repetida «7» a «2»
    expect((await revisarActualizacion(ahora.tablero)).resumen.vacio).toBe(true); // ya está al día
  });

  it("no aplica a un tablero que no nació de una plantilla ni a una cuenta sin usuario", async () => {
    const t = (await leerTablero(tableroId, acceso))!.tablero;
    await expect(revisarActualizacion({ ...t, plantillaId: null })).rejects.toThrow(/no se creó desde una plantilla/);
    await expect(revisarActualizacion({ ...t, sincronizaMonday: true })).rejects.toThrow(/Monday/);
    await expect(aplicarActualizacion(t, { uid: null })).rejects.toThrow(/cuenta de la app/);
  });
});
