// Ambiente de PRODUÇÃO: conversa com o Cloudflare Worker (/api).
// Funciona offline: leituras usam a última cópia guardada e gravações entram numa
// fila ("outbox") enviada automaticamente quando a conexão volta.

import type { AuditEntry, MeetingInput, MeetingRecord, Member, Marks, RegularitySummary, User, Visitor, VisitorKind, WardId } from "../../shared/types";
import { ConflictError, DuplicateError, PermissionError, ValidationError, type Away, type DataSource, type Snapshot } from "./source";

const CACHE_KEY = "freq:prod:cache";
const OUTBOX_KEY = "freq:prod:outbox";
const ME_KEY = "freq:prod:me";

type OutboxItem =
  | { kind: "meeting"; input: MeetingInput; expectedVersion?: number; reason?: string; queuedAt: string }
  | { kind: "delete"; id: string; reason: string; queuedAt: string }
  | { kind: "regularity"; body: Omit<RegularitySummary, "updatedAt" | "updatedBy">; queuedAt: string }
  | { kind: "marks"; wardId: WardId; date: string; marks: Marks; queuedAt: string }
  | { kind: "visitors"; wardId: WardId; date: string; list: Visitor[]; queuedAt: string };

class NetworkError extends Error {}
/**
 * O login do Cloudflare Access venceu: ele responde com um desvio para a tela de entrada.
 * É tratado como falta de conexão (a fila offline continua guardando), mas o app pede para entrar de novo.
 */
export class SessionExpiredError extends NetworkError {}
/** Abre fora do cache do aplicativo, o que faz o Access mostrar o login; depois volta para o início. */
export const LOGIN_URL = "/api/entrar";

