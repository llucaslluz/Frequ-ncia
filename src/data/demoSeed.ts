// Geração dos dados FICTÍCIOS do ambiente de demonstração.
// Simula uma população por ala e, a partir dela, produz apenas números agregados
// (presentes por domingo e apuração mensal de regularidade), como seria em produção.

import { addDays, lastSunday, monthOf, sundaysBetween, sundaysInMonth } from "../../shared/dates";
import { buildAttendancePattern, regularityFromCounts, REQUIRED_EXAMPLE } from "../../shared/regularity";
import { retentionCutoff } from "../../shared/retention";
import type { AuditEntry, MeetingRecord, RegularitySummary, WardId } from "../../shared/types";
import { WARD_IDS } from "../../shared/wards";
import { fictitiousNames } from "./names";
import { mulberry32 } from "./prng";

export interface DemoState {
  version: 1;
  generatedFor: string;
  meetings: MeetingRecord[];
  regularity: RegularitySummary[];
  audit: AuditEntry[];
  /** Membros fictícios por ala (somente demonstração). O id é a posição; null = removido. */
  members: Record<WardId, (string | null)[]>;
  /** Chamadas nominais: chave "ala|data" -> { índice da pessoa: "P" | "A" }. */
  chamadas: Record<string, Record<number, "P" | "A">>;
  visitantes?: Record<string, import("../../shared/types").Visitor[]>;
}

/** Ala, mês e domingos do exemplo obrigatório (fevereiro de 2026 tem 4 domingos). */
export const EXAMPLE_WARD: WardId = "jaragua";
export const EXAMPLE_MONTH = "2026-02";

interface WardProfile {
  population: number;
  /** Variação da população ao longo do período (ex.: 0.15 = cresce 15%). */
  growth: number;
  seed: number;
}

const PROFILES: Record<WardId, WardProfile> = {
  jaragua: { population: 172, growth: 0, seed: 11 },
  "sao-domingos": { population: 135, growth: -0.08, seed: 23 },
  "vista-verde": { population: 160, growth: 0.02, seed: 37 },
  "freguesia-do-o": { population: 190, growth: 0.18, seed: 41 },
  pirituba: { population: 225, growth: 0.05, seed: 53 },
};

const DEMO_USER = "demonstracao@frequencia.app";

function seasonal(date: string): number {
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  if (m === 1) return 0.9; // férias
  if (m === 12 && d >= 24) return 0.88; // fim de ano
  if (m === 7) return 0.95;
  return 1;
}

