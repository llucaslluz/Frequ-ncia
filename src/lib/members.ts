// Situação de cada membro a partir das chamadas por nome.
import type { Member, Marks } from "../../shared/types";

export type Mark = "P" | "A" | undefined;

export interface MemberRow {
  id: string;
  name: string;
  /** Situação no último domingo da lista. undefined = "não sei" (sem marcação). */
  status: Mark;
  /** Histórico do mais antigo ao mais recente. null = domingo sem chamada. */
  history: (Mark | null)[];
  /** Domingos seguidos sem vir, contando para trás a partir do último domingo. "Não sei" não conta. */
  absentStreak: number;
  present: number;
  marked: number;
}

export function memberRows(members: Member[], sheets: Record<string, Marks>, sundays: string[]): MemberRow[] {
  return members.map(({ id, name }) => {
    const history = sundays.map((d) => (sheets[d] ? sheets[d][id] : null));
    let absentStreak = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (h === null || h === undefined) continue;
      if (h === "A") absentStreak++;
      else break;
    }
    const last = history[history.length - 1];
    return {
      id,
      name,
      status: last === null ? undefined : last,
      history,
      absentStreak,
      present: history.filter((h) => h === "P").length,
      marked: history.filter((h) => h === "P" || h === "A").length,
    };
  });
}
