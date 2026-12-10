import { describe, expect, it } from "vitest";
import { tipoDeDia, tipoDeExtremos } from "./tipoDia";

describe("tipoDeDia", () => {
  it("fin de semana, festivo y día hábil", () => {
    expect(tipoDeDia("2027-01-02")).toBe("finde"); // sábado
    expect(tipoDeDia("2027-01-03")).toBe("finde"); // domingo
    expect(tipoDeDia("2027-01-04")).toBeNull(); // lunes
    expect(tipoDeDia("2027-06-28")).toBe("festivo"); // Día del Ejército trasladado (lunes)
  });
  it("el festivo manda sobre el fin de semana", () => {
    expect(tipoDeDia("2027-03-27")).toBe("festivo"); // Sábado Santo
  });
  it("una fecha inválida o vacía no es nada", () => {
    expect(tipoDeDia("")).toBeNull();
    expect(tipoDeDia(null)).toBeNull();
    expect(tipoDeDia("2027-1-1")).toBeNull();
  });
});

describe("tipoDeExtremos", () => {
  it("azul si alguno es fin de semana, rojo si alguno es festivo y el rojo gana si hay ambos", () => {
    expect(tipoDeExtremos("2027-01-04", "2027-01-08")).toBeNull();
    expect(tipoDeExtremos("2027-01-04", "2027-01-09")).toBe("finde");
    expect(tipoDeExtremos("2027-01-02", "2027-01-08")).toBe("finde");
    expect(tipoDeExtremos("2027-06-28", "2027-07-02")).toBe("festivo");
    expect(tipoDeExtremos("2027-01-02", "2027-06-28")).toBe("festivo"); // uno azul y otro rojo → rojo
    expect(tipoDeExtremos("2027-01-02", "2027-01-03")).toBe("finde"); // ambos azules
  });
});
