"use client";

// Reunión Diaria PMO — el informe de la reunión de cada mañana con los datos que ya tiene la app.
//  · Hoy: en vivo. Indicadores (iguales al Control Tower), prioridades y atascos (los del Radar de Atascos +
//    los agregados a mano). Quien tiene edit_reunion_diaria escribe (todo se guarda solo) y, al terminar,
//    «Cierra la reunión»: se guarda la foto del informe de ese día.
//  · Quien lo informa: quien tiene la semana en la rotación de Buenas noticias; con «Backups» se elige quién
//    lo cubre un día de la semana actual (se guarda por día).
//  · Días anteriores: la foto guardada al cerrar, de solo lectura, para volver a verla o imprimirla.
//  · Cada fila escrita a mano se «Completa» (sale de la lista desde hoy; los días anteriores la siguen mostrando)
//    o se «Elimina» (se borra del todo). La sección «Completados» se quitó el 2026-12-03.
//  · Atascos automáticos: no se completan ni se eliminan (salen solos); con «Editar» se escribe su Plan de Acción.
// Imprimir / PDF: como el Status Card, se monta una copia estática A4 vertical fuera de pantalla (HojaImpresionReunion) que es
// la única que se imprime, en UNA sola página (se reduce sola si hace falta: lib/reunionImpresion.ts), sin los controles.
// Toda la lógica está en lib/reunionDiaria.ts; lo que se escribe se guarda vía /api/reunion-diaria.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { authedFetch, type ActividadPeticion } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import { fmtDateWithWeekday, mondayOfWeek, parseYMD, today, ymd } from "@/lib/business";
import { asignacionDeSemana, BACKUPS_REUNION_DIARIA } from "@/lib/buenasNoticias";
import {
  armarInforme, boardDeAtascoAuto, diasDeLaSemana, fmtDiaMesAnio, opcionesDeEnlace, principalDe, quienInforma,
  type AtascoFila, type DatosPorTipo, type InformeReunion, type PlanesAtasco, type ReunionDia, type ReunionItem, type TipoItem,
} from "@/lib/reunionDiaria";
import { splitBoardName } from "@/lib/proj";
import { INK } from "@/lib/reportTheme";
import type { DashboardData } from "@/types";
import { ErrorBox, Loader } from "@/components/ui";
import Modal from "@/components/Modal";
import BuenasNoticias from "@/components/BuenasNoticias";
import { MejorarTexto } from "@/components/MejorarTexto";
import InformeReunionHoja, { type ReunionPrevia } from "@/components/reunion/InformeReunionHoja";
import FilaReunionModal from "@/components/reunion/FilaReunionModal";
import PlanAtascoModal from "@/components/reunion/PlanAtascoModal";
import HojaImpresionReunion from "@/components/reunion/HojaImpresionReunion";

interface Cerrada { fecha: string; cerradaAt: string | null; cerradaPor: string | null }
interface EstadoServidor {
  dia: ReunionDia | null; items: ReunionItem[]; cerradas: Cerrada[];
  /** Backups de «Quien lo informa» de la semana: { «YYYY-MM-DD»: nombre }. */
  backups: Record<string, string>;
  /** Planes de Acción escritos para los atascos automáticos: { boardId: plan }. */
  planesAtasco?: PlanesAtasco;
  puedeEditar: boolean;
}
/** Pausa al escribir las Buenas noticias antes de guardarlas. */
const ESPERA_GUARDAR_MS = 800;

export default function ReunionDiariaPage() {
  const { data, loading, error, refresh } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  // Mientras el dashboard carga (en frío tarda varios segundos), se adelanta lo que no depende de él.
  const esperandoDatos = loading && !data;
  useEffect(() => { if (esperandoDatos) adelantarCarga(); }, [esperandoDatos]);
  if (esperandoDatos) return <Loader />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;
  return <ReunionDiaria data={data} refresh={refresh} cargandoDatos={loading} />;
}

async function pedirDia(f: string, actividad?: ActividadPeticion): Promise<EstadoServidor> {
  const res = await authedFetch(`/api/reunion-diaria?fecha=${f}`, { actividad });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { error?: string }).error || `HTTP ${res.status}`);
  return j as EstadoServidor;
}

