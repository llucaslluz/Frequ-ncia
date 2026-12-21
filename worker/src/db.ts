// Acesso ao banco D1. Todas as consultas usam parâmetros (sem concatenação de texto).
import type { AuditEntry, MeetingRecord, RegularitySummary, Role, User, WardId } from "../../shared/types";

interface MeetingRow {
  id: string; ward_id: WardId; date: string; attendance: number; baptisms: number; notes: string;
  version: number; updated_at: string; updated_by: string; name_count?: number | null; counted?: number;
}
interface UserRow { id: string; email: string; name: string; role: Role; ward_id: WardId | null; active: number }
interface RegRow { ward_id: WardId; month: string; sundays: number; distinct_people: number; distribution: string; source: "manual" | "chamada"; updated_at: string; updated_by: string }
interface AuditRow { id: string; at: string; user_email: string; action: AuditEntry["action"]; ward_id: WardId; date: string; before: string | null; after: string | null; reason: string }

export const toMeeting = (r: MeetingRow): MeetingRecord => ({
  id: r.id, wardId: r.ward_id, date: r.date, attendance: r.attendance, baptisms: r.baptisms, notes: r.notes,
  version: r.version, updatedAt: r.updated_at, updatedBy: r.updated_by,
  nameCount: r.name_count ?? null, counted: r.counted !== 0,
});
const toUser = (r: UserRow): User => ({ id: r.id, email: r.email, name: r.name, role: r.role, wardId: r.ward_id });
const toReg = (r: RegRow): RegularitySummary => ({
  wardId: r.ward_id, month: r.month, sundays: r.sundays, distinctPeople: r.distinct_people,
  distribution: JSON.parse(r.distribution), source: r.source, updatedAt: r.updated_at, updatedBy: r.updated_by,
});
const toAudit = (r: AuditRow): AuditEntry => ({
  id: r.id, at: r.at, userEmail: r.user_email, action: r.action, wardId: r.ward_id, date: r.date, before: r.before, after: r.after, reason: r.reason,
});

const placeholders = (n: number) => Array(n).fill("?").join(",");
const now = () => new Date().toISOString();

export class Repo {
  constructor(private db: D1Database) {}

  async userByEmail(email: string): Promise<User | null> {
    const r = await this.db.prepare("SELECT * FROM users WHERE email = ? AND active = 1").bind(email).first<UserRow>();
    return r ? toUser(r) : null;
  }
  async listUsers(): Promise<User[]> {
    const { results } = await this.db.prepare("SELECT * FROM users WHERE active = 1 ORDER BY role, email").all<UserRow>();
    return results.map(toUser);
  }
  async upsertUser(u: { id?: string; email: string; name: string; role: Role; wardId: WardId | null }): Promise<User> {
    const id = u.id ?? crypto.randomUUID();
    await this.db
      .prepare(
        `INSERT INTO users (id, email, name, role, ward_id, active) VALUES (?, ?, ?, ?, ?, 1)
         ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, role = excluded.role, ward_id = excluded.ward_id, active = 1`,
      )
      .bind(id, u.email.toLowerCase(), u.name, u.role, u.wardId)
      .run();
    return { id, email: u.email.toLowerCase(), name: u.name, role: u.role, wardId: u.wardId };
  }
  async deleteUser(id: string) {
    await this.db.prepare("UPDATE users SET active = 0 WHERE id = ?").bind(id).run();
  }

  async listMeetings(wards: WardId[], from: string, to: string): Promise<MeetingRecord[]> {
    if (!wards.length) return [];
    const { results } = await this.db
      .prepare(`SELECT * FROM meetings WHERE ward_id IN (${placeholders(wards.length)}) AND date BETWEEN ? AND ? ORDER BY date`)
      .bind(...wards, from, to)
      .all<MeetingRow>();
    return results.map(toMeeting);
  }
  async meeting(wardId: WardId, date: string): Promise<MeetingRecord | null> {
    const r = await this.db.prepare("SELECT * FROM meetings WHERE ward_id = ? AND date = ?").bind(wardId, date).first<MeetingRow>();
    return r ? toMeeting(r) : null;
  }
  async meetingById(id: string): Promise<MeetingRecord | null> {
    const r = await this.db.prepare("SELECT * FROM meetings WHERE id = ?").bind(id).first<MeetingRow>();
    return r ? toMeeting(r) : null;
  }

