// Costos de SOFTWARE de un proyecto (pedido 2026-12-10). Lógica PURA.
// Son líneas sueltas (descripción + monto) que se SUMAN al Plan Cost del tablero en el resumen de arriba (ver totales-costo.ts).
// El popup las edita como una lista completa: se guarda la lista y el servidor decide qué agregar, qué cambiar y qué archivar.

export interface CostoSoftware {
  id: string;
  descripcion: string;
  monto: number;
}

/** Una línea como llega del popup: sin id = nueva. */
export interface LineaSoftware {
  id?: string;
  descripcion: string;
  monto: number;
}

export const MAX_LINEAS_SOFTWARE = 100;
export const MAX_DESCRIPCION_SOFTWARE = 200;
/** Tope de un monto (numeric(14,2) en la base). */
export const MAX_MONTO_SOFTWARE = 999_999_999_999.99;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Monto escrito a mano: acepta «1,500.50», «1500,5» o un número. null = no es un monto válido. */
export function leerMonto(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= MAX_MONTO_SOFTWARE ? centavos(v) : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[$\s]/g, "");
  if (!s) return null;
  // Con coma Y punto, la coma son los miles; con solo coma, es el decimal.
  s = s.includes(",") && s.includes(".") ? s.replace(/,/g, "") : s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return leerMonto(Number(s));
}

/** Valida la lista que manda el popup. Lanza Error con un mensaje para el usuario si algo no sirve. */
export function validarLineasSoftware(crudo: unknown): LineaSoftware[] {
  if (!Array.isArray(crudo)) throw new Error("Lista de costos inválida");
  if (crudo.length > MAX_LINEAS_SOFTWARE) throw new Error(`Máximo ${MAX_LINEAS_SOFTWARE} costos de software`);
  const vistos = new Set<string>();
  return crudo.map((x, i) => {
    const o = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    const n = i + 1;
    const descripcion = typeof o.descripcion === "string" ? o.descripcion.replace(/\s+/g, " ").trim() : "";
    if (!descripcion) throw new Error(`Falta la descripción del costo ${n}`);
    if (descripcion.length > MAX_DESCRIPCION_SOFTWARE) throw new Error(`La descripción del costo ${n} pasa de ${MAX_DESCRIPCION_SOFTWARE} caracteres`);
    const monto = leerMonto(o.monto);
    if (monto === null) throw new Error(`El monto de «${descripcion}» no es válido`);
    let id: string | undefined;
    if (o.id !== undefined && o.id !== null && o.id !== "") {
      if (typeof o.id !== "string" || !UUID_RE.test(o.id) || vistos.has(o.id)) throw new Error("Lista de costos inválida");
      id = o.id;
      vistos.add(id);
    }
    return { ...(id ? { id } : {}), descripcion, monto };
  });
}

export interface PlanSoftware {
  insertar: (LineaSoftware & { orden: number })[];
  actualizar: (CostoSoftware & { orden: number })[];
  archivar: string[];
}

/**
 * Qué hacer para que lo guardado quede como `nuevas`: las líneas con id que ya existen se actualizan (descripción, monto y orden), las sin id
 * se insertan y las que ya no vienen se archivan (nada se borra). Un id que no es del tablero se rechaza.
 */
export function planSoftware(existentes: CostoSoftware[], nuevas: LineaSoftware[]): PlanSoftware {
  const porId = new Map(existentes.map((x) => [x.id, x]));
  const plan: PlanSoftware = { insertar: [], actualizar: [], archivar: [] };
  nuevas.forEach((l, orden) => {
    if (!l.id) { plan.insertar.push({ descripcion: l.descripcion, monto: l.monto, orden }); return; }
    const antes = porId.get(l.id);
    if (!antes) throw new Error("Uno de los costos ya no existe: vuelve a abrir el popup");
    plan.actualizar.push({ id: l.id, descripcion: l.descripcion, monto: l.monto, orden });
  });
  const quedan = new Set(nuevas.map((l) => l.id).filter(Boolean));
  plan.archivar = existentes.filter((x) => !quedan.has(x.id)).map((x) => x.id);
  return plan;
}

/** Suma de los costos de software, en centavos exactos. */
export function totalSoftware(lineas: Pick<CostoSoftware, "monto">[]): number {
  return lineas.reduce((a, l) => a + Math.round(l.monto * 100), 0) / 100;
}
