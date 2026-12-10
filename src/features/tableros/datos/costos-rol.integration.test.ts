// Costo por hora por rol CONTRA LA BASE REAL (lee .env.local). Se limpia solo.
// Solo con  TABLEROS_IT=1 npx vitest run src/features/tableros/datos/costos-rol.integration.test.ts
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Directorio · costo por hora por rol (integración)", { timeout: 60_000 }, async () => {
  const { guardarCostoRol, listarCostosRol } = await import("./personas");
  const ROL = "ROL DE PRUEBA IT";

  it("guarda, cambia y quita el costo de un rol", async () => {
    try {
      expect(await guardarCostoRol(`  ${ROL} `, "12,5", "it@test")).toBe(12.5);
      expect((await listarCostosRol()).find((c) => c.rol === ROL)).toEqual({ rol: ROL, costoHora: 12.5 });
      expect(await guardarCostoRol(ROL, 30, "it@test")).toBe(30);
      expect((await listarCostosRol()).filter((c) => c.rol === ROL)).toEqual([{ rol: ROL, costoHora: 30 }]);
      await expect(guardarCostoRol(ROL, "abc", "it@test")).rejects.toThrow();
      await expect(guardarCostoRol("", 5, "it@test")).rejects.toThrow();
      expect(await guardarCostoRol(ROL, "", "it@test")).toBeNull();
      expect((await listarCostosRol()).some((c) => c.rol === ROL)).toBe(false);
    } finally {
      await guardarCostoRol(ROL, null, "it@test");
    }
  });
});
