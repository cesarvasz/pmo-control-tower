// Esqueleto de la vista pública de una prioridad: la banda del tablero con el nombre y cajas que laten. Lo usan la carga
// (loading.tsx, mientras el servidor arma los datos) y la vista misma mientras el navegador la dibuja (ver VistaPublica.tsx).

import s from "./vistaPublica.module.css";

export default function Esqueleto({ titulo, anio }: { titulo: string; anio?: number }) {
  return (
    <main className={s.pagina} aria-busy="true">
      <div className={s.esqueleto}>
        <div className={s.esqBanda}>
          <div className={s.kicker}>PMO C807 · PRIORIDADES C807{anio ? ` ${anio}` : ""}</div>
          <h1>{titulo || "Cargando…"}</h1>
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
