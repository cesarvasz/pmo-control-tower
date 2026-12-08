"use client";

// /estrategia — El tablero de Estrategia (objetivos estratégicos a los que se ligan los proyectos), ya como parte de la app
// (antes solo en /tableros). Mismo patrón que /gestion-iniciativas: el menú y /roles deciden quién entra; adentro, las reglas
// del tablero deciden qué ve y qué edita cada rol.

import { Loader, ErrorBox } from "@/components/ui";
import { useCarga } from "@/features/tableros/ui/comun";
import TableroVista from "@/features/tableros/ui/tablero/TableroVista";

export default function EstrategiaPage() {
  const { data, error } = useCarga<{ id: string }>("/api/estrategia/tablero");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-2.5">
        <h1 className="text-lg font-bold text-[var(--text-primary)]">Estrategia</h1>
      </div>
      {error ? <ErrorBox msg={error} /> : !data ? <Loader /> : <TableroVista id={data.id} pagina />}
    </div>
  );
}
