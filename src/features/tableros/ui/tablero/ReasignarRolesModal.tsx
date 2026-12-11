"use client";

// «Reasignar roles»: los elementos marcados con un rol (PM, CKU) como responsable toman a la persona que HOY tiene ese rol en la iniciativa del proyecto.
// Primero muestra quién es cada uno y cuántos elementos cambian; después de confirmar, los cambia (queda en el historial de cada elemento).

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { ErrorBox, Loader } from "@/components/ui";
import { etiquetaRol, ROLES_PROYECTO, type PersonasPorRol, type RolProyecto } from "../../dominio/roles-proyecto";
import { Boton, enviar, Nota } from "../comun";

interface Revision { roles: PersonasPorRol; marcados: number; cambios: number; sinPersona: RolProyecto[]; aplicado: boolean }

export default function ReasignarRolesModal({ url, personas, onHecho, onCerrar }: {
  url: string; personas: { id: string; nombre: string }[]; onHecho(): void | Promise<void>; onCerrar(): void;
}) {
  const [estado, setEstado] = useState<{ data: Revision | null; error: string }>({ data: null, error: "" });
  const [aplicando, setAplicando] = useState(false);
  const [hecho, setHecho] = useState<Revision | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    enviar<Revision>(url, "POST", { op: "proyecto.roles" }, { actividad: "carga" }) // sin «aplicar» solo cuenta lo que cambiaría
      .then((data) => { if (vivo) setEstado({ data, error: "" }); })
      .catch((e) => { if (vivo) setEstado({ data: null, error: e instanceof Error ? e.message : "No se pudo revisar los roles" }); });
    return () => { vivo = false; };
  }, [url]);

  async function aplicar() {
    setAplicando(true); setFallo(null);
    try {
      setHecho(await enviar<Revision>(url, "POST", { op: "proyecto.roles", aplicar: true }));
      await onHecho();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
    } finally {
      setAplicando(false);
    }
  }

  const { data, error } = estado;
  const nombre = new Map(personas.map((p) => [p.id, p.nombre]));
  const quien = (ids: string[]) => (ids.length ? ids.map((id) => nombre.get(id) ?? "¿?").join(", ") : null);
  const plural = (n: number) => `${n} ${n === 1 ? "elemento" : "elementos"}`;

  return (
    <Modal open onClose={onCerrar} width={520} label="Reasignar roles">
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Reasignar roles</h2>
        {error && <ErrorBox msg={error} />}
        {!data && !error && <Loader />}
        {data && (
          <>
            <p className="text-[0.8rem] text-[var(--text-muted)]">
              Los elementos marcados con un rol como responsable toman a quien tiene ese rol hoy en la iniciativa del proyecto.
            </p>
            <ul className="flex flex-col gap-1 rounded-lg border px-3 py-2 text-[0.82rem]" style={{ borderColor: "var(--border-subtle)" }}>
              {ROLES_PROYECTO.map((r) => {
                const q = quien(data.roles[r.clave]);
                return (
                  <li key={r.clave} className="flex gap-2">
                    <strong className="w-12 shrink-0 text-[var(--text-primary)]">{r.etiqueta}</strong>
                    <span style={{ color: q ? "var(--text-secondary)" : "var(--warn)" }}>{q ?? "sin persona en la iniciativa"}</span>
                  </li>
                );
              })}
            </ul>
            {data.marcados === 0
              ? <Nota>Ningún elemento de este proyecto tiene un rol como responsable. Se marca con el botón junto al Responsable de cada elemento.</Nota>
              : hecho
                ? <Nota tono="ok">Listo: {plural(hecho.cambios)} {hecho.cambios === 1 ? "cambió" : "cambiaron"} de responsable.</Nota>
                : data.cambios === 0
                  ? <Nota tono="ok">Los {plural(data.marcados)} con rol ya tienen a la persona correcta.</Nota>
                  : <Nota>Cambian de responsable {plural(data.cambios)} (de {data.marcados} con rol).</Nota>}
            {data.sinPersona.length > 0 && (
              <Nota tono="mal">
                Sin persona para {data.sinPersona.map(etiquetaRol).join(" y ")}: esos elementos no cambian. Asígnalo en la iniciativa.
              </Nota>
            )}
          </>
        )}
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>{hecho || (data && data.cambios === 0) ? "Cerrar" : "Cancelar"}</Boton>
          {data && data.cambios > 0 && !hecho && (
            <Boton primario onClick={() => { void aplicar(); }} disabled={aplicando}>{aplicando ? "Reasignando…" : "Reasignar"}</Boton>
          )}
        </div>
      </div>
    </Modal>
  );
}
