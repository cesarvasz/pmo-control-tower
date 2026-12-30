import { describe, expect, it } from "vitest";
import {
  avisoNuevoAcuerdo, conOpcionAcuerdo, cpmDelAcuerdo, destinatariosDelAviso, ID_OPCION_ACUERDO, proyectoDelAcuerdo, TIPO_ACUERDO,
} from "./acuerdo-en-tablero";
import type { ConfigDropdown } from "./tipos-columna/dropdown";

const TYPE: ConfigDropdown = {
  multiple: false,
  opciones: [{ id: "1", texto: "Hito" }, { id: "2", texto: "Entregable" }, { id: "3", texto: "Actividad" }],
};

describe("conOpcionAcuerdo", () => {
  it("agrega «Acuerdo» al final con un id que no es número", () => {
    const r = conOpcionAcuerdo(TYPE);
    expect(r.agregada).toBe(true);
    expect(r.opcionId).toBe(ID_OPCION_ACUERDO);
    expect(r.config.opciones.map((o) => o.texto)).toEqual(["Hito", "Entregable", "Actividad", TIPO_ACUERDO]);
    expect(r.config.multiple).toBe(false);
    expect(TYPE.opciones).toHaveLength(3); // no toca la config de entrada
  });

  it("si ya la tiene (sin importar mayúsculas ni espacios) usa esa", () => {
    const con = { ...TYPE, opciones: [...TYPE.opciones, { id: "9", texto: " acuerdo " }] };
    const r = conOpcionAcuerdo(con);
    expect(r).toEqual({ config: con, opcionId: "9", agregada: false });
  });

  it("no repite un id que ya se usa", () => {
    const con = { ...TYPE, opciones: [...TYPE.opciones, { id: "acuerdo", texto: "Otra cosa" }] };
    const r = conOpcionAcuerdo(con);
    expect(r.opcionId).toBe("acuerdo-2");
    expect(new Set(r.config.opciones.map((o) => o.id)).size).toBe(r.config.opciones.length);
  });
});

describe("cpmDelAcuerdo", () => {
  it("de hoy a la fecha del acuerdo", () => {
    expect(cpmDelAcuerdo("2027-01-15", "2026-12-30")).toEqual({ desde: "2026-12-30", hasta: "2027-01-15" });
  });
  it("vence hoy: un solo día", () => {
    expect(cpmDelAcuerdo("2026-12-30", "2026-12-30")).toEqual({ desde: "2026-12-30", hasta: "2026-12-30" });
  });
  it("fecha que ya pasó: solo ese día (nace vencido)", () => {
    expect(cpmDelAcuerdo("2026-12-20", "2026-12-30")).toEqual({ desde: "2026-12-20", hasta: "2026-12-20" });
  });
});

describe("proyectoDelAcuerdo", () => {
  const ligados = ["PM-2701", "PM-2702"];
  it("sin proyecto: queda solo en Prioridades", () => {
    expect(proyectoDelAcuerdo(ligados, undefined)).toEqual({ codigo: null });
    expect(proyectoDelAcuerdo(ligados, "  ")).toEqual({ codigo: null });
    expect(proyectoDelAcuerdo([], "")).toEqual({ codigo: null });
  });
  it("uno de los ligados, sin importar mayúsculas", () => {
    expect(proyectoDelAcuerdo(ligados, " pm-2702 ")).toEqual({ codigo: "PM-2702" });
  });
  it("uno que no es de la prioridad: error", () => {
    expect(proyectoDelAcuerdo(ligados, "PM-0013")).toHaveProperty("error");
    expect(proyectoDelAcuerdo(ligados, 2701)).toEqual({ codigo: null }); // no es texto
  });
});

describe("destinatariosDelAviso", () => {
  it("los PM y el responsable, cada uno con su mensaje", () => {
    expect(destinatariosDelAviso(["pm@c807.com"], "ana@c807.com", "juan@c807.com")).toEqual([
      { email: "pm@c807.com", para: "pm" }, { email: "ana@c807.com", para: "responsable" },
    ]);
  });
  it("quien es PM y responsable recibe uno solo (sin importar mayúsculas)", () => {
    expect(destinatariosDelAviso(["Ana@C807.com", "beto@c807.com"], "ana@c807.com", null)).toEqual([
      { email: "ana@c807.com", para: "ambos" }, { email: "beto@c807.com", para: "pm" },
    ]);
  });
  it("a quien lo registró no le llega; sin correo, tampoco", () => {
    expect(destinatariosDelAviso(["pm@c807.com", null, ""], "ana@c807.com", "PM@c807.com")).toEqual([
      { email: "ana@c807.com", para: "responsable" },
    ]);
    expect(destinatariosDelAviso([], null, null)).toEqual([]); // Gerencia General y sin PM conocido: nadie
  });
});

describe("avisoNuevoAcuerdo", () => {
  const base = {
    para: "pm" as const, proyecto: "PM-2701", prioridad: "Air & Sea", acuerdo: "Enviar la propuesta <final>  al cliente",
    responsable: "Ana López", fecha: "2027-01-15", quien: "Juan Pérez",
    enlace: { url: "https://pmo.example/tableros?abrir=abc", texto: "Abrir el tablero" },
  };
  it("al PM: el acuerdo, la prioridad, el responsable, la fecha y el enlace", () => {
    const t = avisoNuevoAcuerdo(base);
    expect(t.startsWith("📌 Se agregó un nuevo acuerdo a tu tablero *PM-2701*:")).toBe(true);
    expect(t).toContain("«Enviar la propuesta final al cliente»"); // sin < > ni espacios dobles
    expect(t).toContain("Prioridad: Air & Sea · Responsable: Ana López · Fecha: 15/01/2027");
    expect(t).toContain("Lo registró Juan Pérez en Prioridades C807.");
    expect(t.endsWith("<https://pmo.example/tableros?abrir=abc|Abrir el tablero>")).toBe(true);
  });
  it("al responsable: que quedó de responsable, sin repetirle su nombre", () => {
    const t = avisoNuevoAcuerdo({ ...base, para: "responsable", enlace: { url: "https://pmo.example/cpm", texto: "Ver el CPM" } });
    expect(t.startsWith("📌 Quedaste de responsable de un nuevo acuerdo en *PM-2701*:")).toBe(true);
    expect(t).toContain("Prioridad: Air & Sea · Fecha: 15/01/2027");
    expect(t).not.toContain("Responsable: Ana López");
    expect(t.endsWith("<https://pmo.example/cpm|Ver el CPM>")).toBe(true);
  });
  it("a quien es PM y responsable, las dos cosas en un mensaje", () => {
    expect(avisoNuevoAcuerdo({ ...base, para: "ambos" })).toContain("a tu tablero *PM-2701* y quedaste de responsable:");
  });
  it("sin enlace que pueda abrir, no lleva enlace", () => {
    const t = avisoNuevoAcuerdo({ ...base, para: "responsable", enlace: null });
    expect(t).not.toContain("<");
    expect(t.endsWith("Lo registró Juan Pérez en Prioridades C807.")).toBe(true);
  });
  it("desde la vista pública (sin quién) no nombra a nadie", () => {
    const t = avisoNuevoAcuerdo({ ...base, quien: null });
    expect(t).toContain("Se registró en Prioridades C807.");
    expect(t).not.toContain("Lo registró");
  });
});
