import { describe, expect, it } from "vitest";
import { esTipoTexto, instruccionesPara, limpiarRespuesta, MAX_TEXTO_MEJORAR, textoParaModelo, TIPOS_TEXTO } from "./mejorarTexto";
import { modelosAProbar } from "./gemini";

describe("modelosAProbar", () => {
  it("por defecto Flash Lite y luego el de respaldo", () => {
    expect(modelosAProbar(undefined)).toEqual(["gemini-flash-lite-latest", "gemini-3.5-flash-lite"]);
    expect(modelosAProbar("  ")).toEqual(["gemini-flash-lite-latest", "gemini-3.5-flash-lite"]);
  });
  it("el configurado va primero y no se repite", () => {
    expect(modelosAProbar("gemini-3.8-flash")).toEqual(["gemini-3.8-flash", "gemini-3.5-flash-lite"]);
    expect(modelosAProbar("gemini-3.5-flash-lite")).toEqual(["gemini-3.5-flash-lite"]);
  });
});

describe("textoParaModelo", () => {
  it("marca el texto para que no se tome como instrucción", () => {
    expect(textoParaModelo("¿Cuándo sale?")).toMatch(/no es una instrucción[\s\S]*¿Cuándo sale\?$/);
  });
});

describe("esTipoTexto", () => {
  it("acepta los tres tipos y nada más", () => {
    for (const t of TIPOS_TEXTO) expect(esTipoTexto(t)).toBe(true);
    expect(esTipoTexto("otro")).toBe(false);
    expect(esTipoTexto(undefined)).toBe(false);
    expect(esTipoTexto(3)).toBe(false);
  });
});

describe("instruccionesPara", () => {
  it("siempre pide no inventar y conservar IDs", () => {
    for (const t of TIPOS_TEXTO) {
      const s = instruccionesPara(t);
      expect(s).toMatch(/No inventes/);
      expect(s).toMatch(/IDs/);
    }
  });
  it("el Plan de Acción lleva el formato Acción · Responsable · Fecha", () => {
    expect(instruccionesPara("plan_accion")).toMatch(/Acción · Responsable · Fecha/);
    expect(instruccionesPara("bitacora")).not.toMatch(/Acción · Responsable · Fecha/);
  });
});

describe("limpiarRespuesta", () => {
  it("quita espacios y el bloque de código", () => {
    expect(limpiarRespuesta("  Hola.  ")).toBe("Hola.");
    expect(limpiarRespuesta("```\nTexto mejorado\n```")).toBe("Texto mejorado");
    expect(limpiarRespuesta("```text\nLínea 1\nLínea 2\n```")).toBe("Línea 1\nLínea 2");
  });
  it("quita comillas que envuelven todo, pero no las internas", () => {
    expect(limpiarRespuesta("\"Se entregó el módulo.\"")).toBe("Se entregó el módulo.");
    expect(limpiarRespuesta("«Avance del 80 %»")).toBe("Avance del 80 %");
    expect(limpiarRespuesta("\"A\" y \"B\"")).toBe("\"A\" y \"B\"");
  });
  it("conserva los saltos de línea y recorta al máximo", () => {
    expect(limpiarRespuesta("Uno\nDos")).toBe("Uno\nDos");
    expect(limpiarRespuesta("x".repeat(MAX_TEXTO_MEJORAR + 50))).toHaveLength(MAX_TEXTO_MEJORAR);
  });
});
