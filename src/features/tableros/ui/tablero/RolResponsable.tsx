"use client";

// Junto al Responsable de un elemento de un proyecto: elegir un ROL (PM o CKU) en vez de una persona fija. El elemento queda marcado y su Responsable
// es quien tenga ese rol en la iniciativa del proyecto (ver dominio/roles-proyecto.ts); «Reasignar roles» (menú Administrar) lo actualiza si cambia.
// La banderita no cambia de texto (el nombre de un rol se confundiría con el de una persona): con rol se pinta de color y el menú marca con ✓ cuál está elegido.

import { useState } from "react";
import { anclaDe, Popover } from "../celdas/comun";
import { esRolProyecto, etiquetaRol, ROLES_PROYECTO } from "../../dominio/roles-proyecto";

export default function RolResponsable({ rol, editable, onElegir }: { rol: string | null; editable: boolean; onElegir(rol: string | null): void }) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  const marcado = esRolProyecto(rol) ? rol : null;
  if (!marcado && !editable) return null;
  const opcion = (clave: string | null, texto: string, detalle: string) => (
    <button
      key={clave ?? "ninguno"} type="button" role="menuitemradio" aria-checked={marcado === clave}
      onClick={() => { setAncla(null); if (marcado !== clave) onElegir(clave); }}
      className="block w-full rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
      style={marcado === clave ? { background: "var(--bg-accent-soft)" } : undefined}
    >
      <span className="block text-[0.82rem] font-semibold text-[var(--text-primary)]">{marcado === clave ? "✓ " : ""}{texto}</span>
      <span className="block text-[0.7rem] leading-snug text-[var(--text-muted)]">{detalle}</span>
    </button>
  );
  return (
    <>
      <button
        type="button" onClick={(e) => setAncla(anclaDe(e))} disabled={!editable}
        title={marcado ? `Responsable por rol: ${etiquetaRol(marcado)} (quien tenga ese rol en el proyecto). Clic para cambiarlo` : "Elegir un rol como responsable (PM, CKU…)"}
        aria-label={marcado ? `Responsable por rol ${etiquetaRol(marcado)}` : "Responsable por rol"} aria-haspopup="menu"
        className="mr-1 shrink-0 rounded px-1.5 py-0.5 text-[0.85rem] leading-none transition-colors enabled:hover:bg-[var(--bg-hover)] disabled:cursor-default"
        style={marcado ? { background: "var(--bg-accent-soft)", color: "var(--accent)" } : { color: "var(--text-muted)" }}
      >
        ⚑
      </button>
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAncla(null)} ancho={260}>
          <div role="menu" aria-label="Responsable por rol">
            {opcion(null, "Una persona", "Elige a la persona en la celda, como siempre")}
            {ROLES_PROYECTO.map((r) => opcion(r.clave, r.etiqueta, `Quien sea ${r.etiqueta} del proyecto (de su iniciativa)`))}
          </div>
        </Popover>
      )}
    </>
  );
}
