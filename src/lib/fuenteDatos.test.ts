import { describe, expect, it, vi } from "vitest";
import { conLosDeLaApp, decidirFuente, HORAS_MAX_SIN_SINCRONIZAR, leerFuenteDatos } from "./fuenteDatos";

describe("FUENTE_DATOS", () => {
  it("sin definir o «monday» → Monday (como siempre)", () => {
    expect(leerFuenteDatos(undefined)).toBe("monday");
    expect(leerFuenteDatos("")).toBe("monday");
    expect(leerFuenteDatos("monday")).toBe("monday");
  });

  it("«tableros» (con mayúsculas o espacios) → los tableros de Supabase", () => {
    expect(leerFuenteDatos("tableros")).toBe("tableros");
    expect(leerFuenteDatos(" Tableros ")).toBe("tableros");
  });

  it("un valor que no se reconoce no cambia la fuente: Monday, con aviso", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(leerFuenteDatos("supabase")).toBe("monday");
    expect(aviso).toHaveBeenCalledOnce();
    aviso.mockRestore();
  });
});

describe("respaldo automático: tableros solo con la sincronización al día", () => {
  const ahora = new Date("2026-11-12T15:00:00Z");
  const haceH = (h: number) => new Date(ahora.getTime() - h * 3600_000).toISOString();

  it("con Monday configurado, Monday", () => {
    expect(decidirFuente("monday", haceH(0), ahora)).toMatchObject({ configurada: "monday", fuente: "monday" });
  });

  it("sincronización reciente (hasta ${HORAS_MAX_SIN_SINCRONIZAR} h) → tableros", () => {
    expect(decidirFuente("tableros", haceH(1), ahora)).toEqual({ configurada: "tableros", fuente: "tableros", actualizadoAl: haceH(1) });
    expect(decidirFuente("tableros", haceH(HORAS_MAX_SIN_SINCRONIZAR), ahora).fuente).toBe("tableros");
  });

  it("sincronización vieja → Monday, con el motivo", () => {
    const f = decidirFuente("tableros", haceH(3.5), ahora);
    expect(f).toMatchObject({ configurada: "tableros", fuente: "monday" });
    expect(f.motivo).toBe("La última sincronización correcta empezó hace 3 h (más de 2 h).");
    expect(decidirFuente("tableros", haceH(72), ahora).motivo).toContain("hace 3 días");
  });

  it("nunca se ha sincronizado → Monday", () => {
    expect(decidirFuente("tableros", null, ahora)).toMatchObject({ fuente: "monday", motivo: "Todavía no hay una sincronización correcta." });
  });
});

describe("proyectos de la app junto a los de Monday", () => {
  const m = (id: string) => ({ id, de: "monday" });
  const a = (id: string) => ({ id, de: "app" });

  it("un proyecto cortado reemplaza EN SU LUGAR la copia congelada de Monday", () => {
    expect(conLosDeLaApp([m("1"), m("2"), m("3")], [a("2")])).toEqual([m("1"), a("2"), m("3")]);
  });

  it("los que solo viven en la app van al final, sin duplicar", () => {
    expect(conLosDeLaApp([m("1")], [a("1"), a("x")])).toEqual([a("1"), a("x")]);
  });

  it("sin nada de la app → lo de Monday tal cual", () => {
    expect(conLosDeLaApp([m("1"), m("2")], [])).toEqual([m("1"), m("2")]);
  });
});
