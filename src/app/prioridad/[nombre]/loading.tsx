"use client";

// Mientras el servidor arma la vista pública de la prioridad: el esqueleto con el nombre del enlace, para que se vea al instante
// qué se está abriendo.

import { useParams } from "next/navigation";
import Esqueleto from "./Esqueleto";

function textoDe(crudo: string | undefined): string {
  if (!crudo) return "";
  try { return decodeURIComponent(crudo).replace(/-/g, " "); } catch { return crudo; }
}

export default function Cargando() {
  const { nombre } = useParams<{ nombre: string }>();
  return <Esqueleto titulo={textoDe(nombre)} />;
}