  private auditStmt(e: Omit<AuditEntry, "id" | "at">) {
    return this.db
      .prepare("INSERT INTO audit_log (id, at, user_email, action, ward_id, date, before, after, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), now(), e.userEmail, e.action, e.wardId, e.date, e.before, e.after, e.reason);
  }

  /** Auditoria gravada na mesma transação, somente se a linha (id, versão) existir após a alteração. */
  private auditIfStmt(e: Omit<AuditEntry, "id" | "at">, meetingId: string, opId: string) {
    return this.db
      .prepare(
        `INSERT INTO audit_log (id, at, user_email, action, ward_id, date, before, after, reason)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND last_op = ?)`,
      )
      .bind(crypto.randomUUID(), now(), e.userEmail, e.action, e.wardId, e.date, e.before, e.after, e.reason, meetingId, opId);
  }

  /** Insere; retorna null se já existir (a restrição UNIQUE impede duplicidade mesmo com envios simultâneos). */
  async insertMeeting(m: { wardId: WardId; date: string; attendance: number; baptisms: number; notes: string }, by: string): Promise<MeetingRecord | null> {
    const id = crypto.randomUUID();
    const ts = now();
    const ins = this.db
      .prepare(
        `INSERT INTO meetings (id, ward_id, date, attendance, baptisms, notes, version, created_at, updated_at, updated_by, last_op)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?) ON CONFLICT(ward_id, date) DO NOTHING`,
      )
      .bind(id, m.wardId, m.date, m.attendance, m.baptisms, m.notes, ts, ts, by, id);
    const [res] = await this.db.batch([
      ins,
      this.auditIfStmt({ userEmail: by, action: "criar", wardId: m.wardId, date: m.date, before: null, after: JSON.stringify({ attendance: m.attendance, baptisms: m.baptisms }), reason: "" }, id, id),
    ]);
    if (!res.meta.changes) return null;
    return { id, ...m, version: 1, updatedAt: ts, updatedBy: by, nameCount: null, counted: true };
  }

  /** Atualiza com controle de versão (evita sobrescrever a correção de outra pessoa). */
  async updateMeeting(existing: MeetingRecord, m: { attendance: number; baptisms: number; notes: string }, expectedVersion: number, by: string, reason: string): Promise<MeetingRecord | null> {
    const ts = now();
    const op = crypto.randomUUID();
    const [res] = await this.db.batch([
      this.db
        .prepare("UPDATE meetings SET attendance = ?, baptisms = ?, notes = ?, counted = 1, version = version + 1, updated_at = ?, updated_by = ?, last_op = ? WHERE id = ? AND version = ?")
        .bind(m.attendance, m.baptisms, m.notes, ts, by, op, existing.id, expectedVersion),
      this.auditIfStmt({
        userEmail: by, action: "corrigir", wardId: existing.wardId, date: existing.date,
        before: JSON.stringify({ attendance: existing.attendance, baptisms: existing.baptisms, notes: existing.notes }),
        after: JSON.stringify(m), reason,
      }, existing.id, op),
    ]);
    if (!res.meta.changes) return null;
    return { ...existing, ...m, counted: true, version: expectedVersion + 1, updatedAt: ts, updatedBy: by };
  }

  async deleteMeeting(existing: MeetingRecord, by: string, reason: string) {
    await this.db.batch([
      this.db.prepare("DELETE FROM meetings WHERE id = ?").bind(existing.id),
      this.auditStmt({ userEmail: by, action: "excluir", wardId: existing.wardId, date: existing.date, before: JSON.stringify({ attendance: existing.attendance, baptisms: existing.baptisms }), after: null, reason }),
    ]);
  }

  async listRegularity(wards: WardId[], fromMonth: string): Promise<RegularitySummary[]> {
    if (!wards.length) return [];
    const { results } = await this.db
      .prepare(`SELECT * FROM regularity WHERE ward_id IN (${placeholders(wards.length)}) AND month >= ? ORDER BY month`)
      .bind(...wards, fromMonth)
      .all<RegRow>();
    return results.map(toReg);
  }

  async upsertRegularity(s: Omit<RegularitySummary, "updatedAt" | "updatedBy">, by: string): Promise<RegularitySummary> {
    const ts = now();
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO regularity (ward_id, month, sundays, distinct_people, distribution, source, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(ward_id, month) DO UPDATE SET sundays = excluded.sundays, distinct_people = excluded.distinct_people,
             distribution = excluded.distribution, source = excluded.source, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        )
        .bind(s.wardId, s.month, s.sundays, s.distinctPeople, JSON.stringify(s.distribution), s.source, ts, by),
      this.auditStmt({ userEmail: by, action: "apurar", wardId: s.wardId, date: `${s.month}-01`, before: null, after: JSON.stringify({ distinctPeople: s.distinctPeople, distribution: s.distribution }), reason: "" }),
    ]);
    return { ...s, updatedAt: ts, updatedBy: by };
  }

  async listAudit(wards: WardId[], limit = 300): Promise<AuditEntry[]> {
    if (!wards.length) return [];
    const { results } = await this.db
      .prepare(`SELECT * FROM audit_log WHERE ward_id IN (${placeholders(wards.length)}) ORDER BY at DESC LIMIT ?`)
      .bind(...wards, limit)
      .all<AuditRow>();
    return results.map(toAudit);
  }

  /** Exclusão automática do que passou do prazo de guarda. */
  async purge(cutoff: string): Promise<{ meetings: number; regularity: number; audit: number }> {
    const cutoffMonth = cutoff.slice(0, 7);
    const [a, b, c] = await this.db.batch([
      this.db.prepare("DELETE FROM meetings WHERE date < ?").bind(cutoff),
      // Um mês só é apagado quando inteiro ficou antes do corte.
      this.db.prepare("DELETE FROM regularity WHERE month < ?").bind(cutoffMonth),
      this.db.prepare("DELETE FROM audit_log WHERE date < ? OR at < ?").bind(cutoff, cutoff),
    ]);
    return { meetings: a.meta.changes ?? 0, regularity: b.meta.changes ?? 0, audit: c.meta.changes ?? 0 };
  }
}

