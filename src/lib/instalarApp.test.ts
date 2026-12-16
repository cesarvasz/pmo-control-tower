import { describe, expect, it } from "vitest";
import { comoInstalar, esIos, esReferrerDelApk, navegadorParaInstalar, OCULTO_POR_MS, sigueOculto } from "./instalarApp";

const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const CHROME_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1";
const VISTA_EN_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IPAD_COMO_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

describe("aviso para instalar la app", () => {
  it("reconoce iPhone y el iPad que se presenta como Mac; no una Mac de verdad ni Android", () => {
    expect(esIos({ userAgent: SAFARI_IPHONE, toques: 5 })).toBe(true);
    expect(esIos({ userAgent: IPAD_COMO_MAC, toques: 5 })).toBe(true);
    expect(esIos({ userAgent: IPAD_COMO_MAC, toques: 0 })).toBe(false);
    expect(esIos({ userAgent: ANDROID, toques: 5 })).toBe(false);
  });

  it("en Safari da los pasos de Safari; en otro navegador o dentro de otra app pide abrir Safari", () => {
    expect(navegadorParaInstalar({ userAgent: SAFARI_IPHONE, toques: 5, instalada: false })).toBe("safari");
    expect(navegadorParaInstalar({ userAgent: IPAD_COMO_MAC, toques: 5, instalada: false })).toBe("safari");
    expect(navegadorParaInstalar({ userAgent: CHROME_IPHONE, toques: 5, instalada: false })).toBe("otro");
    expect(navegadorParaInstalar({ userAgent: VISTA_EN_APP, toques: 5, instalada: false })).toBe("otro");
  });

  it("no sale si ya se abrió desde el ícono, ni fuera de iOS", () => {
    expect(navegadorParaInstalar({ userAgent: SAFARI_IPHONE, toques: 5, instalada: true })).toBeNull();
    expect(navegadorParaInstalar({ userAgent: ANDROID, toques: 5, instalada: false })).toBeNull();
  });

  it("Android en el navegador: descargar el APK; dentro del APK o en computadora: nada", () => {
    expect(comoInstalar({ userAgent: ANDROID, toques: 5, instalada: false })).toBe("android");
    expect(comoInstalar({ userAgent: ANDROID, toques: 5, instalada: true })).toBeNull();
    expect(comoInstalar({ userAgent: IPAD_COMO_MAC, toques: 0, instalada: false })).toBeNull(); // Mac de verdad
    expect(comoInstalar({ userAgent: SAFARI_IPHONE, toques: 5, instalada: false })).toBe("iphone-safari");
    expect(comoInstalar({ userAgent: CHROME_IPHONE, toques: 5, instalada: false })).toBe("iphone-otro");
  });

  it("reconoce que la abrió el APK por su referrer", () => {
    expect(esReferrerDelApk("android-app://com.c807.pmo/")).toBe(true);
    expect(esReferrerDelApk("https://www.google.com/")).toBe(false);
    expect(esReferrerDelApk("")).toBe(false);
  });

  it("al cerrarlo se oculta 30 días", () => {
    const ahora = 1_800_000_000_000;
    expect(sigueOculto(null, ahora)).toBe(false);
    expect(sigueOculto("basura", ahora)).toBe(false);
    expect(sigueOculto(String(ahora - 1000), ahora)).toBe(true);
    expect(sigueOculto(String(ahora - OCULTO_POR_MS - 1), ahora)).toBe(false);
  });
});
