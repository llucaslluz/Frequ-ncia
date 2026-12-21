// Ambiente de DEMONSTRAÇÃO: dados fictícios guardados somente neste aparelho
// (localStorage, chave separada "freq:demo:*"). Nunca é enviado ao servidor.

import { todaySP } from "../../shared/dates";
import { canAddNames, canSeeNames, canView, canWrite, visibleWards } from "../../shared/permissions";
import type { AuditEntry, MeetingInput, MeetingRecord, Member, Marks, RegularitySummary, User, Visitor, WardId } from "../../shared/types";
import { validateMeeting, validateRegularity } from "../../shared/validation";
import { WARD_IDS } from "../../shared/wards";
import { generateDemo, type DemoState } from "./demoSeed";
import { ConflictError, DuplicateError, PermissionError, ValidationError, type Away, type DataSource, type Snapshot } from "./source";
import { retentionCutoff } from "../../shared/retention";

export const DEMO_KEY = "freq:demo:v2";
export const DEMO_PROFILE_KEY = "freq:demo:profile";

export const DEMO_PROFILES: User[] = [
  { id: "demo-admin", email: "admin@demo", name: "Administrador (demo)", role: "admin", wardId: null },
  { id: "demo-stake", email: "estaca@demo", name: "Presidência da estaca (demo)", role: "stake", wardId: null },
  ...WARD_IDS.flatMap((w): User[] => [
    { id: `demo-bishopric-${w}`, email: `bispado.${w}@demo`, name: "Bispado (demo)", role: "bishopric", wardId: w },
    { id: `demo-clerk-${w}`, email: `secretaria.${w}@demo`, name: "Secretaria (demo)", role: "clerk", wardId: w },
  ]),
];

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export class DemoStore {
  private state: DemoState;
  constructor(private storage: Storage = localStorage, private today = todaySP()) {
    const raw = storage.getItem(DEMO_KEY);
    let st: DemoState | null = null;
    try {
      st = raw ? (JSON.parse(raw) as DemoState) : null;
    } catch {
      st = null;
    }
    this.state = st && st.version === 1 ? st : generateDemo(today);
    this.purgeOld();
    this.persist();
  }
  get(): DemoState {
    return this.state;
  }
  persist() {
    this.storage.setItem(DEMO_KEY, JSON.stringify(this.state));
  }
  reset() {
    this.state = generateDemo(this.today);
    this.persist();
  }
  /** Mesma regra do servidor: apaga o que passou do prazo de três anos. */
  purgeOld() {
    const cutoff = retentionCutoff(this.today);
    this.state.meetings = this.state.meetings.filter((m) => m.date >= cutoff);
    this.state.regularity = this.state.regularity.filter((r) => `${r.month}-31` >= cutoff);
    this.state.audit = this.state.audit.filter((a) => a.date >= cutoff);
  }
}

export class DemoSource implements DataSource {
  mode = "demo" as const;
  constructor(
    public store: DemoStore,
    private user: User,
    private today = todaySP(),
  ) {}

  async me() {
    return this.user;
  }

  async load(): Promise<Snapshot> {
    const wards = visibleWards(this.user);
    const st = this.store.get();
    return {
      meetings: st.meetings.filter((m) => wards.includes(m.wardId)),
      regularity: st.regularity.filter((r) => wards.includes(r.wardId)),
    };
  }

  private log(e: Omit<AuditEntry, "id" | "at" | "userEmail">) {
    this.store.get().audit.unshift({ ...e, id: uid(), at: new Date().toISOString(), userEmail: this.user.email });
  }

