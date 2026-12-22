import { describe, expect, it } from "vitest";
import { esDatoDeMonday } from "./tablero";
import { armarHilos, assetsDelHtml, tamanoLegible } from "./bitacora";

describe("datos de Monday", () => {
  it("esDatoDeMonday: solo mientras el tablero se sincroniza, y solo lo que viene de Monday", () => {
    const sync = { sincronizaMonday: true };
    expect(esDatoDeMonday(sync, { mondayItemId: "1" })).toBe(true);
    expect(esDatoDeMonday(sync, { mondayItemId: "1" }, { mondayColumnId: "status" })).toBe(true);
    expect(esDatoDeMonday(sync, { mondayItemId: "1" }, { mondayColumnId: null })).toBe(false); // columna propia
    expect(esDatoDeMonday(sync, { mondayItemId: null })).toBe(false); // elemento creado aquí
    expect(esDatoDeMonday({ sincronizaMonday: false }, { mondayItemId: "1" })).toBe(false); // después del corte
  });
});

describe("bitácora · respuestas y adjuntos", () => {
  const com = (id: string, creadoAt: string, respuestaA: string | null = null) => ({
    id, autorId: null, autorNombre: "A", autorEmail: null, texto: id, creadoAt, editadoAt: null, deMonday: true, respuestaA, archivos: [],
  });

  it("armarHilos: actualizaciones nuevas primero y sus respuestas debajo, de la más antigua a la más nueva", () => {
    const hilos = armarHilos([
      com("r2", "2026-11-03T10:00:00Z", "u1"), com("u2", "2026-11-05T10:00:00Z"), com("u1", "2026-11-01T10:00:00Z"), com("r1", "2026-11-02T10:00:00Z", "u1"),
    ]);
    expect(hilos.map((h) => h.comentario.id)).toEqual(["u2", "u1"]);
    expect(hilos[1].respuestas.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(hilos[0].respuestas).toEqual([]);
  });

  it("armarHilos: una respuesta huérfana (su actualización se borró) no se pierde", () => {
    const hilos = armarHilos([com("r1", "2026-11-02T10:00:00Z", "borrada"), com("u1", "2026-11-01T10:00:00Z")]);
    expect(hilos.map((h) => h.comentario.id)).toEqual(["r1", "u1"]);
  });

  it("assetsDelHtml: las imágenes de una respuesta de Monday traen su id de archivo", () => {
    const html = `<p> Se hizo una actualización</p><img src="https://x.monday.com/protected_static/1/resources/3365963346/a.png" data-asset_id="3365963346" ><img data-asset_id="77"><img data-asset_id="77">`;
    expect(assetsDelHtml(html)).toEqual(["3365963346", "77"]);
    expect(assetsDelHtml("<p>solo texto</p>")).toEqual([]);
    expect(assetsDelHtml(null)).toEqual([]);
  });

  it("tamanoLegible", () => {
    expect(tamanoLegible(null)).toBe("");
    expect(tamanoLegible(512)).toBe("512 B");
    expect(tamanoLegible(2048)).toBe("2 KB");
    expect(tamanoLegible(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