/** Los suplentes de la rotación de Buenas noticias (por semana). */
async function pedirSuplentes(actividad?: ActividadPeticion): Promise<Record<string, string>> {
  const res = await authedFetch("/api/buenas-noticias", { actividad });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { suplentes: Record<string, string> }).suplentes;
}

async function pedirRoiValor(): Promise<number> {
  const res = await authedFetch("/api/dashboard/confirmacion-roi");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { confirmacionBenefit: number }).confirmacionBenefit;
}

// Carga adelantada: el día de hoy y el ROI se piden en paralelo con el dashboard y el componente los toma
// (una sola vez) al montarse. Pasado ADELANTO_MS ya no se usan, para no mostrar algo viejo.
const ADELANTO_MS = 60_000;
let adelantoDia: { fecha: string; at: number; p: Promise<EstadoServidor> } | null = null;
let adelantoRoi: { at: number; p: Promise<number> } | null = null;

function adelantarCarga() {
  const fecha = ymd(today());
  const ahora = Date.now();
  if (!adelantoDia || adelantoDia.fecha !== fecha || ahora - adelantoDia.at > ADELANTO_MS) {
    const p = pedirDia(fecha); p.catch(() => {}); // si falla, el componente lo vuelve a pedir y muestra el error
    adelantoDia = { fecha, at: ahora, p };
  }
  if (!adelantoRoi || ahora - adelantoRoi.at > ADELANTO_MS) {
    const p = pedirRoiValor(); p.catch(() => {});
    adelantoRoi = { at: ahora, p };
  }
}

function tomarDia(fecha: string): Promise<EstadoServidor> {
  const a = adelantoDia;
  adelantoDia = null;
  return a && a.fecha === fecha && Date.now() - a.at <= ADELANTO_MS ? a.p.catch(() => pedirDia(fecha)) : pedirDia(fecha);
}

function tomarRoi(): Promise<number> {
  const a = adelantoRoi;
  adelantoRoi = null;
  return a && Date.now() - a.at <= ADELANTO_MS ? a.p.catch(() => pedirRoiValor()) : pedirRoiValor();
}

const horaDe = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" }) : "");

