import { describe, expect, it } from "vitest";
import { cambioElPrincipal, conPrincipal, conRol, conSecundarios, principalDe, secundariosDe } from "./responsables";

describe("responsable principal y secundarios", () => {
  it("el principal es el primero y los secundarios son el resto", () => {
    expect(principalDe(["a", "b", "c"])).toBe("a");
    expect(secundariosDe(["a", "b", "c"])).toEqual(["b", "c"]);
    expect(principalDe(null)).toBeNull();
    expect(principalDe([])).toBeNull();
    expect(secundariosDe(["a"])).toEqual([]);
    expect(principalDe(["a", "a", "b"])).toBe("a");
    expect(secundariosDe(["a", "a", "b"])).toEqual(["b"]);
  });

  it("cambiar el principal lo reemplaza, conserva a los secundarios y saca de ahí al nuevo", () => {
    expect(conPrincipal(["a", "b", "c"], "x")).toEqual(["x", "b", "c"]);
    expect(conPrincipal(["a", "b", "c"], "c")).toEqual(["c", "b"]);
    expect(conPrincipal(null, "x")).toEqual(["x"]);
    expect(conPrincipal(["a", "b"], null)).toEqual([]);
  });

  it("cambiar los secundarios deja al principal y no lo repite; sin principal no hay secundarios", () => {
    expect(conSecundarios(["a", "b"], ["c", "d"])).toEqual(["a", "c", "d"]);
    expect(conSecundarios(["a", "b"], ["a", "c"])).toEqual(["a", "c"]);
    expect(conSecundarios(["a", "b"], [])).toEqual(["a"]);
    expect(conSecundarios(null, ["c"])).toEqual([]);
  });

  it("un rol pone a su persona al frente y conserva a los secundarios", () => {
    expect(conRol(["a", "s1", "s2"], ["p"])).toEqual(["p", "s1", "s2"]);
    expect(conRol(["s1", "p"], ["p"])).toEqual(["p"]);
    expect(conRol(null, ["p", "q"])).toEqual(["p", "q"]);
    expect(conRol(["a", "s1"], [])).toEqual(["a", "s1"]); // un rol sin persona no cambia nada
  });

  it("solo cuenta como cambio de responsable si cambió el principal", () => {
    expect(cambioElPrincipal(["a", "b"], ["a", "c"])).toBe(false);
    expect(cambioElPrincipal(["a", "b"], ["b", "a"])).toBe(true);
    expect(cambioElPrincipal(null, ["a"])).toBe(true);
    expect(cambioElPrincipal(["a"], null)).toBe(true);
    expect(cambioElPrincipal(null, null)).toBe(false);
  });
});