// ---------------------------------------------------------------- Presença por nome

export interface MarkRow { member_id: string; date: string; status: "P" | "A" }

export interface VisitorRow { date: string; name: string; kind: string; home_ward_id: string | null; member_id: string | null }

export class NamesRepo {
  constructor(private db: D1Database) {}

  async members(wardId: WardId): Promise<{ id: string; name: string }[]> {
    const { results } = await this.db.prepare("SELECT id, name FROM members WHERE ward_id = ? ORDER BY name COLLATE NOCASE").bind(wardId).all<{ id: string; name: string }>();
    return results;
  }
  async member(id: string): Promise<{ id: string; ward_id: WardId; name: string } | null> {
    return this.db.prepare("SELECT id, ward_id, name FROM members WHERE id = ?").bind(id).first();
  }
  /** Cadastra vários nomes em uma única instrução (respeita o limite de consultas do plano gratuito). */
  async addMembers(wardId: WardId, names: string[], by: string): Promise<{ id: string; name: string }[]> {
    if (!names.length) return [];
    const ts = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO members (id, ward_id, name, created_at, created_by)
         SELECT lower(hex(randomblob(16))), ?, v, ?, ? FROM (SELECT DISTINCT j.value AS v FROM json_each(?) j)
         WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.ward_id = ? AND lower(m.name) = lower(v))`,
      )
      .bind(wardId, ts, by, JSON.stringify(names), wardId)
      .run();
    const { results } = await this.db.prepare("SELECT id, name FROM members WHERE ward_id = ? AND created_at = ? AND created_by = ?").bind(wardId, ts, by).all<{ id: string; name: string }>();
    return results;
  }
  async renameMember(id: string, name: string) {
    await this.db.prepare("UPDATE members SET name = ? WHERE id = ?").bind(name, id).run();
  }
  /** Quantidade de nomes por ala (sem revelar os nomes). */
  async memberCounts(): Promise<Record<string, number>> {
    const { results } = await this.db.prepare("SELECT ward_id, COUNT(*) AS n FROM members GROUP BY ward_id").all<{ ward_id: string; n: number }>();
    return Object.fromEntries(results.map((r) => [r.ward_id, Number(r.n)]));
  }
  /** Apaga todos os nomes (e chamadas por nome) de uma ala. */
  async clearWard(wardId: WardId): Promise<number> {
    const [, r] = await this.db.batch([
      this.db.prepare("DELETE FROM attendance_marks WHERE ward_id = ?").bind(wardId),
      this.db.prepare("DELETE FROM members WHERE ward_id = ?").bind(wardId),
      this.db.prepare("DELETE FROM visitors WHERE home_ward_id = ?").bind(wardId),
    ]);
    return r.meta.changes ?? 0;
  }
  async removeMember(id: string) {
    await this.db.batch([
      this.db.prepare("DELETE FROM attendance_marks WHERE member_id = ?").bind(id),
      this.db.prepare("DELETE FROM visitors WHERE member_id = ?").bind(id),
      this.db.prepare("DELETE FROM members WHERE id = ?").bind(id),
    ]);
  }
  async marks(wardId: WardId, from: string, to: string): Promise<MarkRow[]> {
    const { results } = await this.db
      .prepare("SELECT member_id, date, status FROM attendance_marks WHERE ward_id = ? AND date BETWEEN ? AND ?")
      .bind(wardId, from, to)
      .all<MarkRow>();
    return results;
  }
  /** Substitui as marcações do domingo (quem não estiver na lista fica como "não sei"). Atômico: 2 instruções. */
  async saveMarks(wardId: WardId, date: string, marks: Record<string, "P" | "A">, by: string) {
    const ts = new Date().toISOString();
    await this.db.batch([
      this.db.prepare("DELETE FROM attendance_marks WHERE ward_id = ? AND date = ?").bind(wardId, date),
      // O JOIN garante que só membros da MESMA ala sejam marcados.
      this.db
        .prepare(
          `INSERT INTO attendance_marks (member_id, ward_id, date, status, updated_at, updated_by)
           SELECT m.id, m.ward_id, ?, j.value, ?, ? FROM json_each(?) j
           JOIN members m ON m.id = j.key AND m.ward_id = ?
           WHERE j.value IN ('P', 'A')`,
        )
        .bind(date, ts, by, JSON.stringify(marks), wardId),
    ]);
  }
  /**
   * Recalcula o total por nome do domingo (presentes marcados + visitantes) sem tocar na contagem.
   * Com create, cria o lançamento quando ainda não existe (sem contagem: attendance repete o total por nome).
   */
  async syncNameCount(wardId: WardId, date: string, by: string, create: boolean) {
    const ts = new Date().toISOString();
    const n = `((SELECT COUNT(*) FROM attendance_marks WHERE ward_id = ?1 AND date = ?2 AND status = 'P') + (SELECT COUNT(*) FROM visitors WHERE ward_id = ?1 AND date = ?2))`;
    const sql = create
      ? `INSERT INTO meetings (id, ward_id, date, attendance, baptisms, notes, version, created_at, updated_at, updated_by, name_count, counted)
         VALUES (?5, ?1, ?2, ${n}, 0, '', 1, ?3, ?3, ?4, ${n}, 0)
         ON CONFLICT(ward_id, date) DO UPDATE SET name_count = excluded.name_count,
           attendance = CASE WHEN meetings.counted = 0 THEN excluded.name_count ELSE meetings.attendance END,
           version = meetings.version + 1, updated_at = ?3, updated_by = ?4`
      : `UPDATE meetings SET name_count = ${n}, attendance = CASE WHEN counted = 0 THEN ${n} ELSE attendance END,
           version = version + 1, updated_at = ?3, updated_by = ?4
         WHERE ward_id = ?1 AND date = ?2 AND name_count IS NOT NULL AND ?5 IS NOT NULL`;
    await this.db.prepare(sql).bind(wardId, date, ts, by, crypto.randomUUID()).run();
  }
  async visitors(wardId: WardId, from: string, to: string): Promise<VisitorRow[]> {
    const { results } = await this.db
      .prepare("SELECT date, name, kind, home_ward_id, member_id FROM visitors WHERE ward_id = ? AND date BETWEEN ? AND ? ORDER BY date, name COLLATE NOCASE")
      .bind(wardId, from, to)
      .all<VisitorRow>();
    return results;
  }
  /**
   * Substitui os visitantes do domingo. Atômico: 2 instruções.
   * "outra_ala" só entra se o membro existir em OUTRA ala; nome e ala de origem vêm da lista de lá.
   */
  async saveVisitors(wardId: WardId, date: string, list: { name: string; kind: string; memberId?: string }[], by: string) {
    const ts = new Date().toISOString();
    await this.db.batch([
      this.db.prepare("DELETE FROM visitors WHERE ward_id = ? AND date = ?").bind(wardId, date),
      this.db
        .prepare(
          `INSERT INTO visitors (id, ward_id, date, name, kind, home_ward_id, member_id, created_at, created_by)
           SELECT lower(hex(randomblob(16))), ?, ?, COALESCE(m.name, json_extract(j.value, '$.name')), json_extract(j.value, '$.kind'), m.ward_id, m.id, ?, ?
           FROM json_each(?) j
           LEFT JOIN members m ON json_extract(j.value, '$.kind') = 'outra_ala' AND m.id = json_extract(j.value, '$.memberId') AND m.ward_id != ?
           WHERE json_extract(j.value, '$.kind') != 'outra_ala' OR m.id IS NOT NULL`,
        )
        .bind(wardId, date, ts, by, JSON.stringify(list), wardId),
    ]);
  }
  /** Membros DESTA ala que foram marcados em outra ala no período. */
  async away(homeWardId: WardId, from: string, to: string): Promise<{ member_id: string; date: string; ward_id: string }[]> {
    const { results } = await this.db
      .prepare("SELECT member_id, date, ward_id FROM visitors WHERE home_ward_id = ? AND member_id IS NOT NULL AND date BETWEEN ? AND ?")
      .bind(homeWardId, from, to)
      .all<{ member_id: string; date: string; ward_id: string }>();
    return results;
  }
  /** Nomes das outras alas, para marcar quem veio visitar. O filtro é feito fora (sem acentos). */
  async membersOutside(wardId: WardId): Promise<{ id: string; name: string; ward_id: string }[]> {
    const { results } = await this.db.prepare("SELECT id, name, ward_id FROM members WHERE ward_id != ?").bind(wardId).all<{ id: string; name: string; ward_id: string }>();
    return results;
  }
  /** Apaga todos os lançamentos, chamadas e visitantes. Mantém as listas de membros e os usuários. */
  async resetData(): Promise<void> {
    await this.db.batch(["attendance_marks", "visitors", "meetings", "regularity", "audit_log"].map((t) => this.db.prepare(`DELETE FROM ${t}`)));
  }
  async purge(cutoff: string): Promise<number> {
    const [r] = await this.db.batch([
      this.db.prepare("DELETE FROM attendance_marks WHERE date < ?").bind(cutoff),
      this.db.prepare("DELETE FROM visitors WHERE date < ?").bind(cutoff),
    ]);
    return r.meta.changes ?? 0;
  }
}
