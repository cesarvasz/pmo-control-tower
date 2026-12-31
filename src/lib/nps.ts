// src/lib/nps.ts
// NPS de la encuesta PMO (Google Forms / Supabase). Funciones puras.

import { SURVEY_QUESTIONS } from "@/lib/survey";
import { CKU_ABIERTA_ID, CKU_SURVEY_QUESTIONS } from "@/lib/surveyCku";
import type { NpsData, NpsRecord, NpsResponse, SheetRow } from "@/types";

// Normaliza texto (sin acentos, minúsculas) para localizar columnas por pista.
const normCol = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Extrae el texto entre corchetes del encabezado Likert; si no hay, usa el completo.
const cleanQuestion = (key: string) => {
  const m = key.match(/\[(.+)\]/);
  return (m ? m[1] : key).trim();
};
// Escala Likert → porcentaje (20% por nivel). null si no es una respuesta Likert.
const likertPct = (value: string): number | null => {
  const v = normCol(value).trim();
  return v === "totalmente de acuerdo" ? 100
       : v === "de acuerdo" ? 80
       : v === "neutral" ? 60
       : v === "en desacuerdo" ? 40
       : v === "totalmente en desacuerdo" ? 20
       : null;
};

/**
 * NPS = (#promotores − #detractores) / total × 100.
 * Promotores = 9-10, Pasivos = 7-8, Detractores = 0-6.
 * Devuelve además cada respuesta estructurada (para el detalle).
 */
export function calcNps(rows: SheetRow[]): NpsData {
  let promoters = 0, passives = 0, detractors = 0, total = 0;
  const responses: NpsResponse[] = [];
  const qAgg = new Map<string, { sum: number; count: number }>(); // promedio por pregunta

  rows.forEach((row) => {
    // Filas con "X" en "Columna 5" se excluyen del cálculo.
    const col5Key = Object.keys(row).find((k) => /^columna\s*5$/i.test(k.trim()));
    if (col5Key && String(row[col5Key] ?? "").trim().toUpperCase() === "X") return;

    const keys = Object.keys(row);
    const scoreKey  = keys.find((k) => normCol(k).includes("recomiende"));
    const tsKey     = keys.find((k) => normCol(k).includes("marca temporal"));
    const mailKey   = keys.find((k) => normCol(k).includes("correo"));
    const reasonKey = keys.find((k) => normCol(k).includes("razon"));

    const scoreRaw = scoreKey ? row[scoreKey] : undefined;
    const score = typeof scoreRaw === "number" ? scoreRaw : parseFloat(String(scoreRaw));
    const validScore = Number.isFinite(score);

    let category: NpsResponse["category"] = null;
    if (validScore) {
      total++;
      category = score >= 9 ? "promoter" : score >= 7 ? "passive" : "detractor";
      if (category === "promoter") promoters++;
      else if (category === "passive") passives++;
      else detractors++;
    }

    const metaKeys = new Set([scoreKey, tsKey, mailKey, reasonKey].filter(Boolean) as string[]);
    const answers = keys
      .filter((k) => !metaKeys.has(k) && !/^columna\s*\d+$/i.test(k.trim()))
      .map((k) => ({ question: cleanQuestion(k), value: String(row[k] ?? "").trim() }))
      .filter((a) => a.value !== "");

    // Acumula el % Likert por pregunta (escala 20% por nivel).
    answers.forEach((a) => {
      const pct = likertPct(a.value);
      if (pct === null) return;
      const agg = qAgg.get(a.question) ?? { sum: 0, count: 0 };
      agg.sum += pct; agg.count++;
      qAgg.set(a.question, agg);
    });

    responses.push({
      timestamp: tsKey ? String(row[tsKey] ?? "") : "",
      email: mailKey ? String(row[mailKey] ?? "") : "",
      score: validScore ? score : null,
      category,
      reason: reasonKey ? String(row[reasonKey] ?? "") : "",
      answers,
    });
  });

  const nps = total > 0 ? Math.round(((promoters - detractors) / total) * 100) : null;
  const questions = [...qAgg.entries()].map(([question, { sum, count }]) => ({
    question, avg: Math.round(sum / count), count,
  }));
  const overallAvg = questions.length > 0
    ? Math.round(questions.reduce((s, q) => s + q.avg, 0) / questions.length)
    : null;

  return { nps, promoters, passives, detractors, total, responses, questions, overallAvg };
}

/**
 * NPS calculado desde las respuestas guardadas en Supabase (fuente única). MISMAS fórmulas
 * que `calcNps` (promotores 9-10, pasivos 7-8, detractores 0-6; Likert 20%/nivel).
 * - Excluye respuestas invalidadas (equivalente al flag "Columna 5 = X" del Sheet).
 * - Si se pasa `pm`, calcula el NPS personal de ese PM (filtra por PM).
 */
