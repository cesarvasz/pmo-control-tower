import { describe, expect, it } from "vitest";
import {
  correrMarcas, duracionLegible, extensionDeGrabacion, finalDeTranscripcion, formatoDeGrabacion, grabacionInterrumpida, MAX_PARTES,
  mimeParaGemini, nombreDeParte, tiempoCorrido, unirPartes, validarParte,
} from "./minutas-grabacion";

describe("minutas · grabación · formato", () => {
  it("prefiere Opus en WebM (Chrome/Android) y si no AAC en MP4 (iPhone)", () => {
    expect(formatoDeGrabacion((t) => ["audio/webm;codecs=opus", "audio/mp4"].includes(t))).toBe("audio/webm;codecs=opus");
    expect(formatoDeGrabacion((t) => t.startsWith("audio/mp4"))).toBe("audio/mp4;codecs=mp4a.40.2");
    expect(formatoDeGrabacion((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(formatoDeGrabacion(() => false)).toBeNull();
    // Un navegador que lanza al preguntar no rompe: se prueba el siguiente.
    expect(formatoDeGrabacion((t) => { if (t.includes("webm")) throw new Error("x"); return t === "audio/mp4"; })).toBe("audio/mp4");
  });

  it("de cada formato sale la extensión del archivo y el tipo para Gemini", () => {
    expect(extensionDeGrabacion("audio/webm;codecs=opus")).toBe("webm");
    expect(extensionDeGrabacion("audio/mp4;codecs=mp4a.40.2")).toBe("m4a");
    expect(extensionDeGrabacion("audio/x-m4a")).toBe("m4a");
    expect(extensionDeGrabacion("video/quicktime")).toBeNull();
    expect(mimeParaGemini("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(mimeParaGemini("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(mimeParaGemini("audio/ogg;codecs=opus")).toBe("audio/ogg");
    expect(nombreDeParte(3, "audio/webm;codecs=opus")).toBe("parte-03.webm");
    expect(nombreDeParte(12, "audio/mp4")).toBe("parte-12.m4a");
  });
});

describe("minutas · grabación · partes", () => {
  it("valida lo que manda el navegador", () => {
    expect(validarParte({ numero: 2, tipo: "audio/webm;codecs=opus", tamano: 3_000_000, inicioSeg: 600, duracionSeg: 600 }))
      .toEqual({ ok: true, parte: { numero: 2, tipo: "audio/webm;codecs=opus", tamano: 3_000_000, inicioSeg: 600, duracionSeg: 600 } });
    expect(validarParte({ numero: 0, tipo: "audio/webm", tamano: 10 })).toMatchObject({ ok: false });
    expect(validarParte({ numero: MAX_PARTES + 1, tipo: "audio/webm", tamano: 10 })).toMatchObject({ ok: false, error: expect.stringMatching(/máximo/) });
    expect(validarParte({ numero: 1, tipo: "video/quicktime", tamano: 10 })).toMatchObject({ ok: false, error: expect.stringMatching(/Formato/) });
    expect(validarParte({ numero: 1, tipo: "audio/webm", tamano: 0 })).toMatchObject({ ok: false, error: expect.stringMatching(/vacía/) });
    // Tiempos raros o que faltan: 0 (no impiden guardar la parte).
    expect(validarParte({ numero: 1, tipo: "audio/webm", tamano: 5, inicioSeg: -3, duracionSeg: "x" })).toMatchObject({ ok: true, parte: { inicioSeg: 0, duracionSeg: 0 } });
  });

  it("el reloj y la duración se escriben como se leen", () => {
    expect(tiempoCorrido(65)).toBe("01:05");
    expect(tiempoCorrido(3725)).toBe("1:02:05");
    expect(tiempoCorrido(-4)).toBe("00:00");
    expect(duracionLegible(20)).toBe("menos de 1 min");
    expect(duracionLegible(47 * 60)).toBe("47 min");
    expect(duracionLegible(65 * 60)).toBe("1 h 05 min");
  });

  it("corre la hora de cada parte desde el inicio de la grabación", () => {
    expect(correrMarcas("[00:05] Ana: Hola.\n[09:58] Luis: Listo.\nsigue sin marca", 600))
      .toBe("[10:05] Ana: Hola.\n[19:58] Luis: Listo.\nsigue sin marca");
    expect(correrMarcas("[1:00:10] Ana: Tarde.", 600)).toBe("[1:10:10] Ana: Tarde.");
    expect(correrMarcas("[55:00] Ana: Casi la hora.", 600)).toBe("[1:05:00] Ana: Casi la hora.");
    expect(correrMarcas("[00:05] igual", 0)).toBe("[00:05] igual");
  });

  it("une las partes en orden, sin las vacías", () => {
    const texto = unirPartes([
      { numero: 2, inicioSeg: 600, transcripcion: "[00:10] Luis: Segunda parte." },
      { numero: 1, inicioSeg: 0, transcripcion: "[00:00] Ana: Empezamos." },
      { numero: 3, inicioSeg: 1200, transcripcion: "   " },
    ]);
    expect(texto).toBe("[00:00] Ana: Empezamos.\n\n[10:10] Luis: Segunda parte.");
  });

  it("le pasa a la parte siguiente solo el final, desde el inicio de una línea", () => {
    expect(finalDeTranscripcion(null)).toBeNull();
    expect(finalDeTranscripcion("corta")).toBe("corta");
    const larga = Array.from({ length: 50 }, (_, i) => `[00:${String(i).padStart(2, "0")}] Ana: frase número ${i}`).join("\n");
    const final = finalDeTranscripcion(larga, 120)!;
    expect(final.length).toBeLessThanOrEqual(120);
    expect(final.startsWith("[00:")).toBe(true);
    expect(final.endsWith("frase número 49")).toBe(true);
  });

  it("una grabación sin partes nuevas en 15 minutos parece interrumpida", () => {
    const ahora = Date.parse("2026-12-28T16:00:00Z");
    expect(grabacionInterrumpida("2026-12-28T15:50:00Z", "2026-12-28T15:00:00Z", ahora)).toBe(false);
    expect(grabacionInterrumpida("2026-12-28T15:40:00Z", "2026-12-28T15:00:00Z", ahora)).toBe(true);
    // Sin ninguna parte: cuenta desde que se creó.
    expect(grabacionInterrumpida(null, "2026-12-28T15:50:00Z", ahora)).toBe(false);
    expect(grabacionInterrumpida(null, "2026-12-28T15:30:00Z", ahora)).toBe(true);
  });
});
