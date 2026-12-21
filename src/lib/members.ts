// Situação de cada membro a partir das chamadas por nome.
import type { Member, Marks, WardId } from "../../shared/types";

/** "V" = foi à igreja em outra ala da estaca naquele domingo (marcado pela ala que o recebeu). */
export type Mark = "P" | "A" | "V" | undefined;
/** data -> id do membro -> alas onde esteve. */
export type Away = Record<string, Record<string, WardId[]>>;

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
  /** Alas onde esteve no último domingo da lista, quando foi em outra ala. */
  awayWards?: WardId[];
}

export function memberRows(members: Member[], sheets: Record<string, Marks>, sundays: string[], away: Away = {}): MemberRow[] {
  return members.map(({ id, name }) => {
    const history = sundays.map((d): Mark | null => {
      const m = sheets[d]?.[id];
      if (m !== "P" && away[d]?.[id]) return "V";
      return sheets[d] ? m : null;
    });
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
      present: history.filter((h) => h === "P" || h === "V").length,
      marked: history.filter((h) => h === "P" || h === "A" || h === "V").length,
      awayWards: last === "V" ? away[sundays[sundays.length - 1]]?.[id] : undefined,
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
  /** Um item por domingo com chamada: "P" presente, "A" ausente, "V" em outra ala, null = ninguém marcou. */
  marks: ("P" | "A" | "V" | null)[];
  /** Domingos em que esteve em outra ala. */
  away: number;
  /** Domingos em que foi marcado ausente. */
  absent: number;
}

/**
 * Agrupa os membros pelo que foi marcado nas chamadas do período:
 * "sempre" = presente (na ala ou em outra ala da estaca) em todos os domingos com chamada; "rodizio" = em parte deles; "nenhum" = em nenhum.
 * Só considera domingos em que a chamada foi feita. Sem chamada no período, devolve null (não apurado).
 */
export function peopleByAttendance(members: Member[], sheets: Record<string, Marks>, sundays: string[], away: Away = {}): { sundays: string[]; people: PersonMonth[] } | null {
  const done = sundays.filter((d) => sheets[d]);
  if (done.length === 0) return null;
  const people = members.map(({ id, name }) => {
    const marks = done.map((d) => { const v = sheets[d][id]; return v === "P" ? v : away[d]?.[id] ? "V" : v === "A" ? v : null; });
    // Quem foi em outra ala esteve na igreja: não conta como falta.
    const history = marks.map((m) => m === "P" || m === "V");
    const present = history.filter(Boolean).length;
    const absent = marks.filter((m) => m === "A").length;
    const group: PeopleGroup = present === done.length ? "sempre" : present === 0 ? "nenhum" : "rodizio";
    return { id, name, history, present, group, marks, absent, away: marks.filter((m) => m === "V").length };
  });
  return { sundays: done, people };
}
