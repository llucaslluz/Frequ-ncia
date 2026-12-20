// Cálculos de indicadores. Funções puras, testadas em tests/metrics.test.ts.
// Regra de ouro: nunca inventar resultados. Sem dados suficientes => null ("Não apurado").

import { addDays, lastSunday, monthEnd, monthOf, sundaysBetween, sundaysInMonth } from "./dates";
import type { MeetingRecord, RegularitySummary, WardId } from "./types";

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

export function average(values: number[]): number | null {
  return values.length ? sum(values) / values.length : null;
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function pctChange(from: number | null, to: number | null): number | null {
  if (from === null || to === null || from === 0) return null;
  return ((to - from) / from) * 100;
}

export function inRange(records: MeetingRecord[], from: string, to: string, wardIds?: WardId[]): MeetingRecord[] {
  return records.filter(
    (r) => r.date >= from && r.date <= to && (!wardIds || wardIds.includes(r.wardId)),
  );
}

/** Soma por domingo (consolidando várias alas). */
export function totalsByDate(records: MeetingRecord[]): { date: string; attendance: number; baptisms: number; wards: number }[] {
  const map = new Map<string, { date: string; attendance: number; baptisms: number; wards: number }>();
  for (const r of records) {
    const cur = map.get(r.date) ?? { date: r.date, attendance: 0, baptisms: 0, wards: 0 };
    cur.attendance += r.attendance;
    cur.baptisms += r.baptisms;
    cur.wards += 1;
    map.set(r.date, cur);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface PeriodSummary {
  /** Soma de todas as presenças do período (presenças acumuladas). */
  totalPresences: number;
  /** Domingos com lançamento. */
  sundaysRecorded: number;
  /** Domingos existentes no período. */
  sundaysInPeriod: number;
  /** Média de presentes por domingo (média semanal). */
  weeklyAverage: number | null;
  baptisms: number;
  highest: { date: string; attendance: number } | null;
  lowest: { date: string; attendance: number } | null;
}

/**
 * Resumo de um período. Para várias alas, a média semanal é calculada sobre o total
 * da estaca em cada domingo, considerando apenas domingos em que TODAS as alas lançaram
 * (para não comparar domingos incompletos).
 */
export function summarizePeriod(records: MeetingRecord[], from: string, to: string, wardIds: WardId[]): PeriodSummary {
  const rs = inRange(records, from, to, wardIds);
  const byDate = totalsByDate(rs);
  const complete = byDate.filter((d) => d.wards === wardIds.length);
  const values = complete.map((d) => d.attendance);
  const sorted = [...complete].sort((a, b) => b.attendance - a.attendance);
  return {
    totalPresences: sum(rs.map((r) => r.attendance)),
    sundaysRecorded: complete.length,
    sundaysInPeriod: sundaysBetween(from, to).length,
    weeklyAverage: average(values),
    baptisms: sum(rs.map((r) => r.baptisms)),
    highest: sorted[0] ? { date: sorted[0].date, attendance: sorted[0].attendance } : null,
    lowest: sorted.length ? { date: sorted[sorted.length - 1].date, attendance: sorted[sorted.length - 1].attendance } : null,
  };
}

export interface MonthPoint {
  month: string;
  average: number | null;
  total: number;
  sundaysRecorded: number;
  sundaysInMonth: number;
  baptisms: number;
}

export function monthlySeries(records: MeetingRecord[], months: string[], wardIds: WardId[]): MonthPoint[] {
  return months.map((m) => {
    const s = summarizePeriod(records, `${m}-01`, monthEnd(m), wardIds);
    return {
      month: m,
      average: s.weeklyAverage,
      total: s.totalPresences,
      sundaysRecorded: s.sundaysRecorded,
      sundaysInMonth: sundaysInMonth(m).length,
      baptisms: s.baptisms,
    };
  });
}

export interface YearPoint {
  year: string;
  average: number | null;
  total: number;
  baptisms: number;
  sundaysRecorded: number;
}

export function yearlySeries(records: MeetingRecord[], years: string[], wardIds: WardId[]): YearPoint[] {
  return years.map((y) => {
    const s = summarizePeriod(records, `${y}-01-01`, `${y}-12-31`, wardIds);
    return { year: y, average: s.weeklyAverage, total: s.totalPresences, baptisms: s.baptisms, sundaysRecorded: s.sundaysRecorded };
  });
}

/** Média mensal = média das médias semanais de cada mês com lançamentos. */
export function monthlyAverageOf(points: MonthPoint[]): number | null {
  return average(points.filter((p) => p.average !== null).map((p) => p.average as number));
}

// ---------------------------------------------------------------- Regularidade

export interface RegularityStats {
  month: string;
  sundays: number;
  distinctPeople: number;
  /** Presenças acumuladas calculadas a partir das faixas (n domingos × pessoas). */
  presencesFromDistribution: number;
  /** byCount[n] = pessoas que vieram em exatamente n domingos. */
  byCount: { sundays: number; people: number; pct: number }[];
  allSundays: number;
  partial: number;
  pctAll: number;
  pctPartial: number;
}

export function regularityStats(s: RegularitySummary): RegularityStats | null {
  if (!s || s.distinctPeople <= 0 || s.sundays <= 0) return null;
  const byCount: RegularityStats["byCount"] = [];
  for (let n = s.sundays; n >= 1; n--) {
    const people = s.distribution[n] ?? 0;
    byCount.push({ sundays: n, people, pct: (people / s.distinctPeople) * 100 });
  }
  const allSundays = s.distribution[s.sundays] ?? 0;
  const partial = s.distinctPeople - allSundays;
  return {
    month: s.month,
    sundays: s.sundays,
    distinctPeople: s.distinctPeople,
    presencesFromDistribution: byCount.reduce((a, b) => a + b.sundays * b.people, 0),
    byCount,
    allSundays,
    partial,
    pctAll: (allSundays / s.distinctPeople) * 100,
    pctPartial: (partial / s.distinctPeople) * 100,
  };
}

/** Soma regularidades de várias alas no MESMO mês (pessoas de alas diferentes não se repetem). */
export function combineRegularity(list: RegularitySummary[]): RegularitySummary | null {
  if (!list.length) return null;
  const month = list[0].month;
  if (list.some((s) => s.month !== month)) return null;
  const distribution: Record<number, number> = {};
  for (const s of list) for (const [k, v] of Object.entries(s.distribution)) distribution[Number(k)] = (distribution[Number(k)] ?? 0) + v;
  return {
    wardId: list[0].wardId,
    month,
    sundays: list[0].sundays,
    distinctPeople: sum(list.map((s) => s.distinctPeople)),
    distribution,
    source: list.every((s) => s.source === "chamada") ? "chamada" : "manual",
    updatedAt: list.map((s) => s.updatedAt).sort().pop() ?? "",
    updatedBy: "",
  };
}

const fmtInt = (n: number) => Math.round(n).toLocaleString("pt-BR");
const fmtPct = (n: number) => `${Math.round(n)}%`;

/** Explicação em linguagem simples (exemplo obrigatório do enunciado). */
export function explainRegularity(stats: RegularityStats, monthTotal: number | null, weeklyAvg: number | null): string[] {
  const lines: string[] = [];
  if (monthTotal !== null && weeklyAvg !== null) {
    lines.push(
      `Somando os ${stats.sundays} domingos, foram ${fmtInt(monthTotal)} presenças. Isso dá uma média de ${fmtInt(weeklyAvg)} pessoas por domingo.`,
    );
  }
  lines.push(
    `Mas não foram sempre as mesmas pessoas: ao todo, ${fmtInt(stats.distinctPeople)} pessoas diferentes participaram pelo menos uma vez no mês.`,
  );
  for (const b of stats.byCount) {
    if (!b.people) continue;
    const quando =
      b.sundays === stats.sundays
        ? `de todos os ${stats.sundays} domingos`
        : b.sundays === 1
          ? "de apenas um domingo"
          : `de ${b.sundays} domingos`;
    lines.push(`${fmtInt(b.people)} pessoas participaram ${quando} (${fmtPct(b.pct)}).`);
  }
  lines.push(
    `Ou seja, ${fmtPct(stats.pctAll)} vieram em todos os domingos e ${fmtPct(stats.pctPartial)} tiveram participação variável.`,
  );
  if (monthTotal !== null && stats.presencesFromDistribution !== monthTotal) {
    lines.push(
      `Atenção: a apuração soma ${fmtInt(stats.presencesFromDistribution)} presenças, diferente das ${fmtInt(monthTotal)} lançadas. A diferença pode vir de visitantes não identificados ou de lançamentos a revisar.`,
    );
  }
  return lines;
}

// ---------------------------------------------------------------- Tendência

export interface Trend {
  /** Variação estimada ao longo de todo o período, em %. */
  changePct: number;
  label: "crescimento" | "redução" | "estabilidade";
}

/** Regressão linear simples sobre a série; exige ao menos 3 pontos. */
export function trend(values: (number | null)[], threshold = 3): Trend | null {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 3) return null;
  const n = pts.length;
  const mx = sum(pts.map((p) => p[0])) / n;
  const my = sum(pts.map((p) => p[1])) / n;
  if (my === 0) return null;
  let num = 0;
  let den = 0;
  for (const [x, y] of pts) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  const slope = den ? num / den : 0;
  const span = pts[n - 1][0] - pts[0][0];
  const changePct = ((slope * span) / my) * 100;
  const label = changePct > threshold ? "crescimento" : changePct < -threshold ? "redução" : "estabilidade";
  return { changePct, label };
}

// ---------------------------------------------------------------- Comparação

export interface PeriodComparison {
  a: PeriodSummary;
  b: PeriodSummary;
  averageDiff: number | null;
  averagePct: number | null;
}

export function comparePeriods(
  records: MeetingRecord[],
  a: { from: string; to: string },
  b: { from: string; to: string },
  wardIds: WardId[],
): PeriodComparison {
  const sa = summarizePeriod(records, a.from, a.to, wardIds);
  const sb = summarizePeriod(records, b.from, b.to, wardIds);
  return {
    a: sa,
    b: sb,
    averageDiff: sa.weeklyAverage !== null && sb.weeklyAverage !== null ? sb.weeklyAverage - sa.weeklyAverage : null,
    averagePct: pctChange(sa.weeklyAverage, sb.weeklyAverage),
  };
}

// ---------------------------------------------------------------- Alertas

export interface PendingAlert {
  type: "pendente";
  wardId: WardId;
  dates: string[];
}

export interface DropAlert {
  type: "queda";
  wardId: WardId;
  recentAverage: number;
  previousAverage: number;
  pct: number;
}

/** Domingos das últimas `weeks` semanas (incluindo hoje, se for domingo) sem lançamento. */
export function pendingSundays(records: MeetingRecord[], wardId: WardId, today: string, weeks = 8): string[] {
  const end = lastSunday(today);
  const start = addDays(end, -7 * (weeks - 1));
  const have = new Set(records.filter((r) => r.wardId === wardId).map((r) => r.date));
  return sundaysBetween(start, end).filter((d) => !have.has(d)).reverse();
}

/**
 * Alerta de redução: média dos 4 últimos domingos lançados (dentro das últimas 8 semanas)
 * comparada à média dos 8 domingos anteriores. Dispara com queda igual ou maior que `threshold` %.
 */
export function dropAlert(records: MeetingRecord[], wardId: WardId, today: string, threshold = 10): DropAlert | null {
  const own = records
    .filter((r) => r.wardId === wardId && r.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));
  const limit = addDays(lastSunday(today), -7 * 8);
  const recent = own.filter((r) => r.date > limit).slice(0, 4);
  if (recent.length < 3) return null;
  const oldest = recent[recent.length - 1].date;
  const previous = own.filter((r) => r.date < oldest).slice(0, 8);
  if (previous.length < 4) return null;
  const ra = average(recent.map((r) => r.attendance)) as number;
  const pa = average(previous.map((r) => r.attendance)) as number;
  const pct = pctChange(pa, ra);
  if (pct === null || pct > -threshold) return null;
  return { type: "queda", wardId, recentAverage: ra, previousAverage: pa, pct };
}

/** Mês da data, útil para agrupar. */
export { monthOf };
