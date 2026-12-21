import type { AuditEntry, MeetingInput, MeetingRecord, Member, Marks, RegularitySummary, User, Visitor, WardId } from "../../shared/types";

export type Mode = "demo" | "prod";

export class DuplicateError extends Error {
  constructor(public existing: MeetingRecord) {
    super("Já existe um lançamento para esta ala neste domingo.");
  }
}
export class ConflictError extends Error {
  constructor() {
    super("Este lançamento foi alterado por outra pessoa. Atualize a tela e tente novamente.");
  }
}
export class PermissionError extends Error {
  constructor(msg = "Você não tem permissão para esta ação.") {
    super(msg);
  }
}
export class ValidationError extends Error {
  constructor(public errors: string[]) {
    super(errors.join(" "));
  }
}

export interface Snapshot {
  meetings: MeetingRecord[];
  regularity: RegularitySummary[];
}

/** Contrato comum aos ambientes de demonstração e de produção. */
export interface DataSource {
  mode: Mode;
  me(): Promise<User>;
  load(): Promise<Snapshot>;
  /** Cria (sem `expectedVersion`) ou corrige (com `expectedVersion`) um lançamento. */
  saveMeeting(input: MeetingInput, opts?: { expectedVersion?: number; reason?: string }): Promise<MeetingRecord>;
  deleteMeeting(id: string, reason: string): Promise<void>;
  saveRegularity(s: Omit<RegularitySummary, "updatedAt" | "updatedBy">): Promise<RegularitySummary>;
  audit(): Promise<AuditEntry[]>;
  /** Quantidade de alterações aguardando envio ao servidor (offline). */
  pendingCount(): number;
  sync(): Promise<{ sent: number; failed: number }>;

  // Presença por nome (somente bispado e secretaria da própria ala).
  members(wardId: WardId): Promise<Member[]>;
  addMembers(wardId: WardId, names: string[]): Promise<Member[]>;
  removeMember(id: string): Promise<void>;
  /** Quantos nomes há em cada ala que o usuário pode alimentar (sem os nomes). */
  memberCounts(): Promise<Partial<Record<WardId, number>>>;
  /** Apaga todos os nomes e chamadas por nome de uma ala. */
  clearMembers(wardId: WardId): Promise<number>;
  /** Chamadas salvas dos domingos pedidos: data -> marcações. Domingo sem chave = chamada não feita. */
  marks(wardId: WardId, dates: string[]): Promise<Record<string, Marks>>;
  saveMarks(wardId: WardId, date: string, marks: Marks): Promise<void>;
  /** Visitantes dos domingos pedidos: data -> lista. */
  visitors(wardId: WardId, dates: string[]): Promise<Record<string, Visitor[]>>;
  saveVisitors(wardId: WardId, date: string, list: Visitor[]): Promise<void>;
  /** Procura, nas OUTRAS alas, nomes que combinam com o texto (mínimo de 3 letras). */
  searchMembers(wardId: WardId, query: string): Promise<{ id: string; name: string; wardId: WardId }[]>;
  /** Membros DESTA ala marcados em outra ala: data -> id do membro -> alas onde esteve (pode ser mais de uma). */
  away(wardId: WardId, dates: string[]): Promise<Away>;
}
export type Away = Record<string, Record<string, WardId[]>>;
