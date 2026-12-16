"use client";

// Popup «Iniciativa» del tablero de un proyecto (pedido 2026-12-10): todo lo de la iniciativa de la que nació (tableros.desde_iniciativa),
// de solo lectura, como se ve en Gestión de Iniciativas. Pestañas: Datos (todas sus columnas, con lo que calcula la app y sus espejos) ·
// Bitácora · Historial. Los datos los da GET /api/tableros/tableros/[id]/iniciativa; la bitácora y el historial, las rutas del tablero de
// Iniciativas (las mismas reglas: quien no ve la iniciativa en Gestión de Iniciativas tampoco la ve aquí).

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { ErrorBox } from "@/components/ui";
import { calcularTablero, valorDeCelda, type PersonaCalc, type TableroLigado } from "../../dominio/calculos";
import { columnasDe, type Columna, type Elemento, type Grupo } from "../../dominio/tablero";
import { statusDe } from "../../dominio/barra-timeline";
import type { EntornoCelda, PersonaCorta } from "../celdas";
import type { ArchivoCelda } from "../celdas/comun";
import { Boton, enviar, useCarga } from "../comun";
import DetalleCampos from "./DetalleCampos";
import Bitacora from "./Bitacora";
import { Historial } from "./ElementoPanel";

interface DatosIniciativa {
  tableroId: string;
  iniId: string;
  elemento: Elemento;
  grupo: Grupo | null;
  columnas: Columna[];
  personas: (PersonaCorta & PersonaCalc)[];
  ligados: Record<string, TableroLigado>;
  archivos: ArchivoCelda[];
  comentarios: number;
  valoresApp: Record<string, Record<string, unknown>>;
}

type Pestana = "datos" | "bitacora" | "historial";

const sinPermiso = () => Promise.reject(new Error("Desde el proyecto la iniciativa es de solo lectura: cámbiala en Gestión de Iniciativas."));

export default function IniciativaModal({ tableroId, iniId, onCerrar }: { tableroId: string; iniId: string; onCerrar(): void }) {
  const { data, error } = useCarga<DatosIniciativa>(`/api/tableros/tableros/${tableroId}/iniciativa`);
  const [pestana, setPestana] = useState<Pestana>("datos");
  const [fallo, setFallo] = useState<string | null>(null);

  // Las columnas calculadas, los espejos (Sponsor de la Estrategia…) y las fórmulas, con el mismo código que la tabla.
  const calc = useMemo(() => data ? calcularTablero({ columnas: data.columnas, elementos: [data.elemento] }, {
    personas: new Map(data.personas.map((p) => [p.id, p])), ligados: data.ligados, archivos: data.archivos, valoresApp: data.valoresApp,
  }) : null, [data]);

  const entorno: EntornoCelda | null = data && calc ? {
    ligados: data.ligados,
    archivos: data.archivos,
    errores: calc.errores,
    subir: sinPermiso,
    borrarArchivo: sinPermiso,
    async descargar(archivoId) {
      setFallo(null);
      try {
        const { url } = await enviar<{ url: string }>(`/api/tableros/tableros/${data.tableroId}`, "POST", { op: "archivo.descargar", archivoId }, { actividad: "carga" });
        window.open(url, "_blank", "noopener");
      } catch (e) { setFallo(e instanceof Error ? e.message : "No se pudo descargar"); }
    },
  } : null;

  const e = data?.elemento;
  const status = data && e ? statusDe(data.columnas, e) : null;
  const nombreLigado = (id: string) => Object.values(data?.ligados ?? {}).flatMap((l) => l.elementos).find((x) => x.id === id)?.nombre;
  const pestanas: [Pestana, string][] = [["datos", "Datos"], ["bitacora", `Bitácora${data?.comentarios ? ` (${data.comentarios})` : ""}`], ["historial", "Historial"]];

  return (
    <Modal open onClose={onCerrar} width={860} label={`Iniciativa ${iniId}`}>
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Iniciativa de origen</div>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{iniId}{e ? ` · ${e.nombre || "(sin nombre)"}` : ""}</h2>
        {data && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[0.76rem]">
            {status && <span className="rounded-full px-2.5 py-0.5 font-semibold text-white" style={{ background: status.color }}>{status.texto}</span>}
            {data.grupo && (
              <span className="rounded-full border px-2.5 py-0.5 font-medium text-[var(--text-secondary)]" style={{ borderColor: data.grupo.color ?? "var(--border)" }}>
                {data.grupo.titulo}
              </span>
            )}
            <span className="text-[var(--text-muted)]">Solo lectura · se edita en Gestión de Iniciativas</span>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
        {error && <ErrorBox msg={error} />}
        {!data && !error && <div className="text-[0.82rem] text-[var(--text-muted)]">Cargando la iniciativa…</div>}
        {data && e && calc && entorno && (
          <>
            <div className="barra-pestanas flex w-fit rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Secciones de la iniciativa">
              {pestanas.map(([v, t]) => (
                <button key={v} type="button" role="tab" aria-selected={pestana === v} onClick={() => setPestana(v)}
                  className="rounded-md px-3 py-1 text-[0.8rem] font-bold"
                  style={pestana === v ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}>
                  {t}
                </button>
              ))}
            </div>
            {fallo && <ErrorBox msg={fallo} />}
            {pestana === "datos" && (
              <DetalleCampos
                columnas={columnasDe(data.columnas, "item", true)} elementoId={e.id} valorDe={(c) => valorDeCelda(calc, e, c)}
                personas={data.personas} entorno={entorno} editable={() => false} deMonday={() => false} onCambiar={() => {}}
              />
            )}
            {pestana === "bitacora" && (
              <Bitacora tableroId={data.tableroId} elementoId={e.id} puedeComentar={false} esAdmin={false} bloquearDeMonday onCambio={() => {}} />
            )}
            {pestana === "historial" && (
              <Historial tableroId={data.tableroId} elementoId={e.id} columnas={data.columnas} personas={data.personas} nombreElemento={nombreLigado} sinTope />
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <Boton primario onClick={onCerrar}>Cerrar</Boton>
      </div>
    </Modal>
  );
}
