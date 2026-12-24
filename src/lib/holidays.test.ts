import { describe, expect, it } from "vitest";
import { ASUETOS_2026, ASUETOS_2027, HOLIDAY_SET, isHoliday, MEDIO_DIA_SET } from "./holidays";
import { diasHabiles } from "@/features/tableros/dominio/costo-cronograma";
import { businessDays, parseYMD } from "./business";

describe("asuetos 2027", () => {
  it("están todos en un conjunto (día completo o medio día) y con fecha ISO de 2027", () => {
    for (const a of ASUETOS_2027) {
      expect(a.date).toMatch(/^2027-\d{2}-\d{2}$/);
      expect(a.medioDia ? MEDIO_DIA_SET.has(a.date) : HOLIDAY_SET.has(a.date)).toBe(true);
    }
    expect(new Set(ASUETOS_2027.map((a) => a.date)).size).toBe(ASUETOS_2027.length);
  });

  it("Día del Ejército se traslada al lunes 28 de junio", () => {
    expect(isHoliday(new Date(2027, 5, 28))).toBe(true);
    expect(isHoliday(new Date(2027, 5, 30))).toBe(false);
  });

  it("descuentan días hábiles: 1-ene-2027 (viernes) ya no cuenta", () => {
    expect(diasHabiles("2027-01-01", "2027-01-04")).toBe(1); // solo el lunes 4
    expect(diasHabiles("2027-03-24", "2027-03-29")).toBe(2); // mié 24 + lun 29
  });
});

describe("asuetos de medio día (24 y 31 de diciembre)", () => {
  it("son solo esos cuatro y no están entre los que se descuentan", () => {
    expect([...MEDIO_DIA_SET].sort()).toEqual(["2026-12-24", "2026-12-31", "2027-12-24", "2027-12-31"]);
    for (const d of MEDIO_DIA_SET) expect(HOLIDAY_SET.has(d)).toBe(false);
    expect(ASUETOS_2026.filter((a) => a.medioDia).map((a) => a.note)).toEqual(["A partir del mediodía", "A partir del mediodía"]);
  });

  it("cuentan como día hábil: una reunión del 23-dic-2026 ya va 1 día hábil vencida el 24", () => {
    expect(isHoliday(new Date(2026, 11, 24))).toBe(false);
    expect(isHoliday(new Date(2026, 11, 25))).toBe(true);
    expect(businessDays(parseYMD("2026-12-23")!, parseYMD("2026-12-24")!, true)).toBe(1);
    expect(businessDays(parseYMD("2026-12-23")!, parseYMD("2026-12-28")!, true)).toBe(2); // 24 + 28 (25 Navidad, 26-27 fin de semana)
  });
});
