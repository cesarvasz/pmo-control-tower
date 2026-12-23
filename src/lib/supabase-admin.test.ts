import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// La cabecera de la petición entrante (lo que manda authedFetch). `fuera` = como en un script o el cron: headers() lanza.
const peticion = vi.hoisted(() => ({ origen: null as string | null, fuera: false }));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (peticion.fuera) throw new Error("`headers` was called outside a request scope");
    return new Headers(peticion.origen ? { "x-pmo-origen": peticion.origen } : {});
  },
}));

import { getSupabaseAdmin } from "./supabase-admin";

/** Las cabeceras con que salió cada petición a Supabase. */
const enviadas: { url: string; metodo: string; origen: string | null }[] = [];

describe("supabase-admin · la pestaña que pidió el cambio llega a la base (avisos en vivo)", () => {
  beforeAll(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto-de-prueba.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_prueba");
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      enviadas.push({ url, metodo: init?.method ?? "GET", origen: new Headers(init?.headers).get("x-pmo-origen") });
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }));
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    enviadas.length = 0;
    peticion.origen = null;
    peticion.fuera = false;
  });

  it("una escritura lleva x-pmo-origen de la petición", async () => {
    peticion.origen = "0f8fad5b-d9cb-469f-a165-70867728950e";
    await getSupabaseAdmin().from("on_hold").update({ motivo: "x" }).eq("id", "1");
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0]).toMatchObject({ metodo: "PATCH", origen: "0f8fad5b-d9cb-469f-a165-70867728950e" });
    expect(enviadas[0].url).toContain("/rest/v1/on_hold");
  });

  it("las funciones de la base (POST) también", async () => {
    peticion.origen = "pestana-123456";
    await getSupabaseAdmin().rpc("ninguna" as never);
    expect(enviadas[0]).toMatchObject({ metodo: "POST", origen: "pestana-123456" });
  });

  it("las lecturas no la llevan (no avisan nada)", async () => {
    peticion.origen = "pestana-123456";
    await getSupabaseAdmin().from("on_hold").select("*");
    expect(enviadas[0]).toMatchObject({ metodo: "GET", origen: null });
  });

  it("un origen con otro formato no pasa; fuera de una petición (scripts, cron) va sin origen", async () => {
    peticion.origen = "no vale; con espacios";
    await getSupabaseAdmin().from("on_hold").delete().eq("id", "1");
    peticion.fuera = true;
    await getSupabaseAdmin().from("on_hold").delete().eq("id", "2");
    expect(enviadas.map((e) => e.origen)).toEqual([null, null]);
  });
});
