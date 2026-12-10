// Tipo "Código EDT" (WBS): lo calcula la app según la posición del elemento: fase (grupo) . item . subelemento
// (3.2.1 = tercera fase, segundo item, primer subelemento). No se guarda ni se edita; cambia solo si se reordena.
import { definirTipo } from "./tipo";

export const wbs = definirTipo<string, Record<string, never>>({
  clave: "wbs",
  etiqueta: "Código EDT",
  icono: "⌗",
  descripcion: "Código de la estructura de desglose (3.2.1): fase, item y subelemento. Lo calcula la app según el orden.",
  calculado: true,
  config: { defecto: {}, validar: () => ({}) },
  valor: {
    validar: (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : null),
    texto: (v) => v,
    comparar: (a, b) => a.localeCompare(b, "es", { numeric: true }),
  },
});

/** Código EDT de cada elemento: { elementoId: "3.2.1" }. La fase es la posición del grupo (por orden); sin grupo, 0. */
export function codigosEdt(
  grupos: { id: string; orden: number }[],
  elementos: { id: string; grupoId: string | null; parentId: string | null; orden: number }[],
): Map<string, string> {
  const porOrden = <T extends { orden: number; id: string }>(a: T, b: T) => a.orden - b.orden || a.id.localeCompare(b.id);
  const posGrupo = new Map([...grupos].sort(porOrden).map((g, i) => [g.id, i + 1] as const));
  const items = elementos.filter((e) => !e.parentId).sort(porOrden);
  const out = new Map<string, string>();
  const contador = new Map<string, number>();
  for (const it of items) {
    const k = it.grupoId ?? "";
    const n = (contador.get(k) ?? 0) + 1;
    contador.set(k, n);
    out.set(it.id, `${posGrupo.get(k) ?? 0}.${n}`);
  }
  const hijos = new Map<string, number>();
  for (const s of elementos.filter((e) => e.parentId).sort(porOrden)) {
    const base = out.get(s.parentId!);
    if (!base) continue;
    const n = (hijos.get(s.parentId!) ?? 0) + 1;
    hijos.set(s.parentId!, n);
    out.set(s.id, `${base}.${n}`);
  }
  return out;
}
