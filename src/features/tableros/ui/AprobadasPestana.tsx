"use client";

// Pestaña «Aprobadas» de /tableros (antes en Calidad & Cumplimiento): las iniciativas aprobadas, donde un Admin elige la
// plantilla (y con ella la Clase) y se crea el proyecto. Lee las iniciativas del dashboard, como antes.

import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { ErrorBox, Loader } from "@/components/ui";
import AprobadasTab from "@/components/AprobadasTab";

export default function AprobadasPestana() {
  const { data, loading, error } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  if (error) return <ErrorBox msg={error} />;
  if (loading && !data) return <Loader />;
  if (!data) return null;
  return <AprobadasTab ini={data.ini} />;
}

/** Cuántas aprobadas esperan su Clase: el número que acompaña a la pestaña (avisa que hay trabajo pendiente). */
export function usePorClasificar(): number {
  const { data } = useData();
  return data ? data.ini.filter((i) => i.estado === "APROBADA" && !i.clase).length : 0;
}
