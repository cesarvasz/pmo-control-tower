import { describe, expect, it } from "vitest";
import {
  avisoNuevaFechaPorAprobar, avisoRespuestaNuevaFecha, avisoTurnoReunion, correosDeNombre, informaElDia, type DatosAvisoFecha,
} from "./avisosPush";
import { asignacionDeSemana } from "./buenasNoticias";
import { mondayOfWeek } from "./business";

const d: DatosAvisoFecha = { solicitudId: "s1", proyecto: "PM-024 · Test", elemento: "Entregable 1 › Kick Off", fecha: "2027-01-15", solicitante: "Ana López" };

describe("avisosPush · textos", () => {
  it("nueva fecha por aprobar: quién la pide, qué y a qué fecha; abre Aprobaciones", () => {
    const a = avisoNuevaFechaPorAprobar(d);
    expect(a.titulo).toBe("Nueva fecha por aprobar");
    expect(a.cuerpo).toBe("Ana López pide mover PM-024 · Test · Entregable 1 › Kick Off al 2027-01-15.");
    expect(a.url).toBe("/aprobaciones");
  });

  it("la respuesta reemplaza al aviso de la misma solicitud (misma etiqueta) y trae el motivo si se rechazó", () => {
    const ok = avisoRespuestaNuevaFecha(d, { estado: "aprobada", por: "Luis" });
    const no = avisoRespuestaNuevaFecha(d, { estado: "rechazada", por: "Luis", motivo: "Sin sustento" });
    expect(ok.titulo).toBe("Nueva fecha aprobada");
    expect(no.cuerpo).toContain("Motivo: Sin sustento");
    expect(ok.etiqueta).toBe(avisoNuevaFechaPorAprobar(d).etiqueta);
  });

  it("la respuesta abre el tablero del proyecto (o la lista de tableros si no se sabe cuál)", () => {
    expect(avisoRespuestaNuevaFecha({ ...d, tableroId: "t-1" }, { estado: "aprobada", por: "Luis" }).url).toBe("/tableros?abrir=t-1");
    expect(avisoRespuestaNuevaFecha(d, { estado: "rechazada", por: "Luis", motivo: "x" }).url).toBe("/tableros");
  });

  it("turno de la reunión: dice a quién cubre si es backup", () => {
    expect(avisoTurnoReunion("2026-12-16", "").cuerpo).toBe("Hoy informas tú en la Reunión Diaria.");
    expect(avisoTurnoReunion("2026-12-16", "David Guzman").cuerpo).toBe("Informas hoy cubriendo a David Guzman.");
    expect(avisoTurnoReunion("2026-12-16", "").url).toBe("/reunion-diaria");
  });
});

describe("avisosPush · informaElDia", () => {
  it("un día hábil: quien tiene la semana (igual que la página)", () => {
    const mie = new Date(2026, 11, 16);
    const titular = asignacionDeSemana(mondayOfWeek(mie), {}).asignado;
    expect(informaElDia(mie, {}, {})).toEqual({ fecha: "2026-12-16", nombre: titular, cubreA: "" });
  });

  it("con backup ese día informa el backup y cubre al titular", () => {
    const mie = new Date(2026, 11, 16);
    const titular = asignacionDeSemana(mondayOfWeek(mie), {}).asignado;
    const backup = titular === "JC Rodas" ? "Luis Aguilar" : "JC Rodas";
    expect(informaElDia(mie, {}, { "2026-12-16": backup })).toEqual({ fecha: "2026-12-16", nombre: backup, cubreA: titular });
  });

  it("fin de semana y asueto: no hay reunión", () => {
    expect(informaElDia(new Date(2026, 11, 19), {}, {})).toBeNull(); // sábado
    expect(informaElDia(new Date(2026, 11, 25), {}, {})).toBeNull(); // Navidad
  });
});

describe("avisosPush · correosDeNombre", () => {
  const personas = [
    { nombre: "César Vásquez", email: "CVasquez@c807.com", activo: true },
    { nombre: "Cesar  Vasquez", email: "cvasquez@c807.com", activo: true },
    { nombre: "Luis Aguilar", email: "laguilar@c807.com", activo: false },
    { nombre: "Daniela Alvarez", email: null, activo: true },
  ];

  it("sin importar tildes, mayúsculas ni espacios; correo en minúsculas y sin repetir", () => {
    expect(correosDeNombre("Cesar Vasquez", personas)).toEqual(["cvasquez@c807.com"]);
  });

  it("inactivos o sin correo no cuentan", () => {
    expect(correosDeNombre("Luis Aguilar", personas)).toEqual([]);
    expect(correosDeNombre("Daniela Alvarez", personas)).toEqual([]);
    expect(correosDeNombre("", personas)).toEqual([]);
  });
});
