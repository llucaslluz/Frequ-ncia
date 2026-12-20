import type { RegularitySummary, WardId } from "./types";

/**
 * Apura a regularidade de um mês a partir de chamadas nominais.
 * `presence[pessoa]` = quantidade de domingos do mês em que a pessoa esteve presente.
 * Somente usado no ambiente de demonstração (produção recebe apenas o resultado agregado).
 */
export function regularityFromCounts(
  wardId: WardId,
  month: string,
  sundays: number,
  presenceCounts: number[],
  updatedBy: string,
  now = new Date().toISOString(),
): RegularitySummary {
  const distribution: Record<number, number> = {};
  for (let n = 1; n <= sundays; n++) distribution[n] = 0;
  let distinct = 0;
  for (const c of presenceCounts) {
    if (c <= 0) continue;
    distinct++;
    distribution[Math.min(c, sundays)]++;
  }
  return { wardId, month, sundays, distinctPeople: distinct, distribution, source: "chamada", updatedAt: now, updatedBy };
}

/**
 * Constrói uma chamada nominal (quem veio em cada domingo) que reproduz exatamente:
 * - `perSunday[i]` presentes no domingo i;
 * - `groups[n]` pessoas que vieram em exatamente n domingos.
 * Retorna, para cada pessoa, a lista de índices de domingos em que esteve presente,
 * ou null se as metas forem incompatíveis.
 */
export function buildAttendancePattern(perSunday: number[], groups: Record<number, number>): number[][] | null {
  const S = perSunday.length;
  const remaining = [...perSunday];
  const people: number[][] = [];
  const order = Object.keys(groups).map(Number).sort((a, b) => b - a);
  for (const n of order) {
    for (let p = 0; p < groups[n]; p++) {
      // Escolhe os n domingos com maior necessidade restante (desempate pelo índice).
      const idx = [...Array(S).keys()].sort((a, b) => remaining[b] - remaining[a] || a - b).slice(0, n);
      if (idx.some((i) => remaining[i] <= 0)) return null;
      idx.forEach((i) => remaining[i]--);
      people.push(idx.sort((a, b) => a - b));
    }
  }
  return remaining.every((r) => r === 0) ? people : null;
}

/** Exemplo obrigatório: 4 domingos com 120 presentes; 150 pessoas diferentes; 90/15/30/15. */
export const REQUIRED_EXAMPLE = {
  perSunday: [120, 120, 120, 120],
  groups: { 4: 90, 3: 15, 2: 30, 1: 15 } as Record<number, number>,
};
