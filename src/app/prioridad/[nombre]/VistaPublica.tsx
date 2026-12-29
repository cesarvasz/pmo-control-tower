"use client";

// Vista pública de una prioridad (/prioridad/<nombre>): el MISMO tablero de /prioridades (components/prioridades/Tablero.tsx) con
// los datos que ya armó el servidor (lib/prioridadPublicaServidor.ts), solo esa prioridad y solo lectura. Se mantiene al día sola
// (vuelve a pedir la página al servidor) y «← Volver» regresa a la plataforma que la abrió.

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import CpmGantt from "@/components/prioridades/CpmGantt";
import { Acuerdos, ChipsProyectos, Marco, SinCronograma, trimestreDeMeta, VistaTablero } from "@/components/prioridades/Tablero";
import { horaGuatemala, type CpmPublico, type VistaPublica } from "@/lib/prioridadPublica";
import s from "./vistaPublica.module.css";

/** Cada cuánto se vuelve a pedir con la pestaña a la vista, y cuánto tiene que haber pasado para pedirla al volver a ella. */
const CADA_MS = 3 * 60_000;
const AL_VOLVER_MS = 60_000;

const nada = async () => {};
const sinSuscripcion = () => () => {};

/** AAAA-MM-DD → fecha local. */
const aFecha = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export default function VistaPublicaPrioridad({ vista }: { vista: VistaPublica }) {
  const router = useRouter();
  const [actualizando, iniciar] = useTransition();
  const ultima = useRef(0);
  const actualizar = () => {
    ultima.current = Date.now();
    iniciar(() => router.refresh());
  };

  // Al día sola: cada 3 min mientras se ve, y al volver a la pestaña si pasó más de 1 min (en la reunión se pasa de una a otra).
  useEffect(() => {
    ultima.current = Date.now();
    const refrescar = () => { ultima.current = Date.now(); router.refresh(); };
    const t = window.setInterval(() => { if (document.visibilityState === "visible") refrescar(); }, CADA_MS);
    const alVolver = () => { if (document.visibilityState === "visible" && Date.now() - ultima.current > AL_VOLVER_MS) refrescar(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", alVolver); };
  }, [router]);

  // «← Volver»: no dentro de otra página (iframe; ahí navega la página de afuera). En la misma pestaña regresa; en una pestaña
  // nueva (la abrió un enlace) la cierra y el navegador vuelve a la plataforma.
  const enVentanaPropia = useSyncExternalStore(sinSuscripcion, () => window.self === window.top, () => false);
  const volver = () => {
    if (window.history.length > 1) window.history.back();
    else window.close();
  };

  const { prioridad: p } = vista;
  return (
    <main className={s.pagina}>
      <div className={s.barra}>
        {enVentanaPropia && <button type="button" className={s.boton} onClick={volver}>← Volver</button>}
        <span className={s.hora} title="Hora de Guatemala">Datos de las {horaGuatemala(vista.generadoAt)}</span>
        <button type="button" className={s.boton} onClick={actualizar} disabled={actualizando}>
          {actualizando ? "Actualizando…" : "↻ Actualizar"}
        </button>
      </div>

      <Marco
        anio={p.anio}
        titulo={p.nombre}
        pestanas={[p]}
        elegida={p.id}
        onElegir={() => {}}
        anios={[p.anio]}
        onAnio={() => {}}
      >
        <VistaTablero
          sponsor={vista.sponsor}
          pms={vista.pms}
          pmDeLoLigado={vista.pmDeLoLigado}
          salud={vista.salud}
          avance={vista.avance}
          resumen={vista.resumen}
          metas={vista.metas}
          anio={p.anio}
          trimestre={trimestreDeMeta(p.anio, aFecha(vista.hoyIso))}
          hitos={vista.hitos}
          riesgos={vista.riesgos}
          hoyIso={vista.hoyIso}
          acuerdos={
            <Acuerdos acuerdos={vista.acuerdos} error={null} responsables={[]} puedeEditar={false} hoyIso={vista.hoyIso} onAgregar={nada} onCerrar={nada} />
          }
          cpm={<Cpm proyectos={vista.cpm} />}
        />
      </Marco>
    </main>
  );
}

/** El CPM del proyecto elegido (con varios proyectos ligados, se elige con chips), como en /prioridades. Sin el enlace al Status
 *  Card: ese abre la app, que pide sesión. */
function Cpm({ proyectos }: { proyectos: CpmPublico[] }) {
  const [elegido, setElegido] = useState<string | null>(null);
  const e = proyectos.find((x) => x.id === elegido) ?? proyectos[0] ?? null;
  if (!e) return <SinCronograma />;
  return (
    <>
      <ChipsProyectos proyectos={proyectos} elegido={e.id} onElegir={setElegido} />
      <CpmGantt phases={e.phases} hoy={e.hoy} />
    </>
  );
}