export function generateDemo(today: string): DemoState {
  const end = lastSunday(today);
  const start = sundaysBetween(retentionCutoff(today), end)[0];
  const allSundays = sundaysBetween(start, end);
  const firstFullMonth = monthOf(addDays(start, 31)).slice(0, 7);
  const meetings: MeetingRecord[] = [];
  const regularity: RegularitySummary[] = [];
  const members = {} as Record<WardId, string[]>;
  const now = new Date().toISOString();
  const chamadas: DemoState["chamadas"] = {};
  /** Semanas recentes com chamada nominal fictícia (para a tela de membros). */
  const NOMINAL_WEEKS = 8;

  for (const wardId of WARD_IDS) {
    const prof = PROFILES[wardId];
    const rnd = mulberry32(prof.seed);
    const rndUnknown = mulberry32(prof.seed * 101);
    const maxPop = Math.round(prof.population * (1 + Math.max(prof.growth, 0)));
    const names = fictitiousNames(Math.max(maxPop, 160), prof.seed);
    members[wardId] = names;
    // Probabilidade de comparecimento de cada pessoa.
    const probs = names.map(() => {
      const r = rnd();
      if (r < 0.55) return 0.85 + rnd() * 0.13;
      if (r < 0.75) return 0.5 + rnd() * 0.3;
      return 0.1 + rnd() * 0.3;
    });
    const monthCounts = new Map<string, number[]>();
    allSundays.forEach((date, idx) => {
      const progress = idx / Math.max(allSundays.length - 1, 1);
      const pop = Math.round(prof.population * (1 + prof.growth * progress));
      const weeksToEnd = allSundays.length - 1 - idx;
      // Vista Verde: queda nas últimas semanas, para demonstrar o alerta de redução.
      const drop = wardId === "vista-verde" && weeksToEnd < 4 ? 0.78 : 1;
      const factor = seasonal(date) * drop;
      let present = 0;
      const month = monthOf(date);
      const counts = monthCounts.get(month) ?? new Array(names.length).fill(0);
      const nominal = idx >= allSundays.length - NOMINAL_WEEKS;
      const marks: Record<number, "P" | "A"> = {};
      for (let p = 0; p < pop; p++) {
        if (rnd() < probs[p] * factor) {
          present++;
          counts[p]++;
          if (nominal) marks[p] = "P";
        } else if (nominal && rndUnknown() > 0.06) {
          marks[p] = "A"; // ~6% dos ausentes ficam como "não sei"
        }
      }
      if (nominal) {
        for (let p = pop; p < names.length; p++) marks[p] = "A";
        chamadas[`${wardId}|${date}`] = marks;
      }
      monthCounts.set(month, counts);
      const b = rnd();
      const baptisms = b < 0.05 ? 1 : b < 0.065 ? 2 : 0;
      meetings.push({
        id: `${wardId}|${date}`,
        wardId,
        date,
        attendance: present,
        baptisms,
        notes: "",
        version: 1,
        updatedAt: now,
        updatedBy: DEMO_USER,
      });
    });
    // Apuração mensal de regularidade: somente meses completos a partir de 2025
    // (antes disso, "Não apurado", para demonstrar a ausência de dados).
    for (const [month, counts] of monthCounts) {
      const sundays = sundaysInMonth(month);
      if (month < "2025-01" || month < firstFullMonth) continue;
      if (sundays[sundays.length - 1] > end) continue; // mês ainda em andamento
      const r = regularityFromCounts(wardId, month, sundays.length, counts, DEMO_USER, now);
      r.source = "manual";
      regularity.push(r);
    }
  }

  // Lançamentos pendentes propositais (para demonstrar os alertas).
  const removeKeys = new Set([`sao-domingos|${end}`, `sao-domingos|${addDays(end, -7)}`, `pirituba|${end}`]);
  const kept = meetings.filter((m) => !removeKeys.has(m.id));
  for (const k of removeKeys) delete chamadas[k];

  // Exemplo obrigatório: Jaraguá, fevereiro de 2026, com chamada nominal fictícia.
  const exSundays = sundaysInMonth(EXAMPLE_MONTH);
  if (exSundays[exSundays.length - 1] <= end && exSundays[0] >= start) {
    const pattern = buildAttendancePattern(REQUIRED_EXAMPLE.perSunday, REQUIRED_EXAMPLE.groups)!;
    exSundays.forEach((date, si) => {
      const rec: Record<number, "P" | "A"> = {};
      members[EXAMPLE_WARD].forEach((_, person) => (rec[person] = pattern[person]?.includes(si) ? "P" : "A"));
      chamadas[`${EXAMPLE_WARD}|${date}`] = rec;
      const m = kept.find((x) => x.id === `${EXAMPLE_WARD}|${date}`);
      if (m) {
        m.attendance = REQUIRED_EXAMPLE.perSunday[si];
        m.baptisms = si === 2 ? 2 : 0;
        m.notes = "Exemplo do manual: 120 presentes";
      }
    });
    const counts = pattern.map((s) => s.length);
    const idx = regularity.findIndex((r) => r.wardId === EXAMPLE_WARD && r.month === EXAMPLE_MONTH);
    const summary = regularityFromCounts(EXAMPLE_WARD, EXAMPLE_MONTH, exSundays.length, counts, DEMO_USER, now);
    if (idx >= 0) regularity[idx] = summary;
    else regularity.push(summary);
  }

  return { version: 1, generatedFor: today, meetings: kept, regularity, audit: [], members, chamadas };
}