  async saveMeeting(input: MeetingInput, opts: { expectedVersion?: number; reason?: string } = {}) {
    const v = validateMeeting(input, this.today);
    if (!v.ok) throw new ValidationError(v.errors);
    if (!canWrite(this.user, input.wardId)) throw new PermissionError();
    const st = this.store.get();
    const existing = st.meetings.find((m) => m.wardId === input.wardId && m.date === input.date);
    const now = new Date().toISOString();
    if (existing && existing.counted === false && !opts.reason?.trim()) {
      // Só havia a chamada por nome: esta é a primeira contagem do domingo.
      Object.assign(existing, { attendance: input.attendance, baptisms: input.baptisms, notes: input.notes ?? "", counted: true, version: existing.version + 1, updatedAt: now, updatedBy: this.user.email });
      this.store.persist();
      return { ...existing };
    }
    if (existing) {
      if (opts.expectedVersion === undefined) throw new DuplicateError(existing);
      if (opts.expectedVersion !== existing.version) throw new ConflictError();
      if (!opts.reason?.trim()) throw new ValidationError(["Informe o motivo da correção."]);
      const before = JSON.stringify({ attendance: existing.attendance, baptisms: existing.baptisms, notes: existing.notes });
      Object.assign(existing, {
        attendance: input.attendance,
        baptisms: input.baptisms,
        notes: input.notes ?? "",
        counted: true,
        version: existing.version + 1,
        updatedAt: now,
        updatedBy: this.user.email,
      });
      this.log({
        action: "corrigir",
        wardId: input.wardId,
        date: input.date,
        before,
        after: JSON.stringify({ attendance: input.attendance, baptisms: input.baptisms, notes: input.notes ?? "" }),
        reason: opts.reason.trim(),
      });
      this.store.persist();
      return { ...existing };
    }
    const rec: MeetingRecord = {
      id: `${input.wardId}|${input.date}`,
      wardId: input.wardId,
      date: input.date,
      attendance: input.attendance,
      baptisms: input.baptisms,
      notes: input.notes ?? "",
      version: 1,
      updatedAt: now,
      updatedBy: this.user.email,
    };
    st.meetings.push(rec);
    this.log({ action: "criar", wardId: rec.wardId, date: rec.date, before: null, after: JSON.stringify({ attendance: rec.attendance, baptisms: rec.baptisms }), reason: "" });
    this.store.persist();
    return { ...rec };
  }

  async deleteMeeting(id: string, reason: string) {
    const st = this.store.get();
    const m = st.meetings.find((x) => x.id === id);
    if (!m) return;
    if (!canWrite(this.user, m.wardId)) throw new PermissionError();
    if (!reason.trim()) throw new ValidationError(["Informe o motivo da exclusão."]);
    st.meetings = st.meetings.filter((x) => x.id !== id);
    this.log({ action: "excluir", wardId: m.wardId, date: m.date, before: JSON.stringify({ attendance: m.attendance, baptisms: m.baptisms }), after: null, reason });
    this.store.persist();
  }

  async saveRegularity(s: Omit<RegularitySummary, "updatedAt" | "updatedBy">) {
    const v = validateRegularity(s, this.today);
    if (!v.ok) throw new ValidationError(v.errors);
    if (!canWrite(this.user, s.wardId)) throw new PermissionError();
    const st = this.store.get();
    const full: RegularitySummary = { ...s, updatedAt: new Date().toISOString(), updatedBy: this.user.email };
    const i = st.regularity.findIndex((r) => r.wardId === s.wardId && r.month === s.month);
    if (i >= 0) st.regularity[i] = full;
    else st.regularity.push(full);
    this.log({ action: "apurar", wardId: s.wardId, date: `${s.month}-01`, before: null, after: JSON.stringify({ distinctPeople: s.distinctPeople, distribution: s.distribution }), reason: "" });
    this.store.persist();
    return full;
  }

  async audit() {
    return this.store.get().audit.filter((a) => canView(this.user, a.wardId));
  }

  pendingCount() {
    return 0;
  }

  async sync() {
    return { sent: 0, failed: 0 };
  }

