import { describe, expect, it } from "vitest";
import { ASUETOS_2027, HOLIDAY_SET, isHoliday } from "./holidays";
import { diasHabiles } from "@/features/tableros/dominio/costo-cronograma";

describe("asuetos 2027", () => {
  it("están todos en el conjunto y con fecha ISO de 2027", () => {
    for (const a of ASUETOS_2027) {
      expect(a.date).toMatch(/^2027-\d{2}-\d{2}$/);
      expect(HOLIDAY_SET.has(a.date)).toBe(true);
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
