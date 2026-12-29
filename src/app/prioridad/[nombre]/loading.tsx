"use client";

// Mientras el servidor arma la vista pública de la prioridad: la banda del tablero con el nombre del enlace y el esqueleto de las
// tarjetas, para que se vea al instante qué se está abriendo.

import { useParams } from "next/navigation";
import s from "./vistaPublica.module.css";

function textoDe(crudo: string | undefined): string {
  if (!crudo) return "";
  try { return decodeURIComponent(crudo).replace(/-/g, " "); } catch { return crudo; }
}

export default function Cargando() {
  const { nombre } = useParams<{ nombre: string }>();
  return (
    <main className={s.pagina} aria-busy="true">
      <div className={s.esqueleto}>
        <div className={s.esqBanda}>
          <div className={s.kicker}>PMO C807 · PRIORIDADES C807</div>
          <h1>{textoDe(nombre) || "Cargando…"}</h1>
        </div>
        <div className={s.esqFila}>
          {[0, 1, 2, 3, 4].map((k) => <div key={k} className={s.esqCaja} />)}
        </div>
        <div className={s.esqFila}>
          <div className={`${s.esqCaja} ${s.esqAlta}`} /><div className={`${s.esqCaja} ${s.esqAlta}`} />
        </div>
      </div>
    </main>
  );
}