  private names(wardId: WardId) {
    if (!canSeeNames(this.user, wardId)) throw new PermissionError("Os nomes ficam disponíveis apenas para o bispado e a secretaria da própria ala.");
    return this.store.get().members[wardId];
  }
  async members(wardId: WardId): Promise<Member[]> {
    return this.names(wardId)
      .map((name, i) => (name ? { id: String(i), name } : null))
      .filter((m): m is Member => m !== null)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }
  async addMembers(wardId: WardId, names: string[]): Promise<Member[]> {
    if (!canAddNames(this.user, wardId)) throw new PermissionError();
    const list = this.store.get().members[wardId];
    const added = names.map((n) => n.replace(/\s+/g, " ").trim()).filter((n) => n.length >= 2).map((name) => {
      list.push(name);
      return { id: String(list.length - 1), name };
    });
    this.store.persist();
    return canSeeNames(this.user, wardId) ? added : [];
  }
  async memberCounts() {
    const out: Partial<Record<WardId, number>> = {};
    for (const w of visibleWards(this.user)) if (canAddNames(this.user, w)) out[w] = this.store.get().members[w].filter(Boolean).length;
    return out;
  }
  async clearMembers(wardId: WardId) {
    if (!canAddNames(this.user, wardId)) throw new PermissionError();
    const st = this.store.get();
    const n = st.members[wardId].filter(Boolean).length;
    st.members[wardId] = [];
    for (const k of Object.keys(st.chamadas)) if (k.startsWith(`${wardId}|`)) delete st.chamadas[k];
    this.store.persist();
    return n;
  }
  async removeMember(id: string) {
    for (const w of visibleWards(this.user)) {
      if (!canSeeNames(this.user, w)) continue;
      const list = this.store.get().members[w];
      if (list[Number(id)] !== undefined) {
        list[Number(id)] = null;
        for (const [k, sheet] of Object.entries(this.store.get().chamadas)) if (k.startsWith(`${w}|`)) delete sheet[Number(id)];
      }
    }
    this.store.persist();
  }
  async marks(wardId: WardId, dates: string[]): Promise<Record<string, Marks>> {
    this.names(wardId);
    const out: Record<string, Marks> = {};
    for (const d of dates) {
      const sheet = this.store.get().chamadas[`${wardId}|${d}`];
      if (sheet) out[d] = Object.fromEntries(Object.entries(sheet).map(([k, v]) => [String(k), v])) as Marks;
    }
    return out;
  }
  /** Total por nome (presentes marcados + visitantes), sem tocar na contagem. */
  private syncNameCount(wardId: WardId, date: string, create: boolean) {
    const st = this.store.get();
    const sheet = st.chamadas[`${wardId}|${date}`] ?? {};
    const n = Object.values(sheet).filter((v) => v === "P").length + (st.visitantes?.[`${wardId}|${date}`]?.length ?? 0);
    const m = st.meetings.find((x) => x.wardId === wardId && x.date === date);
    const now = new Date().toISOString();
    if (m) {
      if (!create && m.nameCount == null) return;
      m.nameCount = n;
      if (m.counted === false) m.attendance = n;
      m.version += 1;
    } else if (create) {
      st.meetings.push({ id: `${wardId}|${date}`, wardId, date, attendance: n, baptisms: 0, notes: "", version: 1, updatedAt: now, updatedBy: this.user.email, nameCount: n, counted: false });
    }
  }
  async saveMarks(wardId: WardId, date: string, marks: Marks) {
    this.names(wardId);
    if (!canWrite(this.user, wardId)) throw new PermissionError();
    this.store.get().chamadas[`${wardId}|${date}`] = Object.fromEntries(Object.entries(marks).map(([k, v]) => [Number(k), v]));
    this.syncNameCount(wardId, date, true);
    this.store.persist();
  }
  async visitors(wardId: WardId, dates: string[]): Promise<Record<string, Visitor[]>> {
    this.names(wardId);
    const all = this.store.get().visitantes ?? {};
    return Object.fromEntries(dates.filter((d) => all[`${wardId}|${d}`]).map((d) => [d, all[`${wardId}|${d}`]]));
  }
  async saveVisitors(wardId: WardId, date: string, list: Visitor[]) {
    this.names(wardId);
    if (!canWrite(this.user, wardId)) throw new PermissionError();
    const st = this.store.get();
    (st.visitantes ??= {})[`${wardId}|${date}`] = list;
    this.syncNameCount(wardId, date, false);
    this.store.persist();
  }
  async searchMembers(wardId: WardId, query: string) {
    this.names(wardId);
    const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const words = norm(query).split(/\s+/);
    if (norm(query).length < 3) return [];
    const out: { id: string; name: string; wardId: WardId }[] = [];
    for (const [w, list] of Object.entries(this.store.get().members) as [WardId, string[]][]) {
      if (w === wardId) continue;
      list.forEach((name, i) => {
        if (name && words.every((x) => norm(name).includes(x))) out.push({ id: String(i), name, wardId: w });
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).slice(0, 20);
  }
  async away(wardId: WardId, dates: string[]): Promise<Away> {
    this.names(wardId);
    const out: Away = {};
    for (const [k, list] of Object.entries(this.store.get().visitantes ?? {})) {
      const [host, d] = k.split("|") as [WardId, string];
      if (!dates.includes(d)) continue;
      for (const v of list) if (v.kind === "outra_ala" && v.homeWardId === wardId && v.memberId) ((out[d] ??= {})[v.memberId] ??= []).push(host);
    }
    return out;
  }
}
