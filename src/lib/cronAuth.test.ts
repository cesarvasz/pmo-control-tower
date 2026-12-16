import { afterEach, describe, it, expect, vi } from "vitest";
import { autorizarCron, rechazoDeCron } from "./cronAuth";

const SECRETO = "s3cr3to-de-prueba";
const BUENO = `Bearer ${SECRETO}`;

describe("autorizarCron", () => {
  describe("producción sin CRON_SECRET: rechaza todo", () => {
    it.each([undefined, "", "   "])("secreto %j → sin-configurar, con o sin header", (secreto) => {
      expect(autorizarCron({ secreto, authorization: null, produccion: true })).toBe("sin-configurar");
      expect(autorizarCron({ secreto, authorization: "Bearer lo-que-sea", produccion: true })).toBe("sin-configurar");
      expect(autorizarCron({ secreto, authorization: "Bearer ", produccion: true })).toBe("sin-configurar");
    });
  });

  describe("con CRON_SECRET: solo pasa el header exacto (en producción y en local)", () => {
    it.each([true, false])("produccion=%s: header correcto → ok", (produccion) => {
      expect(autorizarCron({ secreto: SECRETO, authorization: BUENO, produccion })).toBe("ok");
    });

    it.each([true, false])("produccion=%s: ausente, incorrecto o mal formado → no-autorizado", (produccion) => {
      const mal = [null, "", "Bearer", "Bearer ", `Bearer ${SECRETO}x`, `Bearer ${SECRETO.slice(1)}`, SECRETO, `bearer ${SECRETO}`, `Basic ${SECRETO}`];
      for (const authorization of mal) {
        expect(autorizarCron({ secreto: SECRETO, authorization, produccion })).toBe("no-autorizado");
      }
    });

    it("un secreto con espacios se compara tal cual (así lo manda Vercel)", () => {
      const secreto = "con espacio al final ";
      expect(autorizarCron({ secreto, authorization: `Bearer ${secreto}`, produccion: true })).toBe("ok");
      expect(autorizarCron({ secreto, authorization: `Bearer ${secreto.trim()}`, produccion: true })).toBe("no-autorizado");
    });
  });

  describe("rechazoDeCron (lo que llama cada ruta de /api/cron al empezar)", () => {
    afterEach(() => vi.unstubAllEnvs());
    const llamada = (authorization?: string) =>
      new Request("https://pmo.example/api/cron/x", { headers: authorization ? { authorization } : {} });

    it("con el header de Vercel: deja correr", () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("CRON_SECRET", SECRETO);
      expect(rechazoDeCron(llamada(BUENO), "x")).toBeNull();
    });

    it("header malo: 401 sin avisar en los logs (mal llamado no es mala configuración)", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("CRON_SECRET", SECRETO);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const r = rechazoDeCron(llamada("Bearer otro"), "x");
      expect(r?.status).toBe(401);
      expect(await r?.json()).toEqual({ error: "No autenticado" });
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    });

    it("producción sin CRON_SECRET: 401 igual que un header malo, y lo avisa en los logs", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("CRON_SECRET", "");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const r = rechazoDeCron(llamada(), "weekly-snapshot");
      expect(r?.status).toBe(401);
      expect(await r?.json()).toEqual({ error: "No autenticado" });
      expect(String(log.mock.calls[0]?.[0])).toMatch(/weekly-snapshot.*CRON_SECRET/);
      log.mockRestore();
    });

    it("en local sin CRON_SECRET: deja correr", () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("CRON_SECRET", "");
      expect(rechazoDeCron(llamada(), "x")).toBeNull();
    });
  });

  describe("local sin CRON_SECRET: se puede probar sin secretos", () => {
    it.each([undefined, "", "   "])("secreto %j → ok", (secreto) => {
      expect(autorizarCron({ secreto, authorization: null, produccion: false })).toBe("ok");
    });
  });
});
