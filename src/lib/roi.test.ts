import { gzipSync } from "node:zlib";
import { describe, it, expect, vi, afterEach } from "vitest";
import { decodificar, fechaDesdeSegundos, fetchRoiRows } from "./roi";
import type { RoiPayload } from "@/types";

const EPOCA = Date.UTC(2024, 0, 1);

/** Empaqueta como lo hace el Apps Script: componentes locales dentro de un UTC. */
const seg = (y: number, m: number, d: number, h = 0, mi = 0, s = 0) =>
  Math.round((Date.UTC(y, m - 1, d, h, mi, s) - EPOCA) / 1000);

const payload = (o: Partial<RoiPayload> = {}): RoiPayload => ({
  epoca: EPOCA,
  libres: ["c807_file"],
  textos: ["Cliente", "Mesa"],
  fechas: ["Creado", "DPR"],
  dicc: { Cliente: ["CLIENTE A", "CLIENTE B"], Mesa: ["Mesa 1", ""] },
  filas: [["GT-2025-1", 0, 0, seg(2026, 1, 5, 8), seg(2026, 1, 5, 9)]],
  ...o,
});

describe("fechaDesdeSegundos", () => {
  it("recupera la hora de pared exacta", () => {
    expect(fechaDesdeSegundos(EPOCA, seg(2026, 1, 5, 14, 30, 45))).toBe("2026-01-05T14:30:45");
  });

  it("no pierde los extremos del día ni el cambio de año", () => {
    expect(fechaDesdeSegundos(EPOCA, seg(2024, 12, 31, 23, 59, 59))).toBe("2024-12-31T23:59:59");
    expect(fechaDesdeSegundos(EPOCA, seg(2025, 7, 1, 0, 0, 0))).toBe("2025-07-01T00:00:00");
  });

  it("un hito que no ocurrió queda vacío, no en la época", () => {
    // Devolver "2024-01-01T00:00:00" haría creer que el hito sí pasó.
    expect(fechaDesdeSegundos(EPOCA, null)).toBe("");
  });
});

describe("payload comprimido", () => {
  const original = global.fetch;
  afterEach(() => { global.fetch = original; vi.restoreAllMocks(); });

  it("descomprime el sobre {gz} que manda el Apps Script", async () => {
    const plano = JSON.stringify({ ...payload(), generado: "2026-08-06T14:38:18.469Z" });
    const sobre = JSON.stringify({
      gz: gzipSync(Buffer.from(plano, "utf8")).toString("base64"),
      generado: "2026-08-06T14:38:18.469Z",
    });
    process.env.ROI_WEBAPP_URL = "https://ejemplo/exec";
    global.fetch = vi.fn().mockResolvedValue(
      { ok: true, status: 200, text: async () => sobre } as Response) as unknown as typeof fetch;

    const r = await fetchRoiRows();
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].Cliente).toBe("CLIENTE A");
    expect(r.generado).toBe("2026-08-06T14:38:18.469Z");
  });

  it("sigue aceptando el payload sin comprimir", async () => {
    process.env.ROI_WEBAPP_URL = "https://ejemplo/exec";
    global.fetch = vi.fn().mockResolvedValue(
      { ok: true, status: 200, text: async () => JSON.stringify(payload()) } as Response) as unknown as typeof fetch;
    expect((await fetchRoiRows()).rows).toHaveLength(1);
  });

  it("un gz corrupto avisa qué hacer, no revienta con un error críptico", async () => {
    process.env.ROI_WEBAPP_URL = "https://ejemplo/exec";
    global.fetch = vi.fn().mockResolvedValue(
      { ok: true, status: 200, text: async () => JSON.stringify({ gz: "no-es-gzip" }) } as Response) as unknown as typeof fetch;
    await expect(fetchRoiRows()).rejects.toThrow(/descomprimir/);
  });
});

