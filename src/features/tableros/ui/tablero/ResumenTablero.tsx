"use client";

// Resumen del tablero (pedido 2026-12-10), a la derecha de la barra (Tabla/Gantt, + Grupo, buscar…), en la misma fila: el Plan Cost y el
// Final Cost totales del proyecto y el botón general de alertas. Desde el 2026-12-29 también la «Prioridad GG» del proyecto.
//   · Plan Cost = costo plan de los elementos + costos de software (el ✎ abre el popup para agregarlos). Reemplaza al botón «Presupuesto».
//   · Final Cost = costo de los elementos con sus fechas reales; en rojo si pasa del costo plan de los elementos.
//   · Alertas: una LUZ que se prende cuando hay alertas o faltan datos; si todo está bien, el botón queda apagado (gris, deshabilitado).
// Los números salen de dominio/totales-costo.ts.

import type { ReactNode } from "react";
import type { TotalesCosto } from "../../dominio/totales-costo";

export const dinero = (n: number) => `$${n.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Cifra compacta (cabe en la fila de la barra): el título arriba, el monto abajo; el desglose va en el tooltip. */
function Cifra({ titulo, valor, detalle, rojo, accion }: { titulo: string; valor: string; detalle: string; rojo?: boolean; accion?: ReactNode }) {
  return (
    <div
      title={detalle} className="flex items-center gap-1.5 rounded-lg border px-3 py-0.5"
      style={{ borderColor: rojo ? "var(--bad)" : "var(--border)", background: "var(--bg-surface)" }}
    >
      <div className="leading-tight">
        <div className="text-[0.6rem] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{titulo}</div>
        <div className="text-[0.92rem] font-bold tabular-nums" style={{ color: rojo ? "var(--bad)" : "var(--text-primary)" }}>{valor}</div>
      </div>
      {accion}
      <span className="sr-only">{detalle}</span>
    </div>
  );
}

export interface ResumenCostos {
  totales: TotalesCosto;
  /** Títulos de las columnas de costo del tablero (los de la plantilla), para nombrar las cifras igual. */
  tituloPlan: string;
  tituloFinal: string;
  /** null = no puede editar los costos de software. */
  onEditarSoftware: (() => void) | null;
}

export interface ResumenAlertas {
  /** Alertas + elementos con datos faltantes + datos faltantes para las métricas. */
  cantidad: number;
  onAbrir(): void;
}

export interface ResumenIniciativa {
  /** Ini ID de la iniciativa de la que nació el proyecto (IN-186). */
  iniId: string;
  onAbrir(): void;
}

export interface ResumenInicio {
  /** Fecha de inicio del proyecto ya formateada para mostrar; null = todavía sin fecha. */
  texto: string | null;
  /** null = no puede cambiarla. */
  onAbrir: (() => void) | null;
}

export interface ResumenPrioridad {
  /** Las prioridades del proyecto ya listas para mostrar («Road · 2027»); [] = ninguna. */
  textos: string[];
  /** true = llegan por su iniciativa (no se cambian aquí). */
  porIniciativa: boolean;
  /** null = no puede cambiarla (no edita todo el tablero, o ya llega por su iniciativa). */
  onAbrir: (() => void) | null;
}

export default function ResumenTablero({ costos, alertas, iniciativa, inicio, prioridad }: {
  costos: ResumenCostos | null; alertas: ResumenAlertas | null;
  /** Botón para ver la iniciativa de origen (solo proyectos nacidos de una iniciativa). */
  iniciativa: ResumenIniciativa | null;
  /** Fecha de inicio del proyecto (todo tablero de proyecto; solo es un dato, no mueve el CPM). */
  inicio: ResumenInicio | null;
  /** «Prioridad GG» del proyecto (todo tablero de proyecto); undefined/null = no se muestra (o aún no carga). */
  prioridad?: ResumenPrioridad | null;
}) {
  if (!costos && !alertas && !iniciativa && !inicio && !prioridad) return null;
  const encendida = !!alertas && alertas.cantidad > 0;
  return (
    // En la MISMA fila de la barra (Tabla/Gantt, + Grupo, buscar…), empujado a la derecha: inicio, Plan Cost, Final Cost y el botón de alertas.
    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
      {prioridad && (
        <Cifra
          titulo="Prioridad GG" valor={prioridad.textos.length ? prioridad.textos.join(", ") : "Sin prioridad"}
          detalle={prioridad.textos.length
            ? (prioridad.porIniciativa ? "Llega a esta prioridad por su iniciativa (se cambia en el tablero Estrategia o en la iniciativa)" : "Prioridad ligada a mano en este tablero")
            : "El proyecto no está ligado a ninguna prioridad de Gerencia General: no sale en Prioridades C807"}
          accion={prioridad.onAbrir && (
            <button
              type="button" onClick={prioridad.onAbrir} title="Ligar el proyecto a una prioridad GG" aria-label="Ligar el proyecto a una prioridad GG"
              className="rounded px-1.5 text-[0.85rem] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
            >✎</button>
          )}
        />
      )}
      {inicio && (
        <Cifra
          titulo="Inicio del proyecto" valor={inicio.texto ?? "Sin fecha"} rojo={!inicio.texto}
          detalle={inicio.texto ? "Fecha en que arranca el proyecto (no cambia las fechas CPM)" : "El proyecto aún no tiene fecha de inicio"}
          accion={inicio.onAbrir && (
            <button
              type="button" onClick={inicio.onAbrir} title="Cambiar la fecha de inicio del proyecto" aria-label="Cambiar la fecha de inicio del proyecto"
              className="rounded px-1.5 text-[0.85rem] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
            >✎</button>
          )}
        />
      )}
      {costos && (
        <>
          <Cifra
            titulo={costos.tituloPlan} valor={dinero(costos.totales.plan)}
            detalle={`Elementos ${dinero(costos.totales.planElementos)} · Software ${dinero(costos.totales.software)}`}
            accion={costos.onEditarSoftware && (
              <button
                type="button" onClick={costos.onEditarSoftware} title="Agregar o editar costos de software (se suman al plan)" aria-label="Editar costos de software"
                className="rounded px-1.5 text-[0.85rem] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
              >✎</button>
            )}
          />
          <Cifra
            titulo={costos.tituloFinal} valor={dinero(costos.totales.final)} rojo={costos.totales.sobrecosto > 0}
            detalle={[
              `Elementos ${dinero(costos.totales.finalElementos)} · Software ${dinero(costos.totales.software)}`,
              costos.totales.sobrecosto > 0 ? `Sobrecosto ${dinero(costos.totales.sobrecosto)} sobre el plan` : "",
              "Fechas reales: Done › Nueva fecha › fin del CPM; lo abierto y vencido suma hasta hoy",
            ].filter(Boolean).join(" · ")}
          />
        </>
      )}
      {alertas && (
        <button
          type="button" onClick={alertas.onAbrir} disabled={!encendida}
          title={encendida ? "Hay alertas o faltan datos: clic para verlos" : "Todo en orden: no hay alertas ni datos faltantes"}
          aria-label={encendida ? `Alertas y datos faltantes: ${alertas.cantidad}` : "Sin alertas ni datos faltantes"}
          className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[0.76rem] font-semibold transition-colors disabled:cursor-not-allowed"
          style={encendida
            ? { borderColor: "var(--bad)", background: "var(--bad-bg)", color: "var(--bad)" }
            : { borderColor: "var(--border)", background: "var(--bg-surface)", color: "var(--text-muted)", opacity: 0.6 }}
        >
          <span
            aria-hidden className={`inline-block h-2 w-2 rounded-full ${encendida ? "animate-pulse" : ""}`}
            style={encendida ? { background: "var(--bad)", boxShadow: "0 0 0 2px var(--bad-bg), 0 0 8px var(--bad)" } : { background: "var(--text-muted)" }}
          />
          {encendida ? "Alertas" : "Sin alertas"}
          {encendida && (
            <span className="rounded-full px-1.5 text-[0.66rem] font-bold leading-[1.15rem] text-white" style={{ background: "var(--bad)" }}>{alertas.cantidad}</span>
          )}
        </button>
      )}
      {iniciativa && (
        <button
          type="button" onClick={iniciativa.onAbrir}
          title={`Ver la iniciativa ${iniciativa.iniId} de la que nació el proyecto: datos, bitácora e historial`}
          className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[0.76rem] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: "var(--border)", background: "var(--bg-surface)", color: "var(--accent)" }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <path d="M14 2v6h6M8 13h8M8 17h5" />
          </svg>
          Iniciativa {iniciativa.iniId}
        </button>
      )}
    </div>
  );
}
