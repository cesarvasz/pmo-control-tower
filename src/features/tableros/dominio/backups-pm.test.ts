import { describe, expect, it } from "vitest";
import {
  backupDe, nombreCorto, nombrePm, puedeAsignarBackupIniciativa, puedeAsignarBackupTablero, validarBackup,
} from "./backups-pm";

const pms = [{ id: "dani", nombre: "Daniela Alvarez" }, { id: "luis", nombre: "Luis Aguilar Pérez" }, { id: "david", nombre: "David Guzmán" }];

describe("backup de PM por proyecto o por iniciativa (2026-12-23)", () => {
  it("proyecto: un Admin, el de cualquiera; un PM, solo el de sus proyectos", () => {
    expect(puedeAsignarBackupTablero({ esAdmin: true, personaId: null }, "t1")).toBe(true);
    expect(puedeAsignarBackupTablero({ esAdmin: false, personaId: "dani", pmDe: ["t1"] }, "t1")).toBe(true);
    expect(puedeAsignarBackupTablero({ esAdmin: false, personaId: "dani", pmDe: ["t1"] }, "t2")).toBe(false);
    expect(puedeAsignarBackupTablero({ esAdmin: false, personaId: "dani" }, "t1")).toBe(false);
  });

  it("iniciativa: un Admin; un PM, solo las suyas (es su responsable)", () => {
    expect(puedeAsignarBackupIniciativa({ esAdmin: true, personaId: null }, ["luis"])).toBe(true);
    expect(puedeAsignarBackupIniciativa({ esAdmin: false, personaId: "dani" }, ["dani"])).toBe(true);
    expect(puedeAsignarBackupIniciativa({ esAdmin: false, personaId: "dani" }, ["luis"])).toBe(false);
    expect(puedeAsignarBackupIniciativa({ esAdmin: false, personaId: null }, [])).toBe(false);
  });

  it("valida: otro PM de la lista, nunca el PM mismo; vacío = quitar", () => {
    expect(validarBackup(" luis ", pms, ["dani"])).toBe("luis");
    expect(validarBackup(null, pms)).toBeNull();
    expect(validarBackup("", pms)).toBeNull();
    expect(() => validarBackup("cku1", pms)).toThrow(/otro PM/);
    expect(() => validarBackup("dani", pms, ["dani"])).toThrow(/propio backup/);
    expect(() => validarBackup(["luis"], pms)).toThrow(/persona/);
  });

  it("backupDe, nombrePm y nombreCorto", () => {
    const mapa = { tableros: { t1: "luis" }, elementos: { i1: "david" } };
    expect(backupDe(mapa, { tipo: "tablero", id: "t1" })).toBe("luis");
    expect(backupDe(mapa, { tipo: "elemento", id: "i1" })).toBe("david");
    expect(backupDe(mapa, { tipo: "elemento", id: "t1" })).toBeNull();
    expect(backupDe(null, { tipo: "tablero", id: "t1" })).toBeNull();
    expect(nombrePm("luis", pms)).toBe("Luis Aguilar Pérez");
    expect(nombrePm("otro", pms)).toBe("");
    expect(nombreCorto(" Luis  Aguilar Pérez ")).toBe("Luis Aguilar");
  });
});
