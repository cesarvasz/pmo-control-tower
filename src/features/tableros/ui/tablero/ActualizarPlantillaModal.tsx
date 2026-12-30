"use client";

// «Actualizar a la plantilla»: un tablero creado desde una plantilla es una copia, y lo que cambie después en la plantilla no le llega solo.
// Este popup (opcional) muestra qué le falta respecto a la versión más reciente y, si se confirma, lo agrega (grupos, columnas, elementos, etiquetas
// nuevas de un Status o Lista, igualadas a la plantilla), acomoda las columnas en el orden de la plantilla y deja los pasos de los entregables que ya
// existen en el orden de su lista, con su Fase si no tenían (2026-12-30): no borra columnas, elementos ni pasos. La lógica de qué falta está en dominio/actualizar-desde-plantilla.ts.

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { ErrorBox, Loader } from "@/components/ui";
import type { RevisionPlantilla } from "../../datos/actualizar-plantilla";
import { rolColumna } from "../../dominio/roles";
import { Boton, enviar, Nota } from "../comun";

type Resumen = RevisionPlantilla["resumen"];

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function Lista({ titulo, lineas }: { titulo: string; lineas: string[] }) {
  if (!lineas.length) return null;
  return (
    <section className="mb-3">
      <h3 className="mb-0.5 text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{titulo}</h3>
      <ul className="list-disc pl-5 text-[0.82rem] text-[var(--text-secondary)]">{lineas.map((l, i) => <li key={i}>{l}</li>)}</ul>
    </section>
  );
}

/** Lo que el plan cambia en un tablero, por secciones (también lo usa «Actualizar los tableros» de Plantillas). */
export function seccionesResumen(r: Resumen, hecho: boolean): { titulo: string; lineas: string[] }[] {
  const lineasColumnas = r.columnas.map((c) => `${c.titulo}${c.nivel === "sub" ? " (subelementos)" : ""}`);
  const lineasRoles = r.roles.map((x) => `«${x.titulo}» queda con el rol ${rolColumna(x.rol)?.etiqueta ?? x.rol}`);
  const lineasRenombres = r.renombradas.map((x) => `«${x.de}» pasa a llamarse «${x.a}»${x.nivel === "sub" ? " (subelementos)" : ""}`);
  const lineasEtiquetas = r.etiquetas.flatMap((x) => {
    const donde = `${x.titulo}${x.nivel === "sub" ? " (subelementos)" : ""}`;
    return [
      ...x.renombradas.map((y) => `${donde}: «${y.de}» pasa a llamarse «${y.a}»`),
      ...x.ajustadas.map((y) => `${donde}: «${y}» cambia de color o categoría`),
      ...(x.agregadas.length ? [`${donde}: se agregan ${x.agregadas.map((y) => `«${y}»`).join(", ")}`] : []),
      ...x.fusionadas.map((y) => `${donde}: «${y.de}» está repetida: se junta con la de la plantilla (los elementos que la usan pasan a la otra)`),
      ...(x.quitadas.length ? [`${donde}: se quitan ${x.quitadas.map((y) => `«${y}»`).join(", ")} (ya no están en la plantilla y ningún elemento las usa)`] : []),
    ];
  });
  const lineasOrden = [
    ...(r.reordenadas.item ? [`Columnas de los elementos: ${plural(r.reordenadas.item, "cambia de lugar", "cambian de lugar")}`] : []),
    ...(r.reordenadas.sub ? [`Columnas de los subelementos: ${plural(r.reordenadas.sub, "cambia de lugar", "cambian de lugar")}`] : []),
  ];
  const elementos = [
    ...(r.items ? [`${plural(r.items, "elemento", "elementos")}${r.ejemplos.length ? `: ${r.ejemplos.join(", ")}${r.items > r.ejemplos.length ? "…" : ""}` : ""}`] : []),
    ...(r.subelementos ? [plural(r.subelementos, "subelemento", "subelementos")] : []),
  ];
  const lineasPasos = (r.pasos ?? []).map((x) => `${x.entregable}: ${[
    x.movidos ? plural(x.movidos, hecho ? "paso cambió de lugar" : "paso cambia de lugar", hecho ? "pasos cambiaron de lugar" : "pasos cambian de lugar") : null,
    x.conFase ? plural(x.conFase, hecho ? "paso recibió su Fase" : "paso recibe su Fase", hecho ? "pasos recibieron su Fase" : "pasos reciben su Fase") : null,
  ].filter(Boolean).join(" · ")}`);

  return [
    { titulo: hecho ? "Grupos agregados" : "Grupos nuevos", lineas: r.grupos },
    { titulo: "Grupos que cambian de nombre", lineas: (r.gruposRenombrados ?? []).map((x) => `«${x.de}» pasa a llamarse «${x.a}»`) },
    { titulo: hecho ? "Columnas agregadas" : "Columnas nuevas", lineas: lineasColumnas },
    { titulo: hecho ? "Etiquetas (Status y Listas)" : "Etiquetas de Status y Listas (quedan como en la plantilla)", lineas: lineasEtiquetas },
    { titulo: hecho ? "Orden de columnas" : "Orden de columnas (como en la plantilla)", lineas: lineasOrden },
    { titulo: "Columnas que cambian de nombre", lineas: lineasRenombres },
    { titulo: "Roles para las métricas", lineas: lineasRoles },
    { titulo: hecho ? "Elementos agregados" : "Elementos nuevos", lineas: elementos },
    { titulo: hecho ? "Pasos de los entregables" : "Pasos de los entregables (orden de la plantilla y su Fase si no tienen)", lineas: lineasPasos },
    { titulo: "Avisos (no se tocan)", lineas: r.avisos },
  ].filter((x) => x.lineas.length);
}

