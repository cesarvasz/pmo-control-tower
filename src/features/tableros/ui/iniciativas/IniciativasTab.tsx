"use client";

// Pestaña «Iniciativas» de /tableros (antes la página /gestion-iniciativas, que ahora redirige aquí): el tablero oficial de
// Iniciativas en modo página — la lista agrupada, «+ Nueva iniciativa» y el pop-up (timeline, completar, agendar con Google).
// Adentro, las reglas del tablero deciden qué ve y qué edita cada rol (p. ej. un PM, solo las suyas, y las del PM de quien es
// backup). Métricas: siguen en /iniciativas.

import { Loader, ErrorBox } from "@/components/ui";
import { useCarga } from "../comun";
import TableroVista from "../tablero/TableroVista";
import BackupsPm from "./BackupsPm";

export default function IniciativasTab() {
  const { data, error } = useCarga<{ id: string }>("/api/iniciativas/tablero");

  return (
    <div>
      <div className="mb-3 flex justify-end"><BackupsPm /></div>
      {error ? <ErrorBox msg={error} /> : !data ? <Loader /> : <TableroVista id={data.id} pagina />}
    </div>
  );
}