export class ApiSource implements DataSource {
  mode = "prod" as const;
  /** Avisa a tela quando o login venceu (true) ou voltou a valer (false). */
  onSession?: (expired: boolean) => void;
  constructor(private base = "/api", private storage: Storage = localStorage) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.base + path, {
        ...init,
        credentials: "same-origin",
        redirect: "manual",
        headers: { "Content-Type": "application/json", "X-Requested-With": "frequencia", ...(init.headers ?? {}) },
      });
    } catch {
      throw new NetworkError("Sem conexão com o servidor.");
    }
    // A API nunca desvia: um desvio só pode ser o Access pedindo login.
    const expired = res.type === "opaqueredirect";
    this.onSession?.(expired);
    if (expired) throw new SessionExpiredError("Seu login venceu. Toque em Entrar de novo.");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: any = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
    if (res.ok) return body as T;
    if (res.status === 409 && body?.existing) throw new DuplicateError(body.existing);
    if (res.status === 409) throw new ConflictError();
    if (res.status === 401 || res.status === 403) throw new PermissionError(body?.error);
    if (res.status === 400) throw new ValidationError(body?.errors ?? [body?.error ?? "Dados inválidos."]);
    if (res.status >= 500 || res.status === 0) throw new NetworkError("Servidor indisponível.");
    throw new Error(body?.error ?? `Erro ${res.status}`);
  }

  private outbox(): OutboxItem[] {
    try {
      return JSON.parse(this.storage.getItem(OUTBOX_KEY) ?? "[]");
    } catch {
      return [];
    }
  }
  private setOutbox(items: OutboxItem[]) {
    this.storage.setItem(OUTBOX_KEY, JSON.stringify(items));
  }
  private cache(): Snapshot | null {
    try {
      return JSON.parse(this.storage.getItem(CACHE_KEY) ?? "null");
    } catch {
      return null;
    }
  }

  async me(): Promise<User> {
    try {
      const u = await this.req<User>("/me");
      this.storage.setItem(ME_KEY, JSON.stringify(u));
      return u;
    } catch (e) {
      const cached = this.storage.getItem(ME_KEY);
      if (e instanceof NetworkError && cached) return JSON.parse(cached);
      throw e;
    }
  }

  /** Aplica a fila pendente sobre a cópia local, para o usuário ver o que lançou offline. */
  private overlay(s: Snapshot): Snapshot {
    const meetings = [...s.meetings];
    const regularity = [...s.regularity];
    for (const item of this.outbox()) {
      if (item.kind === "meeting") {
        const i = meetings.findIndex((m) => m.wardId === item.input.wardId && m.date === item.input.date);
        const rec: MeetingRecord = {
          id: i >= 0 ? meetings[i].id : `pending|${item.input.wardId}|${item.input.date}`,
          ...item.input,
          notes: item.input.notes ?? "",
          version: i >= 0 ? meetings[i].version : 0,
          updatedAt: item.queuedAt,
          updatedBy: "",
          pending: true,
        };
        if (i >= 0) meetings[i] = rec;
        else meetings.push(rec);
      } else if (item.kind === "delete") {
        const i = meetings.findIndex((m) => m.id === item.id);
        if (i >= 0) meetings.splice(i, 1);
      } else if (item.kind === "regularity") {
        const i = regularity.findIndex((r) => r.wardId === item.body.wardId && r.month === item.body.month);
        const rec = { ...item.body, updatedAt: item.queuedAt, updatedBy: "" };
        if (i >= 0) regularity[i] = rec;
        else regularity.push(rec);
      }
    }
    return { meetings, regularity };
  }

  async load(): Promise<Snapshot> {
    try {
      const [meetings, regularity] = await Promise.all([
        this.req<MeetingRecord[]>("/meetings"),
        this.req<RegularitySummary[]>("/regularity"),
      ]);
      const snap = { meetings, regularity };
      this.storage.setItem(CACHE_KEY, JSON.stringify(snap));
      return this.overlay(snap);
    } catch (e) {
      const c = this.cache();
      if (e instanceof NetworkError && c) return this.overlay(c);
      throw e;
    }
  }

  private queue(item: OutboxItem) {
    // Mantém apenas a última alteração para a mesma ala/domingo.
    const items = this.outbox().filter((x) =>
      item.kind === "meeting" && x.kind === "meeting"
        ? !(x.input.wardId === item.input.wardId && x.input.date === item.input.date)
        : (item.kind === "marks" && x.kind === "marks") || (item.kind === "visitors" && x.kind === "visitors")
          ? !(x.wardId === item.wardId && x.date === item.date)
          : true,
    );
    items.push(item);
    this.setOutbox(items);
  }

  async saveMeeting(input: MeetingInput, opts: { expectedVersion?: number; reason?: string } = {}) {
    try {
      return await this.req<MeetingRecord>("/meetings", {
        method: "PUT",
        body: JSON.stringify({ ...input, ...opts }),
      });
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      this.queue({ kind: "meeting", input, ...opts, queuedAt: new Date().toISOString() });
      return {
        id: `pending|${input.wardId}|${input.date}`,
        ...input,
        notes: input.notes ?? "",
        version: opts.expectedVersion ?? 0,
        updatedAt: new Date().toISOString(),
        updatedBy: "",
        pending: true,
      };
    }
  }

  async deleteMeeting(id: string, reason: string) {
    try {
      await this.req(`/meetings/${encodeURIComponent(id)}`, { method: "DELETE", body: JSON.stringify({ reason }) });
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      this.queue({ kind: "delete", id, reason, queuedAt: new Date().toISOString() });
    }
  }

  async saveRegularity(body: Omit<RegularitySummary, "updatedAt" | "updatedBy">) {
    try {
      return await this.req<RegularitySummary>("/regularity", { method: "PUT", body: JSON.stringify(body) });
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      this.queue({ kind: "regularity", body, queuedAt: new Date().toISOString() });
      return { ...body, updatedAt: new Date().toISOString(), updatedBy: "" };
    }
  }

  async audit() {
    return this.req<AuditEntry[]>("/audit");
  }

  pendingCount() {
    return this.outbox().length;
  }

  /** Envia a fila. Itens recusados pelo servidor (ex.: duplicado) são descartados e contados como falha. */
  async sync() {
    let sent = 0;
    let failed = 0;
    const items = this.outbox();
    const keep: OutboxItem[] = [];
    for (const item of items) {
      try {
        if (item.kind === "meeting")
          await this.req("/meetings", { method: "PUT", body: JSON.stringify({ ...item.input, expectedVersion: item.expectedVersion, reason: item.reason }) });
        else if (item.kind === "delete")
          await this.req(`/meetings/${encodeURIComponent(item.id)}`, { method: "DELETE", body: JSON.stringify({ reason: item.reason }) });
        else if (item.kind === "regularity") await this.req("/regularity", { method: "PUT", body: JSON.stringify(item.body) });
        else if (item.kind === "visitors") await this.req("/visitors", { method: "PUT", body: JSON.stringify({ wardId: item.wardId, date: item.date, visitors: item.list }) });
        else await this.req("/marks", { method: "PUT", body: JSON.stringify({ wardId: item.wardId, date: item.date, marks: item.marks }) });
        sent++;
      } catch (e) {
        if (e instanceof NetworkError) keep.push(item);
        else failed++;
      }
    }
    this.setOutbox(keep);
    return { sent, failed };
  }

  // ------------------------------------------------ Presença por nome (com cópia local para uso offline)
  private namesKey = (wardId: WardId) => `freq:prod:members:${wardId}`;
  private marksKey = (wardId: WardId) => `freq:prod:marks:${wardId}`;
  private readJSON<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(this.storage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  }

  async members(wardId: WardId): Promise<Member[]> {
    try {
      const list = await this.req<Member[]>(`/members?ward=${wardId}`);
      this.storage.setItem(this.namesKey(wardId), JSON.stringify(list));
      return list;
    } catch (e) {
      if (e instanceof NetworkError) return this.readJSON<Member[]>(this.namesKey(wardId), []);
      throw e;
    }
  }
  async addMembers(wardId: WardId, names: string[]): Promise<Member[]> {
    const r = await this.req<Member[] | { added: number }>("/members", { method: "POST", body: JSON.stringify({ wardId, names }) });
    return Array.isArray(r) ? r : [];
  }
  async memberCounts() {
    return this.req<Partial<Record<WardId, number>>>("/members/count");
  }
  async clearMembers(wardId: WardId) {
    const r = await this.req<{ removed: number }>(`/members?ward=${wardId}`, { method: "DELETE" });
    this.storage.removeItem(this.namesKey(wardId));
    return r.removed;
  }
  async removeMember(id: string) {
    await this.req(`/members/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
  async marks(wardId: WardId, dates: string[]): Promise<Record<string, Marks>> {
    const sorted = [...dates].sort();
    let out: Record<string, Marks> = {};
    try {
      const rows = await this.req<{ member_id: string; date: string; status: "P" | "A" }[]>(`/marks?ward=${wardId}&from=${sorted[0]}&to=${sorted[sorted.length - 1]}`);
      for (const r of rows) (out[r.date] ??= {})[r.member_id] = r.status;
      this.storage.setItem(this.marksKey(wardId), JSON.stringify(out));
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      out = this.readJSON<Record<string, Marks>>(this.marksKey(wardId), {});
    }
    // Chamadas ainda não enviadas aparecem por cima.
    for (const it of this.outbox()) if (it.kind === "marks" && it.wardId === wardId) out[it.date] = it.marks;
    return Object.fromEntries(Object.entries(out).filter(([d]) => dates.includes(d)));
  }
  async saveMarks(wardId: WardId, date: string, marks: Marks) {
    try {
      await this.req("/marks", { method: "PUT", body: JSON.stringify({ wardId, date, marks }) });
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      this.queue({ kind: "marks", wardId, date, marks, queuedAt: new Date().toISOString() });
    }
  }

  private visitorsKey = (wardId: WardId) => `freq:prod:visitors:${wardId}`;
  async visitors(wardId: WardId, dates: string[]): Promise<Record<string, Visitor[]>> {
    const sorted = [...dates].sort();
    let out: Record<string, Visitor[]> = {};
    try {
      const rows = await this.req<{ date: string; name: string; kind: VisitorKind; home_ward_id: WardId | null; member_id: string | null }[]>(
        `/visitors?ward=${wardId}&from=${sorted[0]}&to=${sorted[sorted.length - 1]}`,
      );
      for (const r of rows) (out[r.date] ??= []).push({ name: r.name, kind: r.kind, ...(r.home_ward_id ? { homeWardId: r.home_ward_id } : {}), ...(r.member_id ? { memberId: r.member_id } : {}) });
      this.storage.setItem(this.visitorsKey(wardId), JSON.stringify(out));
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      out = this.readJSON<Record<string, Visitor[]>>(this.visitorsKey(wardId), {});
    }
    for (const it of this.outbox()) if (it.kind === "visitors" && it.wardId === wardId) out[it.date] = it.list;
    return Object.fromEntries(Object.entries(out).filter(([d]) => dates.includes(d)));
  }
  async saveVisitors(wardId: WardId, date: string, list: Visitor[]) {
    try {
      await this.req("/visitors", { method: "PUT", body: JSON.stringify({ wardId, date, visitors: list }) });
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      this.queue({ kind: "visitors", wardId, date, list, queuedAt: new Date().toISOString() });
    }
  }

  async searchMembers(wardId: WardId, query: string) {
    return this.req<{ id: string; name: string; wardId: WardId }[]>(`/members/search?ward=${wardId}&q=${encodeURIComponent(query)}`);
  }
  private awayKey = (wardId: WardId) => `freq:prod:away2:${wardId}`;
  async away(wardId: WardId, dates: string[]): Promise<Away> {
    const sorted = [...dates].sort();
    let out: Away = {};
    try {
      const rows = await this.req<{ member_id: string; date: string; ward_id: WardId }[]>(`/away?ward=${wardId}&from=${sorted[0]}&to=${sorted[sorted.length - 1]}`);
      for (const r of rows) {
        const list = ((out[r.date] ??= {})[r.member_id] ??= []);
        if (!list.includes(r.ward_id)) list.push(r.ward_id);
      }
      this.storage.setItem(this.awayKey(wardId), JSON.stringify(out));
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      out = this.readJSON<Away>(this.awayKey(wardId), {});
    }
    return Object.fromEntries(Object.entries(out).filter(([d]) => dates.includes(d)));
  }

  /** Importa totais de domingos antigos; domingos que já têm lançamento ficam como estão. */
  async importMeetings(rows: { wardId: string; date: string; attendance: number }[]): Promise<{ created: number; skipped: number }> {
    return this.req("/meetings/import", { method: "POST", body: JSON.stringify({ rows }) });
  }
  /** Apaga lançamentos, chamadas e visitantes de todas as alas (mantém nomes e usuários) e limpa as cópias locais. */
  async resetData(): Promise<void> {
    await this.req("/reset", { method: "POST", body: JSON.stringify({ confirm: "APAGAR" }) });
    const drop: string[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i) ?? "";
      if (k === CACHE_KEY || k === OUTBOX_KEY || /^freq:prod:(marks|visitors|away2?):/.test(k) || k.startsWith("freq:rascunho")) drop.push(k);
    }
    drop.forEach((k) => this.storage.removeItem(k));
  }
  async users(): Promise<User[]> {
    return this.req<User[]>("/users");
  }
  async saveUser(u: Omit<User, "id"> & { id?: string }): Promise<User> {
    return this.req<User>("/users", { method: "PUT", body: JSON.stringify(u) });
  }
  async deleteUser(id: string): Promise<void> {
    await this.req(`/users/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
}