export default function ActualizarPlantillaModal({ url, onActualizado, onCerrar }: {
  url: string; onActualizado(): void | Promise<void>; onCerrar(): void;
}) {
  const [estado, setEstado] = useState<{ data: RevisionPlantilla | null; error: string }>({ data: null, error: "" });
  const [aplicando, setAplicando] = useState(false);
  const [hecho, setHecho] = useState<Resumen | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    enviar<RevisionPlantilla>(url, "POST", { op: "tablero.plantilla_revisar" }, { actividad: "carga" }) // solo revisa: no guarda nada
      .then((data) => { if (vivo) setEstado({ data, error: "" }); })
      .catch((e) => { if (vivo) setEstado({ data: null, error: e instanceof Error ? e.message : "No se pudo revisar la plantilla" }); });
    return () => { vivo = false; };
  }, [url]);

  async function aplicar() {
    setAplicando(true); setFallo(null);
    try {
      const r = await enviar<RevisionPlantilla>(url, "POST", { op: "tablero.plantilla_actualizar" });
      setHecho(r.resumen);
      await onActualizado();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
    } finally {
      setAplicando(false);
    }
  }

  const { data, error } = estado;
  const r = hecho ?? data?.resumen ?? null;
  const secciones = r ? seccionesResumen(r, !!hecho) : [];

  return (
    <Modal open onClose={onCerrar} width={620} label="Actualizar a la plantilla">
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Actualizar a la plantilla más reciente</h2>
        {error && <ErrorBox msg={error} />}
        {!data && !error && <Loader />}
        {data && r && (
          <>
            <p className="text-[0.8rem] text-[var(--text-muted)]">
              Plantilla: <strong className="text-[var(--text-secondary)]">{data.plantilla.nombre}</strong> (versión {data.plantilla.version}).
              Este tablero es una copia: los cambios que se hacen después en la plantilla no le llegan solos.
            </p>
            {hecho
              ? <Nota tono="ok">Listo: el tablero ya tiene lo que le faltaba de la plantilla.</Nota>
              : r.vacio
                ? <Nota tono="ok">El tablero ya está al día con la plantilla: no le falta nada.</Nota>
                : <Nota>Se va a <strong>agregar</strong> lo siguiente, igualar las etiquetas y acomodar las columnas y los pasos de los entregables como en la plantilla. Los elementos y sus valores no se borran: una etiqueta que algún elemento usa no se quita, y un paso solo recibe la Fase de la plantilla si no tiene ninguna.</Nota>}
            <div className="max-h-[50vh] overflow-y-auto">
              {secciones.map((x) => <Lista key={x.titulo} titulo={x.titulo} lineas={x.lineas} />)}
            </div>
            {!r.vacio && !hecho && (
              <p className="text-[0.72rem] text-[var(--text-muted)]">
                Lo que el equipo archivó a propósito no se vuelve a traer. Lo nuevo entra vacío (sin responsable ni fechas): complétalo después.
              </p>
            )}
          </>
        )}
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>{hecho || data?.resumen.vacio ? "Cerrar" : "Cancelar"}</Boton>
          {data && !data.resumen.vacio && !hecho && (
            <Boton primario onClick={aplicar} disabled={aplicando}>{aplicando ? "Actualizando…" : "Actualizar el tablero"}</Boton>
          )}
        </div>
      </div>
    </Modal>
  );
}
