import { describe, expect, it } from "vitest";
import { COPIA_VIEJA_MS, copiaVieja } from "./roiCopia";

describe("roiCopia · cuándo /roi se actualiza sola", () => {
  const ahora = Date.parse("2026-12-17T14:00:00Z");
  const hace = (ms: number) => new Date(ahora - ms).toISOString();

  it("una copia de hasta 45 min se queda; más vieja se actualiza", () => {
    expect(copiaVieja(hace(30 * 60_000), ahora)).toBe(false);
    expect(copiaVieja(hace(COPIA_VIEJA_MS), ahora)).toBe(false);
    expect(copiaVieja(hace(COPIA_VIEJA_MS + 1000), ahora)).toBe(true);
    expect(copiaVieja(hace(14 * 60 * 60_000), ahora)).toBe(true);
  });

  it("sin fecha (o fecha inválida) no se actualiza sola", () => {
    expect(copiaVieja(undefined, ahora)).toBe(false);
    expect(copiaVieja("no es fecha", ahora)).toBe(false);
  });
});
