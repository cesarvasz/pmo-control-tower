"use client";

// Vista pública de una prioridad (/prioridad/<nombre>): el MISMO tablero de /prioridades (components/prioridades/Tablero.tsx) con
// los datos que ya armó el servidor (lib/prioridadPublicaServidor.ts), solo esa prioridad. Todo es de lectura salvo los acuerdos:
// se registran y cierran sin sesión (/api/prioridad-publica/acuerdos, quedan como «Vista pública»). Se mantiene al día sola
// (vuelve a pedir la página al servidor) y «← Volver» regresa a la plataforma que la abrió.

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import CpmGantt from "@/components/prioridades/CpmGantt";
import { Acuerdos, ChipsProyectos, Marco, SinCronograma, trimestreDeMeta, VistaTablero } from "@/components/prioridades/Tablero";
import { horaGuatemala, type AcuerdosPublicos, type CpmPublico, type VistaPublica } from "@/lib/prioridadPublica";
import { conNumero, numeroPrioridad } from "@/lib/prioridades";
import type { Acuerdo, CierreAcuerdo, DatosAcuerdo } from "@/features/tableros/dominio/acuerdos";
import Esqueleto from "./Esqueleto";
import s from "./vistaPublica.module.css";

const API_ACUERDOS = "/api/prioridad-publica/acuerdos";

/** Guarda en la ruta pública (sin sesión: fetch directo, no authedFetch) y devuelve la lista al día de la prioridad y la nota de lo
 *  que pasó en el tablero del proyecto (2026-12-30: el acuerdo también es un item «Acuerdo» de su tablero). */
async function guardarAcuerdo(metodo: "POST" | "PATCH", cuerpo: Record<string, unknown>): Promise<{ acuerdos: Acuerdo[]; nota: string | null }> {
  let res: Response;
  try {
    res = await fetch(API_ACUERDOS, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new Error("Sin conexión: no se guardó. Intenta de nuevo.");
  }
  const datos = (await res.json().catch(() => ({}))) as { acuerdos?: Acuerdo[]; nota?: string | null; error?: string };
  if (!res.ok || !datos.acuerdos) throw new Error(datos.error || "No se pudo guardar. Intenta de nuevo.");
  return { acuerdos: datos.acuerdos, nota: datos.nota ?? null };
}

/** Cada cuánto se vuelve a pedir con la pestaña a la vista, y cuánto tiene que haber pasado para pedirla al volver a ella. */
const CADA_MS = 3 * 60_000;
const AL_VOLVER_MS = 60_000;

const sinSuscripcion = () => () => {};

/** AAAA-MM-DD → fecha local. */
const aFecha = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export default function VistaPublicaPrioridad({ vista, acuerdos: delServidor }: { vista: VistaPublica; acuerdos: AcuerdosPublicos }) {
  const router = useRouter();

  // Acuerdos: lo que devuelve cada guardado se pinta al momento; cuando la página se vuelve a pedir (Actualizar, cada 3 min) manda
  // lo de la base. (Ajuste de estado al cambiar la prop, como recomienda React: sin efecto.)
  const [base, setBase] = useState(delServidor.acuerdos);
  const [acuerdos, setAcuerdos] = useState(delServidor.acuerdos);
  if (delServidor.acuerdos !== base) {
    setBase(delServidor.acuerdos);
    setAcuerdos(delServidor.acuerdos);
  }
  const pintar = ({ acuerdos: lista, nota }: { acuerdos: Acuerdo[]; nota: string | null }) => {
    setAcuerdos(lista);
    return nota;
  };
  const agregarAcuerdo = async (d: DatosAcuerdo) => pintar(await guardarAcuerdo("POST", { prioridadId: vista.prioridad.id, ...d }));
  const cerrarAcuerdo = async (id: string, estado: CierreAcuerdo) => pintar(await guardarAcuerdo("PATCH", { id, estado }));
  // Los proyectos ligados: a cuyo tablero también va cada acuerdo (los PML no tienen tablero de proyecto).
  const proyectos = vista.ligados.filter((l) => l.tipo === "proyecto");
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

  // El tablero se dibuja SOLO en el navegador; el servidor manda el esqueleto. Así no hay HTML del servidor que React tenga que
  // casar con el suyo, y nada que toque la página antes de que React termine de cargar la rompe: el ajuste de tablas para
  // teléfono de toda la app (TablasMoviles), extensiones del navegador que marcan el formulario de acuerdos (correctores,
  // gestores de contraseñas, traductores). Los datos ya vienen con la página: se dibuja al instante al cargar.
  const enNavegador = useSyncExternalStore(sinSuscripcion, () => true, () => false);

  // El número de su proyecto delante del nombre (2026-12-31, como en /prioridades): «2701 - Simplificar Backoffice».
  const numero = numeroPrioridad(proyectos);
  const p = { ...vista.prioridad, nombre: conNumero(vista.prioridad.nombre, numero), corto: conNumero(vista.prioridad.corto || vista.prioridad.nombre, numero) };
  if (!enNavegador) return <Esqueleto titulo={p.nombre} anio={p.anio} />;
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
            <Acuerdos
              acuerdos={acuerdos} error={null} responsables={delServidor.responsables} proyectos={proyectos} puedeEditar
              hoyIso={vista.hoyIso} onAgregar={agregarAcuerdo} onCerrar={cerrarAcuerdo}
            />
          }
          cpm={<Cpm proyectos={vista.cpm} />}
        />
      </Marco>
    </main>
  );
}

/** El CPM del proyecto elegido (con varios proyectos ligados, se elige con chips), como en /prioridades. Sin el enlace «Ir a
 *  CPM»: ese abre la app, que pide sesión. */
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
