// Tipos compartilhados entre o aplicativo (navegador) e o servidor (Cloudflare Worker).

export type WardId = "jaragua" | "sao-domingos" | "vista-verde" | "freguesia-do-o" | "pirituba";

export type Role = "admin" | "stake" | "bishopric" | "clerk";

export interface Ward {
  id: WardId;
  name: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Ala do usuário. Obrigatória para bispado e secretaria; nula para administrador e presidência. */
  wardId: WardId | null;
}

/** Lançamento semanal de uma reunião dominical (somente números agregados). */
export interface MeetingRecord {
  id: string;
  wardId: WardId;
  /** Data do domingo no formato AAAA-MM-DD. */
  date: string;
  attendance: number;
  baptisms: number;
  notes: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
  /** Total da chamada por nome (presentes marcados + visitantes); null se não houve chamada. */
  nameCount?: number | null;
  /** Falso quando ainda não houve contagem: attendance repete o total por nome. */
  counted?: boolean;
  /** Verdadeiro enquanto o lançamento aguarda sincronização (modo offline). */
  pending?: boolean;
}

export interface MeetingInput {
  wardId: WardId;
  date: string;
  attendance: number;
  baptisms: number;
  notes?: string;
}

/**
 * Apuração de regularidade de um mês (dado agregado, previamente apurado).
 * distribution[n] = quantidade de pessoas que participaram de exatamente n domingos do mês.
 */
export interface RegularitySummary {
  wardId: WardId;
  /** Mês no formato AAAA-MM. */
  month: string;
  sundays: number;
  distinctPeople: number;
  distribution: Record<number, number>;
  source: "chamada" | "manual";
  updatedAt: string;
  updatedBy: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  userEmail: string;
  action: "criar" | "corrigir" | "excluir" | "apurar";
  wardId: WardId;
  date: string;
  before: string | null;
  after: string | null;
  reason: string;
}

/** Membro da ala (presença por nome). Visível só para bispado e secretaria da própria ala. */
export interface Member {
  id: string;
  name: string;
}

export type Mark = "P" | "A";
/** Marcações de um domingo: id do membro -> P/A. Ausência de chave = "não sei". */
export type Marks = Record<string, Mark>;

/** Quem estava presente mas não está na lista da ala. */
export type VisitorKind = "conhecendo" | "outra_estaca" | "outra_ala" | "outro";
export interface Visitor {
  name: string;
  kind: VisitorKind;
  /** Só para "outra_ala": ala de origem e membro na lista de lá. */
  homeWardId?: WardId;
  memberId?: string;
}
export const VISITOR_KINDS: { id: VisitorKind; label: string }[] = [
  { id: "conhecendo", label: "Conhecendo a igreja" },
  { id: "outra_estaca", label: "De outra estaca" },
  { id: "outra_ala", label: "De outra ala" },
  { id: "outro", label: "Outro" },
];
export const visitorKindLabel = (k: VisitorKind) => VISITOR_KINDS.find((x) => x.id === k)?.label ?? k;
