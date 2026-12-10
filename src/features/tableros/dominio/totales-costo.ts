// Totales de costo de un tablero (pedido 2026-12-10): el resumen de ARRIBA del tablero. Lógica PURA.
//   · Plan Cost  = suma del costo plan de los elementos + los costos de software (costos-software.ts).
//   · Final Cost = suma del costo de los elementos con sus fechas reales (Done › Nueva fecha límite › fin del CPM; lo abierto y vencido,
//                  hasta hoy) + los costos de software (decisión del usuario 2026-12-10: el software va en los dos).
//   · Sobrecosto = Final Cost − Plan Cost (el software está en los dos, así que es lo que pasan los elementos de su plan).
// Se suman solo los ITEMS: el de un item con subelementos ya es la suma de ellos (calculos.ts), así no se cuenta dos veces.
// Un elemento al que no se le pudo calcular el costo no suma (el botón de alertas avisa qué le falta).

import type { Cronograma } from "./costo-cronograma";
import { totalSoftware, type CostoSoftware } from "./costos-software";

export interface TotalesCosto {
  /** Costo plan de los elementos. */
  planElementos: number;
  /** Costo de los elementos con sus fechas reales. */
  finalElementos: number;
  /** Costos de software. */
  software: number;
  /** Plan Cost total = planElementos + software. */
  plan: number;
  /** Final Cost total = finalElementos + software. */
  final: number;
  /** Cuánto pasa el Final Cost del Plan Cost (0 si no pasa). */
  sobrecosto: number;
}

const aCentavos = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) : 0);

export function totalesDeCosto(
  elementos: { id: string; parentId: string | null }[], cronogramas: Map<string, Pick<Cronograma, "costoPlan" | "costo">>, software: Pick<CostoSoftware, "monto">[],
): TotalesCosto {
  let plan = 0;
  let final = 0;
  for (const e of elementos) {
    if (e.parentId) continue;
    const c = cronogramas.get(e.id);
    plan += aCentavos(c?.costoPlan);
    final += aCentavos(c?.costo);
  }
  const sw = Math.round(totalSoftware(software) * 100);
  return {
    planElementos: plan / 100, finalElementos: final / 100, software: sw / 100,
    plan: (plan + sw) / 100, final: (final + sw) / 100, sobrecosto: Math.max(0, final - plan) / 100,
  };
}
