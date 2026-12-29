import { describe, expect, it } from "vitest";
import {
  contarAcuerdos, esCierreAcuerdo, estadoAcuerdo, ordenarAcuerdos, RESPONSABLE_GG, validarAcuerdo, type EstadoGuardado,
} from "./acuerdos";

const HOY = "2027-01-11";

describe("estado de un acuerdo (reglas del HTML de la PMO)", () => {
  it("abierto: en curso con más de 2 días, en riesgo con 2 o menos, vencido si ya pasó", () => {
    expect(estadoAcuerdo({ estado: "en curso", fecha: "2027-01-14" }, HOY)).toBe("en curso");
    expect(estadoAcuerdo({ estado: "en curso", fecha: "2027-01-13" }, HOY)).toBe("en riesgo");
    expect(estadoAcuerdo({ estado: "en curso", fecha: HOY }, HOY)).toBe("en riesgo");
    expect(estadoAcuerdo({ estado: "en curso", fecha: "2027-01-10" }, HOY)).toBe("vencido");
  });

  it("cumplido y desestimado se quedan así aunque la fecha haya pasado", () => {
    expect(estadoAcuerdo({ estado: "cumplido", fecha: "2026-12-01" }, HOY)).toBe("cumplido");
    expect(estadoAcuerdo({ estado: "desestimado", fecha: "2027-01-12" }, HOY)).toBe("desestimado");
  });

  it("cuenta días de calendario, también al cambiar de mes", () => {
    expect(estadoAcuerdo({ estado: "en curso", fecha: "2027-02-01" }, "2027-01-30")).toBe("en riesgo");
    expect(estadoAcuerdo({ estado: "en curso", fecha: "2027-02-02" }, "2027-01-30")).toBe("en curso");
  });
});

describe("orden y conteo", () => {
  const a = (estado: EstadoGuardado, fecha: string, creadoAt = "2027-01-04T15:00:00Z") => ({ estado, fecha, creadoAt });

  it("abiertos primero por fecha; cerrados al final; a igual fecha, el más viejo primero", () => {
    const lista = [
      a("cumplido", "2027-01-01"), a("en curso", "2027-01-20"), a("en curso", "2027-01-05", "2027-01-04T16:00:00Z"),
      a("en curso", "2027-01-05", "2027-01-04T14:00:00Z"), a("desestimado", "2026-12-20"),
    ];
    expect(ordenarAcuerdos(lista).map((x) => `${x.estado}|${x.fecha}|${x.creadoAt.slice(11, 13)}`)).toEqual([
      "en curso|2027-01-05|14", "en curso|2027-01-05|16", "en curso|2027-01-20|15", "desestimado|2026-12-20|15", "cumplido|2027-01-01|15",
    ]);
  });

  it("cuenta abiertos y cerrados", () => {
    expect(contarAcuerdos([a("en curso", HOY), a("cumplido", HOY), a("desestimado", HOY), a("en curso", HOY)]))
      .toEqual({ abiertos: 2, cerrados: 2 });
  });
});

describe("validar lo que llega del formulario", () => {
  const persona = "0b7e2c3a-1d4f-4a5b-9c6d-7e8f9a0b1c2d";

  it("acepta una persona del directorio o Gerencia General, y limpia el texto", () => {
    expect(validarAcuerdo({ acuerdo: "  Revisar tarifas MX  ", responsable: persona, fecha: "2027-01-15" }))
      .toEqual({ ok: true, datos: { acuerdo: "Revisar tarifas MX", responsable: persona, fecha: "2027-01-15" } });
    expect(validarAcuerdo({ acuerdo: "Decidir proveedor", responsable: RESPONSABLE_GG, fecha: "2027-01-15" }).ok).toBe(true);
  });

  it("pide acuerdo, responsable y una fecha válida", () => {
    expect(validarAcuerdo({ acuerdo: "  ", responsable: persona, fecha: "2027-01-15" })).toEqual({ ok: false, error: "Escribe el acuerdo." });
    expect(validarAcuerdo({ acuerdo: "x", responsable: "Juan", fecha: "2027-01-15" })).toEqual({ ok: false, error: "Elige el responsable." });
    expect(validarAcuerdo({ acuerdo: "x", responsable: persona, fecha: "2027-02-30" })).toEqual({ ok: false, error: "Pon la fecha del acuerdo." });
  });

  it("solo cumplido y desestimado son cierres", () => {
    expect(esCierreAcuerdo("cumplido")).toBe(true);
    expect(esCierreAcuerdo("desestimado")).toBe(true);
    expect(esCierreAcuerdo("en curso")).toBe(false);
    expect(esCierreAcuerdo("vencido")).toBe(false);
  });
});
