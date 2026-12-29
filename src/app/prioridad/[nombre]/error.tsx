"use client";

// La vista pública no se pudo armar (la base o una fuente no respondió): un aviso claro y «Intentar de nuevo», nunca la pantalla
// de error genérica.

import { useEffect } from "react";
import s from "./vistaPublica.module.css";

export default function ErrorVista({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("[prioridad pública]", error); }, [error]);
  return (
    <main className={s.pagina}>
      <section className={s.aviso} role="alert">
        <div className={s.kicker}>PMO C807 · PRIORIDADES C807</div>
        <h1>No pudimos cargar esta prioridad</h1>
        <p>Puede ser algo momentáneo. Intenta de nuevo en unos segundos.</p>
        <button type="button" className={s.boton} onClick={reset}>↻ Intentar de nuevo</button>
      </section>
    </main>
  );
}
