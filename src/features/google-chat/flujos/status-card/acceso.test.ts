import { describe, expect, it } from "vitest";
import type { Permissions } from "@/lib/permissions";
import { enlaceStatusCard, paginaDelStatusCard } from "./acceso";

const perms = (pages: Record<string, boolean>, actions: Record<string, boolean> = {}): Permissions => ({ pages, actions, groups: {} });

describe("paginaDelStatusCard", () => {
  it("prefiere Portafolio, luego Prioridades GG y al final Tableros", () => {
    expect(paginaDelStatusCard(perms({ portafolio: true, prioridades: true }, { tableros_ver: true }))).toBe("portafolio");
    expect(paginaDelStatusCard(perms({ prioridades: true }, { tableros_ver: true }))).toBe("prioridades");
    expect(paginaDelStatusCard(perms({}, { tableros_ver: true }))).toBe("tableros");
  });

  it("Admin (manage_roles) entra por Tableros aunque no tenga páginas marcadas", () => {
    expect(paginaDelStatusCard(perms({}, { manage_roles: true }))).toBe("tableros");
  });

  it("sin ninguna de esas páginas no puede pedirlo (p. ej. un CKU o un Sponsor)", () => {
    expect(paginaDelStatusCard(perms({ players: true, roi: true }))).toBeNull();
    expect(paginaDelStatusCard(undefined)).toBeNull();
  });
});

describe("enlaceStatusCard", () => {
  it("abre la ventana encima de la página que puede ver", () => {
    expect(enlaceStatusCard("https://app", perms({ portafolio: true }), "123")).toBe("https://app/portafolio?statusCard=123");
    expect(enlaceStatusCard("https://app", perms({}, { tableros_ver: true }), "123")).toBe("https://app/tableros?proyecto=123&statusCard=123");
  });
});
