"use client";

// /tableros — los tableros propios de la app (dejar Monday). Está en el menú (registry.ts) para quien
// tiene la acción "tableros_ver" (el Admin siempre; a otros roles se les da desde /roles). Las pestañas
// salen del registro features/tableros/ui/pestanas.ts. Diseño: docs/tableros/diseno.md

import { useState } from "react";
import { useMe } from "@/context/PermissionsContext";
import { Loader } from "@/components/ui";
import { tieneAccionTableros } from "@/features/tableros/dominio/acciones";
import { PESTANAS } from "@/features/tableros/ui/pestanas";
import AvisoGoogle from "@/features/tableros/ui/iniciativas/AvisoGoogle";

export default function TablerosPage() {
  const { me } = useMe();
  const visibles = PESTANAS.filter((p) => tieneAccionTableros(me?.permissions, p.accion));
  const [tab, setTab] = useState(visibles[0]?.clave ?? "");

  if (!me) return <Loader />;
  if (!tieneAccionTableros(me.permissions, "tableros_ver") || !visibles.length) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center">
        <div className="text-4xl opacity-30">🔒</div>
        <div className="text-lg font-semibold text-[var(--text-primary)]">Sin acceso</div>
        <div className="max-w-sm text-sm text-[var(--text-muted)]">No tienes acceso a Tableros. Pídele a un administrador que te lo habilite.</div>
      </div>
    );
  }

  const activa = visibles.find((p) => p.clave === tab) ?? visibles[0];

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-2.5">
        <h1 className="text-lg font-bold text-[var(--text-primary)]">Tableros</h1>
      </div>
      <AvisoGoogle />
      <p className="mb-5 text-[0.82rem] text-[var(--text-muted)]">
        Los tableros propios de la app, para dejar de depender de Monday.
      </p>

      <div className="mb-6 flex w-fit flex-wrap rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }} role="tablist">
        {visibles.map((p) => (
          <button
            key={p.clave}
            role="tab"
            aria-selected={activa.clave === p.clave}
            onClick={() => setTab(p.clave)}
            className="rounded-md px-3.5 py-1.5 text-[0.82rem] font-bold transition-colors"
            style={activa.clave === p.clave ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}
          >
            {p.etiqueta}
          </button>
        ))}
      </div>

      <activa.Componente key={activa.clave} />
    </div>
  );
}
