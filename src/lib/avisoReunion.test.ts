import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => { throw new Error("sin base en las pruebas"); }, leerFilas: vi.fn() }));
vi.mock("@/lib/store", () => ({ getBuenasNoticiasSuplentes: vi.fn(), getReunionBackups: vi.fn() }));
vi.mock("@/lib/push", () => ({ avisarA: vi.fn() }));

import { hoyEnGuatemala } from "./avisoReunion";

describe("avisoReunion · hoyEnGuatemala", () => {
  it("el cron de las 9:00 (15:00 UTC) cae el mismo día", () => {
    const d = hoyEnGuatemala(new Date("2026-12-16T15:00:00Z"));
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 16]);
  });

  it("de noche en UTC todavía es el día anterior en Guatemala (UTC-6)", () => {
    const d = hoyEnGuatemala(new Date("2026-12-17T03:00:00Z"));
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 16]);
    expect([d.getHours(), d.getMinutes()]).toEqual([0, 0]);
  });
});