describe("fetchRoiRows — reintentos", () => {
  const original = global.fetch;
  afterEach(() => { global.fetch = original; vi.restoreAllMocks(); });

  const respuesta = (body: unknown, status = 200) =>
    ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }) as Response;
  const html404 = () =>
    ({ ok: false, status: 404, text: async () => "<!DOCTYPE html>" }) as Response;

  it("supera un 404 transitorio y devuelve los datos del siguiente intento", async () => {
    process.env.ROI_WEBAPP_URL = "https://ejemplo/exec";
    const spy = vi.fn()
      .mockResolvedValueOnce(html404())
      .mockResolvedValueOnce(respuesta({ ...payload(), generado: "2026-08-06T09:00:00.000Z" }));
    global.fetch = spy as unknown as typeof fetch;

    const r = await fetchRoiRows();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(r.rows).toHaveLength(1);
    expect(r.generado).toBe("2026-08-06T09:00:00.000Z");
  });

  it("se rinde tras agotar los intentos y explica qué revisar", async () => {
    process.env.ROI_WEBAPP_URL = "https://ejemplo/exec";
    global.fetch = vi.fn().mockResolvedValue(html404()) as unknown as typeof fetch;
    await expect(fetchRoiRows()).rejects.toThrow(/varios intentos/);
  });

  it("un error definitivo no se reintenta", async () => {
    process.env.ROI_WEBAPP_URL = "https://ejemplo/exec";
    const spy = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => "" } as Response);
    global.fetch = spy as unknown as typeof fetch;
    await expect(fetchRoiRows()).rejects.toThrow(/403/);
    expect(spy).toHaveBeenCalledTimes(1); // 403 es permisos, insistir no ayuda
  });

  it("sin la variable de entorno avisa antes de intentar nada", async () => {
    delete process.env.ROI_WEBAPP_URL;
    await expect(fetchRoiRows()).rejects.toThrow(/ROI_WEBAPP_URL/);
  });
});

describe("decodificar", () => {
  it("reconstruye la fila con todas sus columnas", () => {
    const [r] = decodificar(payload());
    expect(r).toEqual({
      c807_file: "GT-2025-1",
      Cliente: "CLIENTE A",
      Mesa: "Mesa 1",
      Creado: "2026-01-05T08:00:00",
      DPR: "2026-01-05T09:00:00",
    });
  });

  it("resuelve cada índice contra el diccionario de SU columna", () => {
    // Mismo índice 1 en dos columnas distintas: no deben cruzarse.
    const [r] = decodificar(payload({ filas: [["F", 1, 1, null, null]] }));
    expect(r.Cliente).toBe("CLIENTE B");
    expect(r.Mesa).toBe("");
  });

  it("una fecha nula deja la columna vacía", () => {
    const [r] = decodificar(payload({ filas: [["F", 0, 0, seg(2026, 1, 5, 8), null]] }));
    expect(r.Creado).toBe("2026-01-05T08:00:00");
    expect(r.DPR).toBe("");
  });

  it("un índice fuera del diccionario da vacío, no undefined", () => {
    const [r] = decodificar(payload({ filas: [["F", 99, 0, null, null]] }));
    expect(r.Cliente).toBe("");
  });

  it("una columna nueva de la hoja llega como texto libre", () => {
    // El script manda en `libres` lo que no reconoce, para que fluya sola.
    const [r] = decodificar(payload({
      libres: ["c807_file", "ColumnaNueva"],
      filas: [["F", "valor nuevo", 0, 0, null, null]],
    }));
    expect((r as unknown as Record<string, string>).ColumnaNueva).toBe("valor nuevo");
    expect(r.Cliente).toBe("CLIENTE A");
  });

  it("Solicitud llega como columna libre en segundos (Date en la hoja) y se decodifica como fecha", () => {
    // Así la manda hoy el Apps Script: no está en su COLS_FECHA, y aSegundos convierte el Date.
    const [r] = decodificar(payload({
      libres: ["c807_file", "Solicitud"],
      filas: [["F", seg(2025, 8, 27, 10, 39, 6), 0, 0, null, null]],
    }));
    expect(r.Solicitud).toBe("2025-08-27T10:39:06");
  });

  it("Solicitud como texto o vacía pasa tal cual; otras libres numéricas no se tocan", () => {
    const [a, b] = decodificar(payload({
      libres: ["c807_file", "Solicitud", "Impexp"],
      filas: [["F", "2025-08-27 10:39:06", 3, 0, 0, null, null], ["G", null, 2, 0, 0, null, null]],
    }));
    expect(a.Solicitud).toBe("2025-08-27 10:39:06");
    expect(a.Impexp).toBe("3");
    expect(b.Solicitud).toBe("");
  });

  it("una hoja vacía devuelve lista vacía", () => {
    expect(decodificar(payload({ filas: [] }))).toEqual([]);
  });

  it("conserva la marca de cuándo se generó el caché", () => {
    const p = { ...payload(), generado: "2026-08-06T09:00:00.000Z" };
    expect(decodificar(p)).toHaveLength(1); // el campo extra no estorba
  });

  it("es indiferente a la zona horaria de quien decodifica", () => {
    // El número codifica hora de pared, no un instante: el resultado no puede
    // depender del offset del servidor (Vercel corre en UTC, la PC no).
    const tz = process.env.TZ;
    try {
      process.env.TZ = "Pacific/Kiritimati"; // UTC+14
      const a = decodificar(payload())[0].Creado;
      process.env.TZ = "Pacific/Midway"; // UTC-11
      const b = decodificar(payload())[0].Creado;
      expect(a).toBe("2026-01-05T08:00:00");
      expect(b).toBe(a);
    } finally {
      process.env.TZ = tz;
    }
  });
});
