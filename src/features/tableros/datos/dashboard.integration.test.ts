// El dashboard leído de los tableros, CONTRA LA BASE REAL (lee .env.local). Solo lee.
//   TABLEROS_IT=1 npx vitest run src/features/tableros/datos/dashboard.integration.test.ts

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ACTIVO = process.env.TABLEROS_IT === "1";
if (ACTIVO && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!ACTIVO)("Tableros · el dashboard completo leído de Supabase (integración)", { timeout: 180_000 }, async () => {
  it("el refresh de un board da el mismo proyecto que la lectura completa", async () => {
    const { fuenteMondayDesdeTableros, proyectoDesdeTableros } = await import("./fuente-dashboard");
    const { buildIniLookup, projEnrichBoards, projProcess } = await import("@/lib/proj");
    const fuente = await fuenteMondayDesdeTableros();
    const raw = fuente.projRaw[0];
    const uno = await proyectoDesdeTableros(raw.id);
    expect(uno.projRaw).toEqual(raw);
    expect(uno.allBoardsMeta).toEqual(fuente.projBoards);
    const enriquecer = (ini: typeof fuente.iniItems, hr: typeof fuente.hrItems) =>
      projEnrichBoards(uno.allBoardsMeta, projProcess(raw.name, raw.id, raw.items_page.items), buildIniLookup(ini, hr)).find((b) => b.id === raw.id);
    expect(enriquecer(uno.iniItems, uno.hrItems)).toEqual(enriquecer(fuente.iniItems, fuente.hrItems));
    expect((await proyectoDesdeTableros("no-existe")).projRaw).toBeNull();
  });
});
