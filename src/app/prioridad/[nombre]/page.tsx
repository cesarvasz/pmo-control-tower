// /prioridad/<nombre> — Vista PÚBLICA de una prioridad de Gerencia General (2026-12-29, decisión del usuario): otra plataforma
// enlaza cada prioridad por su nombre y se abre SIN sesión; solo los acuerdos se editan (registrar y cerrar, quedan como «Vista
// pública», ver /api/prioridad-publica/acuerdos). El nombre puede ser el corto o el completo, como venga
// escrito («Aduana», «air-sea», «Air & Sea», «Cuentas» → «Cuentas regionales»; reglas en lib/prioridadPublica.ts). ?anio=2027
// fija el año; sin él, el año en curso. Los datos los arma el servidor (lib/prioridadPublicaServidor.ts): los mismos números que
// /prioridades. Cualquiera con el enlace la ve: no se indexa en buscadores.

import type { Metadata } from "next";
import { cache } from "react";
import { vistaPublicaDePrioridad } from "@/lib/prioridadPublicaServidor";
import type { ResultadoVistaPublica } from "@/lib/prioridadPublica";
import VistaPublicaPrioridad from "./VistaPublica";
import s from "./vistaPublica.module.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ nombre: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** El texto del enlace, decodificado (Next puede entregarlo aún con %20, %26…). */
function textoDe(crudo: string): string {
  try { return decodeURIComponent(crudo); } catch { return crudo; }
}

/** ?anio=2027 (cuatro dígitos); cualquier otra cosa = el año por defecto. */
function anioDe(valor: string | string[] | undefined): number | null {
  return typeof valor === "string" && /^\d{4}$/.test(valor) ? Number(valor) : null;
}

/** Una sola búsqueda por petición, aunque la pidan el título de la pestaña y la página. */
const resolver = cache((texto: string, anio: number | null) => vistaPublicaDePrioridad(texto, anio));

async function leer({ params, searchParams }: Props): Promise<ResultadoVistaPublica> {
  const [{ nombre }, sp] = await Promise.all([params, searchParams]);
  return resolver(textoDe(nombre), anioDe(sp.anio));
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const r = await leer(props);
  return {
    title: r.tipo === "ok" ? `${r.vista.prioridad.corto} · Prioridades C807 ${r.vista.prioridad.anio}` : "Prioridad no encontrada · PMO C807",
    robots: { index: false, follow: false },
  };
}

export default async function Page(props: Props) {
  const r = await leer(props);
  if (r.tipo === "ok") return <VistaPublicaPrioridad vista={r.vista} acuerdos={r.acuerdos} />;
  return <NoEncontrada r={r} />;
}

/** El enlace no nombra una sola prioridad: se dice por qué y se ofrecen las posibles (con su enlace correcto). */
function NoEncontrada({ r }: { r: Extract<ResultadoVistaPublica, { tipo: "no-encontrada" }> }) {
  const varias = r.motivo === "varias";
  return (
    <main className={s.pagina}>
      <section className={s.aviso}>
        <div className={s.kicker}>PMO C807 · PRIORIDADES C807{r.anio ? ` ${r.anio}` : ""}</div>
        <h1>{varias ? `«${r.texto}» coincide con varias prioridades` : r.motivo === "vacia" ? "Falta el nombre de la prioridad" : `No encontramos la prioridad «${r.texto}»`}</h1>
        <p>{varias ? "Elige cuál quieres ver:" : r.opciones.length ? "Estas son las prioridades disponibles:" : "Todavía no hay prioridades publicadas."}</p>
        {r.opciones.length > 0 && (
          <ul className={s.opciones}>
            {r.opciones.map((o) => (
              <li key={o.slug}>
                <a href={`/prioridad/${o.slug}`}><strong>{o.corto}</strong>{o.nombre !== o.corto && <span>{o.nombre}</span>}</a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
