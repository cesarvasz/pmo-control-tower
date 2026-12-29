import { describe, expect, it } from "vitest";
import { armarAlcanceCpm, itemsVisiblesCpm } from "./cpm-vista";

describe("armarAlcanceCpm", () => {
  it("el CKU ve solo sus entregables; el Sponsor, el proyecto completo (y gana si es ambos)", () => {
    const r = armarAlcanceCpm(
      [{ boardId: "b5", codigo: "PM-2705" }],
      [{ boardId: "b5", codigo: "PM-2705", entregables: ["e1"] }, { boardId: "b3", codigo: "PM-2703", entregables: ["x", "y"] }, { boardId: "b3", codigo: "PM-2703", entregables: ["y", "z"] }],
    );
    expect(r).toEqual([
      { boardId: "b3", codigo: "PM-2703", completo: false, entregables: ["x", "y", "z"] },
      { boardId: "b5", codigo: "PM-2705", completo: true, entregables: [] },
    ]);
  });
  it("sin nada → vacío; orden por código natural", () => {
    expect(armarAlcanceCpm([], [])).toEqual([]);
    const r = armarAlcanceCpm([{ boardId: "a", codigo: "PM-2710" }, { boardId: "b", codigo: "PM-2702" }], []);
    expect(r.map((x) => x.codigo)).toEqual(["PM-2702", "PM-2710"]);
  });
});

describe("itemsVisiblesCpm", () => {
  const items = [{ id: "e1" }, { id: "e2" }, { id: "v1" }];
  it("completo → todos; si no, solo los suyos", () => {
    expect(itemsVisiblesCpm(items, { completo: true, entregables: [] })).toEqual(items);
    expect(itemsVisiblesCpm(items, { completo: false, entregables: ["e2"] })).toEqual([{ id: "e2" }]);
    expect(itemsVisiblesCpm(items, { completo: false, entregables: [] })).toEqual([]);
  });
});
