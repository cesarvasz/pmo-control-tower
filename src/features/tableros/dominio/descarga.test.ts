import { describe, expect, it } from "vitest";
import { urlConNombreDeDescarga } from "./descarga";

const FIRMADA = "https://x.supabase.co/storage/v1/object/sign/tableros/a/b?token=abc.def";

describe("nombre de descarga", () => {
  it("codifica el nombre UNA sola vez (tildes, ñ y símbolos vuelven intactos)", () => {
    for (const nombre of ["Exclusión de Regímenes.pdf", "Año ñandú (v2) 'final' #1 & 50% + más.pdf", 'Con "comillas"; y, coma.xlsx', "Card – PM-012 😀.pdf"]) {
      const url = new URL(urlConNombreDeDescarga(FIRMADA, nombre));
      expect(url.searchParams.get("download")).toBe(nombre);
      expect(url.searchParams.get("token")).toBe("abc.def");
    }
    expect(urlConNombreDeDescarga(FIRMADA, "Exclusión.pdf")).toBe(`${FIRMADA}&download=Exclusi%C3%B3n.pdf`);
  });
  it("sin «?» en la URL lo agrega; sin nombre la deja igual", () => {
    expect(urlConNombreDeDescarga("https://x/y", "a b.pdf")).toBe("https://x/y?download=a%20b.pdf");
    expect(urlConNombreDeDescarga(FIRMADA, "  ")).toBe(FIRMADA);
  });
});