function ReunionDiaria({ data, refresh, cargandoDatos }: { data: DashboardData; refresh: () => Promise<void>; cargandoDatos: boolean }) {
  // Activa las reglas de impresión (globals.css) solo con esta página montada.
  useEffect(() => {
    document.documentElement.classList.add("print-reunion");
    return () => document.documentElement.classList.remove("print-reunion");
  }, []);

  const [hoy] = useState(() => today());
  const hoyStr = ymd(hoy);
  const [fecha, setFecha] = useState(hoyStr);
  const enVivo = fecha === hoyStr;

  const [srv, setSrv] = useState<EstadoServidor | null>(null);
  const [cerradas, setCerradas] = useState<Cerrada[]>([]);
  const [cargaErr, setCargaErr] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [accionErr, setAccionErr] = useState("");
  // Borrador de las Buenas noticias (se guarda solo, ver más abajo).
  const [bn, setBn] = useState("");
  const [modal, setModal] = useState<{ tipo: TipoItem; id: string | null } | null>(null);
  /** El atasco automático cuyo Plan de Acción se está escribiendo (copia de cuando se abrió). */
  const [planDe, setPlanDe] = useState<AtascoFila | null>(null);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [verFoto, setVerFoto] = useState(false);
  const [verBackups, setVerBackups] = useState(false);

  // ── Carga del día ──
  // `soloFilas`: tras guardar una fila no se pisa el borrador de Buenas noticias.
  const aplicar = useCallback((e: EstadoServidor, soloFilas: boolean) => {
    setSrv(e);
    setCerradas(e.cerradas);
    if (!soloFilas) setBn(e.dia?.buenasNoticias ?? "");
  }, []);
  const cargar = useCallback(async (f: string, soloFilas = false) => aplicar(await pedirDia(f), soloFilas), [aplicar]);
  useEffect(() => {
    let vivo = true;
    tomarDia(fecha)
      .then((e) => { if (vivo) aplicar(e, false); })
      .catch((e) => { if (vivo) setCargaErr(e instanceof Error ? e.message : "No se pudo cargar la reunión"); });
    return () => { vivo = false; };
  }, [fecha, aplicar]);
  const cambiarFecha = (f: string) => { setSrv(null); setCargaErr(""); setVerFoto(false); setFecha(f); };

  // ── Beneficio confirmado (ROI): fuente aparte y lenta, como en el Control Tower ──
  const [roi, setRoi] = useState<{ estado: "cargando" | "ok" | "error"; valor: number | null }>({ estado: "cargando", valor: null });
  const pedirRoi = useCallback((fresco: boolean) => {
    (fresco ? pedirRoiValor() : tomarRoi())
      .then((valor) => setRoi({ estado: "ok", valor }))
      .catch(() => setRoi({ estado: "error", valor: null }));
  }, []);
  useEffect(() => { pedirRoi(false); }, [pedirRoi]);
  const cargarRoi = () => { setRoi({ estado: "cargando", valor: null }); pedirRoi(true); };

  // ── Quien lo informa: el que tiene la semana en la rotación de Buenas noticias (con su suplente de la
  //    semana, si lo hay) o el backup de ese día ──
  const [suplentes, setSuplentes] = useState<Record<string, string>>({});
  useEffect(() => {
    pedirSuplentes().then(setSuplentes).catch(() => {});
  }, []);
  useRecargaEnVivo<Record<string, string>>({ url: "/api/buenas-noticias", cargar: () => pedirSuplentes("silenciosa"), aplicar: setSuplentes });
  const titular = asignacionDeSemana(mondayOfWeek(hoy), suplentes).asignado;
  const backups = useMemo(() => srv?.backups ?? {}, [srv]);
  const informaHoy = quienInforma(titular, backups[hoyStr] ?? "");

  // ── Informe en vivo (la parte pesada se memoiza aparte de lo que se teclea) ──
  const base = useMemo(() => (srv && enVivo ? armarInforme({
    data, confirmacionRoi: roi.valor, fecha, informa: "", buenasNoticias: "", items: srv.items, planesAtasco: srv.planesAtasco ?? {}, hoy,
  }) : null), [srv, enVivo, data, roi.valor, fecha, hoy]);
  const informeVivo: InformeReunion | null = base
    ? { ...base, informa: informaHoy.nombre, informaCubreA: informaHoy.cubreA, buenasNoticias: bn } : null;
  const foto = srv?.dia?.informe ?? null;
  const mostrado = enVivo && !verFoto ? informeVivo : foto;
  const piePagina = srv && (!enVivo || verFoto) && srv.dia?.cerradaAt
    ? `Reunión cerrada a las ${horaDe(srv.dia.cerradaAt)}${srv.dia.cerradaPor ? ` por ${srv.dia.cerradaPor}` : ""}.` : undefined;
  const editable = !!srv?.puedeEditar && enVivo && !verFoto;

  // ── Tendencia de los indicadores: contra la última reunión CERRADA anterior al día que se ve ──
  const fechaPrevia = useMemo(
    () => cerradas.filter((c) => c.cerradaAt && c.fecha < fecha).map((c) => c.fecha).sort().pop() ?? null,
    [cerradas, fecha],
  );
  const [previoCargado, setPrevioCargado] = useState<ReunionPrevia | null>(null);
  useEffect(() => {
    if (!fechaPrevia) return;
    let vivo = true;
    pedirDia(fechaPrevia)
      .then((e) => {
        const inf = e.dia?.informe;
        if (vivo) setPrevioCargado(inf ? { fecha: fechaPrevia, valores: Object.fromEntries(inf.indicadores.map((i) => [i.clave, i.actual])) } : null);
      })
      .catch(() => { if (vivo) setPrevioCargado(null); });
    return () => { vivo = false; };
  }, [fechaPrevia]);
  const previo = previoCargado && previoCargado.fecha === fechaPrevia ? previoCargado : null;

  const opciones = useMemo(() => opcionesDeEnlace(data), [data]);
  const proyectos = useMemo(() => [...new Set(data.projBoards.map((b) => splitBoardName(b.name).code || splitBoardName(b.name).name))].sort(), [data]);

  // ── Escritura ──
  const post = useCallback(async (body: Record<string, unknown>) => {
    const res = await authedFetch("/api/reunion-diaria", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((j as { error?: string }).error || `HTTP ${res.status}`);
    return j;
  }, []);

  const conAviso = async (fn: () => Promise<unknown>) => {
    setOcupado(true); setAccionErr("");
    try { await fn(); } catch (e) { setAccionErr(e instanceof Error ? e.message : "No se pudo guardar"); }
    setOcupado(false);
  };

  // Buenas noticias: se guardan solas tras una pausa al escribir (y al salir del campo). Un guardado a la vez,
  // para que un texto viejo no pise a uno nuevo.
  const [estadoBn, setEstadoBn] = useState<"" | "guardando" | "guardado" | "error">("");
  const bnCadena = useRef<Promise<void>>(Promise.resolve());
  const bnGuardado = srv?.dia?.buenasNoticias ?? "";
  const guardarBn = useCallback((texto: string) => {
    bnCadena.current = bnCadena.current.then(async () => {
      setEstadoBn("guardando");
      try {
        const r = (await post({ accion: "dia", fecha, buenasNoticias: texto })) as { dia: ReunionDia };
        setSrv((s) => (s ? { ...s, dia: r.dia } : s));
        setEstadoBn("guardado");
      } catch (e) {
        setAccionErr(e instanceof Error ? e.message : "No se pudieron guardar las Buenas noticias");
        setEstadoBn("error");
      }
    });
  }, [post, fecha]);
  useEffect(() => {
    if (!editable || bn === bnGuardado) return;
    const t = setTimeout(() => guardarBn(bn), ESPERA_GUARDAR_MS);
    return () => clearTimeout(t);
  }, [bn, bnGuardado, editable, guardarBn]);
  // En vivo: lo que otros agreguen o cambien en la reunión (filas, planes de acción, Buenas noticias, el cierre) se ve sin
  // recargar. Un borrador de Buenas noticias que todavía no se guardó no se pisa. Ver components/EnVivo.tsx.
  useRecargaEnVivo<EstadoServidor>({
    url: srv ? `/api/reunion-diaria?fecha=${fecha}` : null,
    cargar: () => pedirDia(fecha, "silenciosa"),
    aplicar: (e) => { aplicar(e, bn !== bnGuardado); setCargaErr(""); },
  });

  // Backup de «Quien lo informa» para un día ("" = lo quita: informa el titular de la semana).
  const guardarBackup = (dia: string, nombre: string) => void conAviso(async () => {
    const r = (await post({ accion: "dia", fecha: dia, informa: nombre === titular ? "" : nombre })) as { dia: ReunionDia };
    setSrv((s) => {
      if (!s) return s;
      const b = { ...s.backups };
      if (r.dia.informa) b[dia] = r.dia.informa; else delete b[dia];
      return { ...s, backups: b, dia: dia === fecha ? r.dia : s.dia };
    });
  });

  const accionFila = (body: Record<string, unknown>) => conAviso(async () => { await post(body); await cargar(fecha, true); });

  const itemDe = (id: string) => srv?.items.find((i) => i.id === id) ?? null;

  // Plan de Acción de un atasco automático: se guarda por proyecto y se refleja en la hoja sin recargar.
  const guardarPlanAtasco = useCallback(async (boardId: string, plan: string) => {
    const r = (await post({ accion: "plan-atasco", boardId, plan })) as { plan: string };
    setSrv((x) => {
      if (!x) return x;
      const planes = { ...(x.planesAtasco ?? {}) };
      if (r.plan) planes[boardId] = r.plan; else delete planes[boardId];
      return { ...x, planesAtasco: planes };
    });
  }, [post]);
  const boardPlan = planDe ? boardDeAtascoAuto(planDe.id) : null;

  const completar = (id: string) => void accionFila({ accion: "completar", id, completado: true });
  const eliminar = (id: string) => {
    const it = itemDe(id);
    if (!window.confirm(`¿Eliminar «${it ? principalDe(it) : ""}»?

Se borra del todo. Si ya se resolvió, mejor usa «✓ Completar». (Las fotos de reuniones ya cerradas no cambian.)`)) return;
    void accionFila({ accion: "eliminar", id });
  };

  const cerrarReunion = () => conAviso(async () => {
    if (!informeVivo) return;
    await post({ accion: "cerrar", fecha, informe: { ...informeVivo, generadoAt: new Date().toISOString() } });
    await cargar(fecha, true);
    setConfirmarCierre(false);
  });

  // ── Vista ──
  const opcionesFecha = [{ fecha: hoyStr, etiqueta: `Hoy · ${fmtDateWithWeekday(hoy)}` },
    ...cerradas.filter((c) => c.fecha !== hoyStr).map((c) => ({ fecha: c.fecha, etiqueta: fmtDateWithWeekday(parseYMD(c.fecha)) }))];
  const cierreHoy = enVivo ? srv?.dia : null;

  const estiloCampoHoja = { background: "#ffffff", color: INK, border: "1px solid #c9cbc6" } as const;

  return (
    <div>
      {/* Barra de controles (no se imprime) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold text-[var(--text-primary)]">Reunión Diaria</h1>
          <select
            value={fecha} onChange={(e) => cambiarFecha(e.target.value)}
            className="rounded-lg border px-2.5 py-1.5 text-[0.82rem] capitalize outline-none"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" }}
            aria-label="Día de la reunión"
          >
            {opcionesFecha.map((o) => <option key={o.fecha} value={o.fecha}>{o.etiqueta}</option>)}
          </select>
          {enVivo && cierreHoy?.cerradaAt && (
            <span className="rounded-full px-2.5 py-1 text-[0.72rem] font-bold" style={{ color: "var(--ok)", background: "var(--ok-bg)" }}
              title="Si cambias algo después, vuelve a cerrar la reunión para actualizar la foto del día">
              ✓ Cerrada {horaDe(cierreHoy.cerradaAt)}{cierreHoy.cerradaPor ? ` · ${cierreHoy.cerradaPor}` : ""}
            </span>
          )}
          {enVivo && foto && (
            <button onClick={() => setVerFoto((v) => !v)} className="rounded-lg border px-2.5 py-1.5 text-[0.78rem] font-semibold text-[var(--text-secondary)]" style={{ borderColor: "var(--border)" }}>
              {verFoto ? "Ver en vivo" : "Ver foto del cierre"}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Quién da las buenas noticias (y por eso informa la reunión) cada semana; un suplente cambia aquí mismo a
              quien informa. Hasta el 2026-12-30 estaba en la portada. */}
          <BuenasNoticias onCambio={setSuplentes} />
          {enVivo && (
            <button onClick={() => { void refresh(); cargarRoi(); }} disabled={cargandoDatos}
              className="rounded-lg border px-3 py-1.5 text-[0.78rem] font-semibold text-[var(--text-secondary)] disabled:opacity-60" style={{ borderColor: "var(--border)" }}
              title={`Datos al ${data.fetchedAt.toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" })}`}>
              {cargandoDatos ? "Actualizando…" : "↻ Actualizar datos"}
            </button>
          )}
          {editable && (
            <button onClick={() => setConfirmarCierre(true)} disabled={ocupado || !informeVivo || roi.estado === "cargando"}
              className="rounded-lg px-3 py-1.5 text-[0.78rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}
              title={roi.estado === "cargando" ? "Esperando el Beneficio confirmado (ROI)…" : "Guarda la foto del informe de hoy"}>
              {cierreHoy?.cerradaAt ? "Volver a cerrar" : "Cerrar reunión"}
            </button>
          )}
          <button onClick={() => window.print()} disabled={!mostrado}
            className="rounded-lg border px-3 py-1.5 text-[0.78rem] font-semibold text-[var(--text-secondary)] disabled:opacity-50" style={{ borderColor: "var(--border)" }}>
            🖨 Imprimir / PDF
          </button>
        </div>
      </div>

      {accionErr && <div className="mb-3 rounded-lg border px-3 py-2 text-[0.82rem] print:hidden" style={{ borderColor: "var(--bad)", color: "var(--bad)" }}>{accionErr}</div>}
      {enVivo && roi.estado === "error" && (
        <div className="mb-3 text-[0.78rem] text-[var(--text-muted)] print:hidden">
          El Beneficio confirmado (ROI) no está disponible ahora. <button onClick={cargarRoi} className="font-semibold underline">Reintentar</button>
        </div>
      )}

      {/* La hoja de pantalla no se imprime: lo que sale en el PDF es la copia A4 de HojaImpresionReunion. */}
      <div className="print:hidden">
      {cargaErr ? <ErrorBox msg={cargaErr} />
        : !srv ? <Loader />
        : !mostrado ? (
          <div className="rounded-xl border p-8 text-center text-[var(--text-muted)]" style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}>
            La reunión de este día no se cerró, así que no hay informe guardado.
          </div>
        ) : (
          <InformeReunionHoja
            informe={mostrado}
            pie={piePagina} previo={previo}
            edicion={editable ? {
              ocupado,
              informa: (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span style={{ color: INK, fontWeight: 600 }}>{informaHoy.nombre || "—"}</span>
                  {informaHoy.cubreA && <span style={{ color: "#6b7280", fontSize: 11 }}>(backup de {informaHoy.cubreA})</span>}
                  <button type="button" onClick={() => setVerBackups(true)}
                    className="rounded-md border px-2 py-0.5 text-[0.72rem] font-semibold"
                    style={{ borderColor: "#c9cbc6", color: "#2a78d6", background: "#ffffff" }}
                    title="Quién informa cada día de esta semana; elige un backup si alguien lo cubre un día">
                    Backups ▾
                  </button>
                </span>
              ),
              buenasNoticias: (
                <>
                  <textarea
                    value={bn} onChange={(e) => setBn(e.target.value)} onBlur={() => { if (bn !== bnGuardado) guardarBn(bn); }}
                    rows={3} maxLength={4000} placeholder="Logros, entregas, reconocimientos…"
                    className="w-full rounded-md px-2 py-1.5 text-[0.85rem] outline-none" style={estiloCampoHoja}
                    aria-label="Buenas noticias"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <MejorarTexto texto={bn} onTexto={setBn} tipo="buenas_noticias" />
                    <div className="text-right" style={{ fontSize: 10.5, color: estadoBn === "error" ? "#dc2626" : "#6b7280" }}>
                      {bn !== bnGuardado ? (estadoBn === "guardando" ? "Guardando…" : "Cambios sin guardar…")
                        : estadoBn === "error" ? "No se pudo guardar" : estadoBn === "guardado" ? "✓ Guardado" : "Se guarda solo"}
                    </div>
                  </div>
                </>
              ),
              onAgregar: (tipo) => setModal({ tipo, id: null }),
              onEditar: (tipo, id) => setModal({ tipo, id }),
              onCompletar: (_tipo, id) => completar(id),
              onEliminar: (_tipo, id) => eliminar(id),
              onMover: (id, direccion) => void accionFila({ accion: "mover", id, direccion }),
              onEditarPlanAtasco: (id) => setPlanDe(informeVivo?.atascos.find((a) => a.id === id) ?? null),
            } : undefined}
          />
        )}
      </div>
      {mostrado && srv && <HojaImpresionReunion informe={mostrado} pie={piePagina} previo={previo} />}

      {enVivo && srv && !srv.puedeEditar && (
        <div className="mt-3 text-center text-[0.75rem] text-[var(--text-muted)] print:hidden">
          Solo lectura: para escribir en la reunión se necesita el permiso «Editar la Reunión Diaria».
        </div>
      )}

      {modal && (
        <FilaReunionModal
          tipo={modal.tipo}
          id={modal.id}
          inicial={modal.id ? ((itemDe(modal.id)?.datos ?? null) as DatosPorTipo[TipoItem] | null) : null}
          opcionesEnlace={opciones}
          proyectos={proyectos}
          onGuardar={async (datos, id) => {
            const r = (await post(id ? { accion: "editar", id, datos } : { accion: "crear", tipo: modal.tipo, datos })) as { item: ReunionItem };
            return r.item.id;
          }}
          onClose={() => {
            setModal(null);
            cargar(fecha, true).catch((e) => setAccionErr(e instanceof Error ? e.message : "No se pudo recargar la reunión"));
          }}
        />
      )}

      {planDe && boardPlan && (
        <PlanAtascoModal
          atasco={planDe}
          inicial={srv?.planesAtasco?.[boardPlan] ?? ""}
          onGuardar={(plan) => guardarPlanAtasco(boardPlan, plan)}
          onClose={() => setPlanDe(null)}
        />
      )}

      {verBackups && (
        <Modal open onClose={() => setVerBackups(false)} width={520} label="Quien lo informa">
          <div className="flex items-start justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
            <div>
              <div className="text-[1rem] font-bold text-[var(--text-primary)]">Quien lo informa · semana del {fmtDiaMesAnio(mondayOfWeek(hoy))}</div>
              <div className="mt-0.5 text-[0.78rem] text-[var(--text-muted)]">
                Esta semana le toca a <b className="text-[var(--text-secondary)]">{titular}</b> (rotación de Buenas noticias). Si alguien lo cubre un día, elígelo como backup.
              </div>
            </div>
            <button onClick={() => setVerBackups(false)} className="shrink-0 rounded-lg px-2 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Cerrar">✕</button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 py-4">
            {diasDeLaSemana(hoy).map((dd) => {
              const q = quienInforma(titular, backups[dd.fecha] ?? "");
              const pasado = dd.fecha < hoyStr;
              const esHoy = dd.fecha === hoyStr;
              return (
                <div key={dd.fecha} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                  style={{ borderColor: "var(--border)", borderLeft: `3px solid ${esHoy ? "var(--ok)" : q.cubreA ? "var(--warn)" : "var(--border)"}`, opacity: pasado ? 0.6 : 1 }}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[0.85rem] font-semibold capitalize text-[var(--text-primary)]">{fmtDateWithWeekday(dd.dia)}</span>
                      {esHoy && <span className="rounded-full px-1.5 py-0.5 text-[0.62rem] font-bold uppercase leading-none" style={{ color: "var(--ok)", background: "var(--ok-bg)" }}>Hoy</span>}
                      {dd.asueto && <span className="rounded-full px-1.5 py-0.5 text-[0.62rem] font-bold uppercase leading-none" style={{ color: "var(--text-muted)", background: "var(--bg-hover)" }}>Asueto</span>}
                    </div>
                    <div className="text-[0.85rem] text-[var(--text-secondary)]">
                      {q.nombre}
                      {q.cubreA && <span className="ml-1.5 text-[0.75rem] text-[var(--text-muted)]">(backup de {q.cubreA})</span>}
                    </div>
                  </div>
                  {srv?.puedeEditar && !pasado && (
                    <select
                      value={q.nombre} disabled={ocupado}
                      onChange={(e) => guardarBackup(dd.fecha, e.target.value)}
                      className="shrink-0 rounded-lg border px-2 py-1 text-[0.8rem] outline-none disabled:opacity-50"
                      style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" }}
                      aria-label={`Quién informa el ${fmtDateWithWeekday(dd.dia)}`}
                    >
                      <option value={titular}>{titular} (le toca)</option>
                      {BACKUPS_REUNION_DIARIA.filter((n) => n !== titular).map((n) => <option key={n} value={n}>{n} · backup</option>)}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
          <div className="border-t px-6 py-3 text-[0.72rem] text-[var(--text-muted)]" style={{ borderColor: "var(--border)" }}>
            El backup solo cambia ese día; el resto de la semana sigue informando {titular}. Para cambiar a quien le toca toda la semana, usa «Buenas noticias» arriba en esta página.
            {accionErr && <div className="mt-1" style={{ color: "var(--bad)" }}>{accionErr}</div>}
          </div>
        </Modal>
      )}

      {confirmarCierre && (
        <Modal open onClose={() => setConfirmarCierre(false)} width={480} label="Cerrar reunión">
          <div className="border-b px-6 py-4 text-[1rem] font-bold text-[var(--text-primary)]" style={{ borderColor: "var(--border)" }}>
            {cierreHoy?.cerradaAt ? "Volver a cerrar la reunión" : "Cerrar la reunión de hoy"}
          </div>
          <div className="px-6 py-4 text-[0.88rem] text-[var(--text-secondary)]">
            Se guarda la foto del informe tal como se ve ahora (quién informa, indicadores, necesidades de ayuda y atascos) para
            volver a verlo o imprimirlo después desde el selector de días.
            {cierreHoy?.cerradaAt && <> La foto de las {horaDe(cierreHoy.cerradaAt)} se reemplaza.</>}
            {roi.estado === "error" && <div className="mt-2" style={{ color: "var(--warn)" }}>El Beneficio confirmado (ROI) no cargó: quedará como «—».</div>}
          </div>
          <div className="flex justify-end gap-2 border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
            <button onClick={() => setConfirmarCierre(false)} disabled={ocupado} className="rounded-lg border px-3 py-1.5 text-[0.82rem] font-semibold text-[var(--text-secondary)]" style={{ borderColor: "var(--border)" }}>Cancelar</button>
            <button onClick={cerrarReunion} disabled={ocupado} className="rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}>
              {ocupado ? "Guardando…" : "Cerrar reunión"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