export function calcNpsFromRecords(records: NpsRecord[], pm?: string): NpsData {
  let promoters = 0, passives = 0, detractors = 0, total = 0;
  const responses: NpsResponse[] = [];
  const qAgg = new Map<string, { sum: number; count: number }>();

  for (const rec of records) {
    if (rec.invalidated) continue;                    // no cuenta en métricas
    // Encuesta enviada por un CKU: cuenta SOLO para ese CKU (pm = su nombre), nunca en
    // el NPS de PM, de proyecto ni global.
    if (rec.cku && rec.cku !== pm) continue;
    if (pm !== undefined && rec.pm !== pm) continue;   // NPS por PM

    const a = rec.answers ?? {};
    const scoreRaw = a["nps"];
    const score = typeof scoreRaw === "number" ? scoreRaw : parseFloat(String(scoreRaw));
    const validScore = Number.isFinite(score);

    let category: NpsResponse["category"] = null;
    if (validScore) {
      total++;
      category = score >= 9 ? "promoter" : score >= 7 ? "passive" : "detractor";
      if (category === "promoter") promoters++;
      else if (category === "passive") passives++;
      else detractors++;
    }

    // Dimensiones Likert (por id G1…H2), etiquetadas con el texto de la pregunta. La encuesta de un CKU tiene sus propias
    // preguntas (mismos códigos, otro texto) y su respuesta abierta va con otro id.
    const answers: { question: string; value: string }[] = [];
    for (const q of rec.ckuEncuesta ? CKU_SURVEY_QUESTIONS : SURVEY_QUESTIONS) {
      if (q.type !== "likert") continue;
      const value = String(a[q.id] ?? "").trim();
      if (!value) continue;
      answers.push({ question: q.label, value });
      const pct = likertPct(value);
      if (pct === null) continue;
      const agg = qAgg.get(q.label) ?? { sum: 0, count: 0 };
      agg.sum += pct; agg.count++;
      qAgg.set(q.label, agg);
    }

    responses.push({
      timestamp: rec.submittedAt,
      email: rec.respondentEmail,
      score: validScore ? score : null,
      category,
      reason: String(a[rec.ckuEncuesta ? CKU_ABIERTA_ID : "razon"] ?? ""),
      answers,
    });
  }

  const nps = total > 0 ? Math.round(((promoters - detractors) / total) * 100) : null;
  const questions = [...qAgg.entries()].map(([question, { sum, count }]) => ({
    question, avg: Math.round(sum / count), count,
  }));
  const overallAvg = questions.length > 0
    ? Math.round(questions.reduce((s, q) => s + q.avg, 0) / questions.length)
    : null;

  return { nps, promoters, passives, detractors, total, responses, questions, overallAvg };
}

/**
 * Ajustes manuales del NPS de un PM por MES (AAAA-MM → PM → NPS). Mientras dura ese mes, su NPS (en su Player, el KPI y la tarjeta
 * del PM en Control Tower) es este número en vez del de sus encuestas. Pedido del usuario 2026-12-31: «las notas NPS de David Guzmán
 * y Luis Aguilar se bajarán a 38 (PMO Táctica) para dejarlas igual que Daniela; por este mes será así». El NPS global y la página
 * Encuestas siguen con las encuestas tal cual.
 */
export const NPS_PM_AJUSTES: Record<string, Record<string, number>> = {
  "2026-12": { "David Guzmán": 38, "Luis Aguilar": 38 },
};

const mesDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** El NPS de un PM: el de sus encuestas, o el ajuste manual del mes en curso si lo tiene (ver NPS_PM_AJUSTES). */
export function npsDelPm(records: NpsRecord[], pm: string, ahora: Date = new Date()): NpsData {
  const n = calcNpsFromRecords(records, pm);
  const mes = mesDe(ahora);
  const fijo = NPS_PM_AJUSTES[mes]?.[pm];
  return fijo === undefined ? n : { ...n, nps: fijo, ajuste: { calculado: n.nps, mes } };
}

/** Rangos de clasificación del NPS — FUENTE ÚNICA de color/etiqueta (usados por
 *  npsCfg y por el pop-up de rangos, NpsRangesModal). Puramente descriptivos:
 *  YA NO determinan el logro del componente NPS del KPI — ver npsKpiLogro()
 *  abajo, que es continua y no por escalón. */
export const NPS_RANGES: { min: number; max: number; label: string; color: string }[] = [
  { min: -100, max: -1,  label: "PMO Riesgo",      color: "#c0392b" },
  { min: 0,    max: 29,  label: "PMO Soporte",     color: "#c9a227" },
  { min: 30,   max: 49,  label: "PMO Táctica",     color: "#ef6c00" },
  { min: 50,   max: 69,  label: "PMO Gobernanza",  color: "#2e7d32" },
  { min: 70,   max: 100, label: "PMO Estratégica", color: "#43a047" },
];

/** Clasificación del NPS (rango, color y etiqueta) — fuente única. */
export function npsCfg(nps: number | null): { color: string; label: string } | null {
  if (nps === null) return null;
  const r = NPS_RANGES.find((r) => nps >= r.min && nps <= r.max) ?? NPS_RANGES[NPS_RANGES.length - 1];
  return { color: r.color, label: r.label };
}

/**
 * Logro (0..1) del componente NPS del KPI — FUENTE ÚNICA, usada por npsLogro en
 * lib/kpi.ts y por el pop-up de rangos (NpsRangesModal). Ya no es por escalón:
 * NPS ≤ 0 → 0%; 0 < NPS ≤ 50 → proporcional (NPS/50); NPS > 50 → 100%.
 */
export function npsKpiLogro(nps: number | null): number {
  if (nps == null || nps <= 0) return 0;
  if (nps > 50) return 1;
  return nps / 50;
}
