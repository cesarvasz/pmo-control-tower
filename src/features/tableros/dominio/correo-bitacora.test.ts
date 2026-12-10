import { describe, expect, it } from "vitest";
import {
  cuerpoSinCitas, direccionDeBitacora, direccionesEn, leerDireccion, parteDeId, piezasDeId, remitentePermitido, textoDeCorreo,
} from "./correo-bitacora";

const BASE = "pmo@c807.com";

describe("dirección de la bitácora", () => {
  it("la cuenta con «+», el Ini ID en minúsculas y la etiqueta", () => {
    expect(direccionDeBitacora(BASE, "IN-095", "k7f3q2")).toBe("pmo+in-095.k7f3q2@c807.com");
    expect(direccionDeBitacora("PMO@C807.com", " IN 12 ", "abcdef")).toBe("pmo+in-12.abcdef@c807.com");
    expect(direccionDeBitacora("no-es-correo", "IN-1", "abcdef")).toBeNull();
    expect(direccionDeBitacora(BASE, "  ", "abcdef")).toBeNull();
    expect(parteDeId("PML-31")).toBe("pml-31");
  });
  it("un entregable o actividad de proyecto: su ID del proyecto (PM-024-007)", () => {
    expect(direccionDeBitacora(BASE, "PM-024-007", "h3m9xa")).toBe("pmo+pm-024-007.h3m9xa@c807.com");
    expect(leerDireccion("pmo+pm-024-007.h3m9xa@c807.com", BASE)).toEqual({ id: "pm-024-007", etiqueta: "h3m9xa" });
  });
  it("las piezas del ID: lo de antes (el código del proyecto) y el número final", () => {
    expect(piezasDeId("pm-024-007")).toEqual({ prefijo: "pm-024", numero: "007" });
    expect(piezasDeId("in-120")).toEqual({ prefijo: "in", numero: "120" });
    expect(piezasDeId("123")).toEqual({ prefijo: "", numero: "123" });
    expect(piezasDeId("pm-024-abc")).toBeNull();
  });
  it("se lee de vuelta (sin importar mayúsculas); otra cuenta, otro dominio o mal formada → null", () => {
    expect(leerDireccion("PMO+IN-095.K7F3Q2@c807.com", BASE)).toEqual({ id: "in-095", etiqueta: "k7f3q2" });
    expect(leerDireccion("otra+in-095.k7f3q2@c807.com", BASE)).toBeNull();
    expect(leerDireccion("pmo+in-095.k7f3q2@otro.com", BASE)).toBeNull();
    expect(leerDireccion("pmo@c807.com", BASE)).toBeNull();
    expect(leerDireccion("pmo+in-095@c807.com", BASE)).toBeNull();
    expect(leerDireccion("pmo+in-095.k7f3@c807.com", BASE)).toBeNull(); // etiqueta corta
    expect(leerDireccion("pmo+in-095.k7f3q0@c807.com", BASE)).toBeNull(); // «0» no está en el alfabeto
  });
  it("direcciones de un encabezado", () => {
    expect(direccionesEn('Ana López <Ana@c807.com>, "PMO" <pmo+in-1.abcdef@c807.com>; x@y.com'))
      .toEqual(["ana@c807.com", "pmo+in-1.abcdef@c807.com", "x@y.com"]);
  });
});

describe("remitentes", () => {
  it("solo el dominio de la empresa", () => {
    expect(remitentePermitido("Ana@C807.com", "c807.com")).toBe(true);
    expect(remitentePermitido("ana@c807.com", "@c807.com")).toBe(true);
    expect(remitentePermitido("ana@gmail.com", "c807.com")).toBe(false);
    expect(remitentePermitido("ana@c807.com.evil.com", "c807.com")).toBe(false);
    expect(remitentePermitido("no es correo", "c807.com")).toBe(false);
  });
});

describe("texto del correo", () => {
  it("quita lo citado de una respuesta de Gmail (también si la línea «escribió:» se partió en dos)", () => {
    expect(cuerpoSinCitas("Aprobado, sigan.\n\nEl mié, 3 dic 2026 a las 10:00, Ana López <ana@c807.com> escribió:\n> ¿Lo aprobamos?\n> Gracias"))
      .toBe("Aprobado, sigan.");
    expect(cuerpoSinCitas("Listo.\n\nEl mié, 3 dic 2026 a las 10:00, Ana López (\nana@c807.com) escribió:\n> hola")).toBe("Listo.");
    expect(cuerpoSinCitas("OK\n\nOn Wed, Dec 3, 2026 at 10:00 AM Ana <ana@c807.com> wrote:\n> hi")).toBe("OK");
  });
  it("quita el bloque de Outlook y las líneas «>» del final", () => {
    expect(cuerpoSinCitas("Va el plan.\n\n-----Mensaje original-----\nDe: Ana\nEnviado: hoy")).toBe("Va el plan.");
    expect(cuerpoSinCitas("Va el plan.\n\n________________________________\nDe: Ana <ana@c807.com>\nEnviado: hoy")).toBe("Va el plan.");
    expect(cuerpoSinCitas("Respuesta\n> cita 1\n> cita 2\n")).toBe("Respuesta");
  });
  it("un reenvío se guarda completo (aunque adentro traiga respuestas citadas)", () => {
    const t = "Para la bitácora.\n\n---------- Forwarded message ---------\nDe: Proveedor <p@x.com>\nAsunto: Cotización\n\nAdjunto la cotización.\n\nEl lun, 1 dic 2026, Ana escribió:\n> ¿Nos cotizan?";
    expect(cuerpoSinCitas(t)).toBe(t.replace(/\n> ¿Nos cotizan\?$/, ""));
    expect(cuerpoSinCitas("---------- Mensaje reenviado ---------\nDe: X")).toContain("Mensaje reenviado");
  });
  it("no corta una línea normal que empieza con «El»", () => {
    expect(cuerpoSinCitas("El proveedor confirmó la fecha.\nSaludos")).toBe("El proveedor confirmó la fecha.\nSaludos");
  });
  it("la entrada: asunto y cuerpo, recortada si es muy larga", () => {
    expect(textoDeCorreo({ asunto: "  Cotización  fletes ", cuerpo: "Hola\r\n\r\n\r\n\r\nva", maximo: 1000 })).toBe("✉️ Por correo · Cotización fletes\n\nHola\n\nva");
    expect(textoDeCorreo({ asunto: "", cuerpo: "", maximo: 1000 })).toBe("✉️ Por correo · (sin asunto)");
    const largo = textoDeCorreo({ asunto: "A", cuerpo: "x".repeat(5000), maximo: 300 });
    expect(largo.length).toBeLessThanOrEqual(300);
    expect(largo).toMatch(/recortado: el correo era más largo\)$/);
  });
});
