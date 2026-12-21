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

export type PeopleGroup = "sempre" | "rodizio" | "nenhum";

export interface PersonMonth {
  id: string;
  name: string;
  /** Um item por domingo COM chamada no período: true = presente. */
  history: boolean[];
  present: number;
  group: PeopleGroup;
  /** Um item por domingo com chamada: "P" presente, "A" ausente, null = ninguém marcou. */
  marks: ("P" | "A" | null)[];
  /** Domingos em que foi marcado ausente. */
  absent: number;
}

/**
 * Agrupa os membros pelo que foi marcado nas chamadas do período:
 * "sempre" = presente em todos os domingos com chamada; "rodizio" = em parte deles; "nenhum" = em nenhum.
 * Só considera domingos em que a chamada foi feita. Sem chamada no período, devolve null (não apurado).
 */
export function peopleByAttendance(members: Member[], sheets: Record<string, Marks>, sundays: string[]): { sundays: string[]; people: PersonMonth[] } | null {
  const done = sundays.filter((d) => sheets[d]);
  if (done.length === 0) return null;
  const people = members.map(({ id, name }) => {
    const marks = done.map((d) => { const v = sheets[d][id]; return v === "P" || v === "A" ? v : null; });
    const history = marks.map((m) => m === "P");
    const present = history.filter(Boolean).length;
    const absent = marks.filter((m) => m === "A").length;
    const group: PeopleGroup = present === done.length ? "sempre" : present === 0 ? "nenhum" : "rodizio";
    return { id, name, history, present, group, marks, absent };
  });
  return { sundays: done, people };
}
