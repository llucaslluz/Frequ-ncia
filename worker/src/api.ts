// Rotas da API. Toda permissão é conferida AQUI, no servidor (o aplicativo apenas esconde botões).
import { addDays, addMonths, isSunday, isValidISODate, todaySP } from "../../shared/dates";
import { canAddNames, canManageUsers, canSeeNames, canView, canWrite, visibleWards } from "../../shared/permissions";
import { retentionCutoff } from "../../shared/retention";
import type { Role, User } from "../../shared/types";
import { validateMeeting, validateRegularity, MAX_NOTES } from "../../shared/validation";
import { isWardId } from "../../shared/wards";
import { AuthError, authenticatedEmail } from "./auth";
import { NamesRepo, Repo } from "./db";
import type { Env } from "./env";

const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS } });
}
const err = (status: number, error: string, extra: object = {}) => json({ error, ...extra }, status);

async function readJson<T>(req: Request): Promise<T | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > 32_768) return null;
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export interface Deps {
  email?: (req: Request, env: Env) => Promise<string>;
  today?: () => string;
}

export async function handleApi(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "") || "/";
  const method = req.method.toUpperCase();
  const today = (deps.today ?? (() => todaySP()))();
  const repo = new Repo(env.DB);

  // Proteção contra requisições forjadas de outros sites (CSRF): alterações exigem cabeçalho próprio e JSON.
  if (method !== "GET" && method !== "HEAD") {
    if (req.headers.get("X-Requested-With") !== "frequencia") return err(403, "Requisição recusada.");
    const origin = req.headers.get("Origin");
    if (origin && origin !== url.origin) return err(403, "Origem não permitida.");
  }

  let user: User | null;
  try {
    const email = await (deps.email ?? authenticatedEmail)(req, env);
    user = await repo.userByEmail(email);
    // Primeiro acesso do administrador definido na configuração (ADMIN_EMAIL): cadastra automaticamente.
    if (!user && env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()) {
      await env.DB.prepare("INSERT OR IGNORE INTO users (id, email, name, role, ward_id) VALUES (?, ?, ?, 'admin', NULL)").bind(crypto.randomUUID(), email, "Administrador").run();
      user = await repo.userByEmail(email);
    }
    if (!user) return err(403, `O e-mail ${email} não está cadastrado no Frequência. Peça ao administrador para cadastrá-lo.`);
  } catch (e) {
    if (e instanceof AuthError) return err(e.status, e.message);
    throw e;
  }

  const wards = visibleWards(user);
  const cutoff = retentionCutoff(today, Number(env.BACKUP_RECOVERY_DAYS ?? 7));

  if (path === "/me" && method === "GET") return json(user);

  if (path === "/meetings" && method === "GET") {
    const from = url.searchParams.get("from") ?? cutoff;
    const to = url.searchParams.get("to") ?? today;
    const ward = url.searchParams.get("ward");
    const scope = ward ? (isWardId(ward) && canView(user, ward) ? [ward] : null) : wards;
    if (!scope) return err(403, "Você não tem acesso a esta ala.");
    return json(await repo.listMeetings(scope, from < cutoff ? cutoff : from, to));
  }

  if (path === "/meetings" && method === "PUT") {
    const body = await readJson<{ wardId: string; date: string; attendance: number; baptisms: number; notes?: string; expectedVersion?: number; reason?: string }>(req);
    if (!body) return err(400, "Dados inválidos.");
    const notes = String(body.notes ?? "").slice(0, MAX_NOTES).trim();
    const v = validateMeeting({ ...body, wardId: body.wardId as never, notes }, today);
    if (!v.ok) return json({ errors: v.errors }, 400);
    if (!canWrite(user, body.wardId as never)) return err(403, "Você não pode lançar para esta ala.");
    const wardId = body.wardId as User["wardId"] & string;
    const data = { attendance: body.attendance, baptisms: body.baptisms, notes };
    if (body.expectedVersion === undefined || body.expectedVersion === null) {
      const created = await repo.insertMeeting({ wardId, date: body.date, ...data }, user.email);
      if (created) return json(created, 201);
      const existing = await repo.meeting(wardId, body.date);
      // Só havia a chamada por nome: esta é a primeira contagem do domingo, não uma correção.
      if (existing && existing.counted === false) {
        const first = await repo.updateMeeting(existing, data, existing.version, user.email, "Contagem lançada");
        if (first) return json(first);
      }
      return json({ error: "Já existe um lançamento para esta ala neste domingo.", existing }, 409);
    }
    const existing = await repo.meeting(wardId, body.date);
    if (!existing) return err(404, "Lançamento não encontrado.");
    const reason = String(body.reason ?? "").trim().slice(0, 200) || (existing.counted === false ? "Contagem lançada" : "");
    if (!reason) return json({ errors: ["Informe o motivo da correção."] }, 400);
    const updated = await repo.updateMeeting(existing, data, Number(body.expectedVersion), user.email, reason);
    if (!updated) return err(409, "Este lançamento foi alterado por outra pessoa.");
    return json(updated);
  }

  const delMatch = path.match(/^\/meetings\/([^/]+)$/);
  if (delMatch && method === "DELETE") {
    const body = await readJson<{ reason?: string }>(req);
    const reason = String(body?.reason ?? "").trim().slice(0, 200);
    if (!reason) return json({ errors: ["Informe o motivo da exclusão."] }, 400);
    const existing = await repo.meetingById(decodeURIComponent(delMatch[1]));
    if (!existing || !canView(user, existing.wardId)) return err(404, "Lançamento não encontrado.");
    if (!canWrite(user, existing.wardId)) return err(403, "Você não pode excluir lançamentos desta ala.");
    await repo.deleteMeeting(existing, user.email, reason);
    return json({ ok: true });
  }

  if (path === "/regularity" && method === "GET") {
    return json(await repo.listRegularity(wards, addMonths(cutoff.slice(0, 7), 1)));
  }

  if (path === "/regularity" && method === "PUT") {
    const body = await readJson<{ wardId: string; month: string; sundays: number; distinctPeople: number; distribution: Record<string, number>; source?: string }>(req);
    if (!body || typeof body.distribution !== "object" || body.distribution === null) return err(400, "Dados inválidos.");
    const distribution: Record<number, number> = {};
    for (const [k, val] of Object.entries(body.distribution)) distribution[Number(k)] = Number(val);
    const s = { wardId: body.wardId as never, month: body.month, sundays: Number(body.sundays), distinctPeople: Number(body.distinctPeople), distribution, source: body.source === "chamada" ? ("chamada" as const) : ("manual" as const) };
    const v = validateRegularity(s, today);
    if (!v.ok) return json({ errors: v.errors }, 400);
    if (!canWrite(user, s.wardId)) return err(403, "Você não pode apurar esta ala.");
    return json(await repo.upsertRegularity(s, user.email));
  }

  if (path === "/audit" && method === "GET") return json(await repo.listAudit(wards));

  if (path === "/users") {
    if (!canManageUsers(user)) return err(403, "Somente o administrador gerencia usuários.");
    if (method === "GET") return json(await repo.listUsers());
    if (method === "PUT") {
      const b = await readJson<{ id?: string; email?: string; name?: string; role?: Role; wardId?: string | null }>(req);
      const email = String(b?.email ?? "").trim().toLowerCase();
      const roles: Role[] = ["admin", "stake", "bishopric", "clerk"];
      if (!b || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !roles.includes(b.role as Role)) return json({ errors: ["Informe e-mail e perfil válidos."] }, 400);
      const needsWard = b.role === "bishopric" || b.role === "clerk";
      if (needsWard && !isWardId(b.wardId)) return json({ errors: ["Escolha a ala do usuário."] }, 400);
      if (b.id === user.id && b.role !== "admin") return json({ errors: ["Você não pode remover seu próprio acesso de administrador."] }, 400);
      return json(await repo.upsertUser({ id: b.id, email, name: String(b.name ?? "").slice(0, 80), role: b.role as Role, wardId: needsWard ? (b.wardId as never) : null }));
    }
  }
  const userDel = path.match(/^\/users\/([^/]+)$/);
  if (userDel && method === "DELETE") {
    if (!canManageUsers(user)) return err(403, "Somente o administrador gerencia usuários.");
    if (userDel[1] === user.id) return err(400, "Você não pode remover a si mesmo.");
    await repo.deleteUser(decodeURIComponent(userDel[1]));
    return json({ ok: true });
  }

  // ------------------------------------------------ Presença por nome (somente bispado/secretaria da própria ala)
  const names = new NamesRepo(env.DB);
  const denyNames = () => err(403, "Os nomes ficam disponíveis apenas para o bispado e a secretaria da própria ala.");
  const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 120);

  if (path === "/members" && method === "GET") {
    const ward = url.searchParams.get("ward");
    if (!isWardId(ward) || !canSeeNames(user, ward)) return denyNames();
    return json(await names.members(ward));
  }
  if (path === "/members" && method === "POST") {
    const b = await readJson<{ wardId?: string; names?: unknown[] }>(req);
    if (!b || !isWardId(b.wardId) || !Array.isArray(b.names)) return err(400, "Dados inválidos.");
    if (!canAddNames(user, b.wardId)) return denyNames();
    const list = b.names.map(cleanName).filter((n) => n.length >= 2);
    if (!list.length || list.length > 3000) return json({ errors: ["Informe de 1 a 3000 nomes (um por linha)."] }, 400);
    const added = await names.addMembers(b.wardId, list, user.email);
    // O administrador importa a lista, mas não recebe os nomes de volta.
    return json(canSeeNames(user, b.wardId) ? added : { added: added.length }, 201);
  }
  if (path === "/members/count" && method === "GET") {
    const wards = visibleWards(user).filter((w) => canAddNames(user, w));
    if (!wards.length) return denyNames();
    const all = await names.memberCounts();
    return json(Object.fromEntries(wards.map((w) => [w, all[w] ?? 0])));
  }
  if (path === "/members" && method === "DELETE") {
    const ward = url.searchParams.get("ward");
    if (!isWardId(ward) || !canAddNames(user, ward)) return denyNames();
    return json({ removed: await names.clearWard(ward) });
  }
  const memberMatch = path.match(/^\/members\/([^/]+)$/);
  if (memberMatch && (method === "PATCH" || method === "DELETE")) {
    const m = await names.member(decodeURIComponent(memberMatch[1]));
    if (!m || !canSeeNames(user, m.ward_id)) return err(404, "Membro não encontrado.");
    if (method === "DELETE") {
      await names.removeMember(m.id);
      return json({ ok: true });
    }
    const b = await readJson<{ name?: string }>(req);
    const name = cleanName(b?.name);
    if (name.length < 2) return json({ errors: ["Informe o nome."] }, 400);
    await names.renameMember(m.id, name);
    return json({ id: m.id, name });
  }

  if (path === "/marks" && method === "GET") {
    const ward = url.searchParams.get("ward");
    if (!isWardId(ward) || !canSeeNames(user, ward)) return denyNames();
    const to = url.searchParams.get("to") ?? today;
    const from = url.searchParams.get("from") ?? addDays(to, -7 * 12);
    if (!isValidISODate(from) || !isValidISODate(to) || from > to || addDays(from, 366) < to) return err(400, "Período inválido (máximo de um ano).");
    return json(await names.marks(ward, from < cutoff ? cutoff : from, to));
  }
  if (path === "/marks" && method === "PUT") {
    const b = await readJson<{ wardId?: string; date?: string; marks?: Record<string, string> }>(req);
    if (!b || !isWardId(b.wardId) || typeof b.marks !== "object" || b.marks === null) return err(400, "Dados inválidos.");
    if (!canSeeNames(user, b.wardId)) return denyNames();
    if (!b.date || !isValidISODate(b.date) || !isSunday(b.date) || b.date > today || b.date < cutoff) return json({ errors: ["Escolha um domingo válido."] }, 400);
    const entries = Object.entries(b.marks);
    if (entries.length > 3000 || entries.some(([, v]) => v !== "P" && v !== "A")) return json({ errors: ["Marcações inválidas."] }, 400);
    await names.saveMarks(b.wardId, b.date, b.marks as Record<string, "P" | "A">, user.email);
    await names.syncNameCount(b.wardId, b.date, user.email, true);
    return json({ ok: true });
  }

  if (path === "/meetings/import" && method === "POST") {
    // Importação de totais antigos: só o administrador. Não mexe em domingo que já tem lançamento.
    if (!canManageUsers(user)) return err(403, "Somente o administrador pode importar lançamentos.");
    const b = await readJson<{ rows?: { wardId: string; date: string; attendance: number }[] }>(req);
    const rows = Array.isArray(b?.rows) ? b!.rows! : null;
    if (!rows || !rows.length || rows.length > 1000) return err(400, "Envie entre 1 e 1000 linhas.");
    const errors: string[] = [];
    rows.forEach((r, i) => {
      const v = validateMeeting({ wardId: r.wardId as never, date: r.date, attendance: r.attendance, baptisms: 0, notes: "" }, today);
      if (!v.ok) errors.push(`Linha ${i + 1}: ${v.errors[0]}`);
    });
    if (errors.length) return json({ errors: errors.slice(0, 10) }, 400);
    let created = 0;
    for (const r of rows) {
      const m = await repo.insertMeeting({ wardId: r.wardId as never, date: r.date, attendance: r.attendance, baptisms: 0, notes: "" }, user.email);
      if (m) created++;
      else {
        // Domingo que só tinha a chamada por nome recebe a contagem importada.
        const ex = await repo.meeting(r.wardId as never, r.date);
        if (ex && ex.counted === false && (await repo.updateMeeting(ex, { attendance: r.attendance, baptisms: ex.baptisms, notes: ex.notes }, ex.version, user.email, "Contagem importada"))) created++;
      }
    }
    return json({ created, skipped: rows.length - created });
  }
  if (path === "/reset" && method === "POST") {
    // Recomeçar os testes: só o administrador, e só com a confirmação explícita.
    if (!canManageUsers(user)) return err(403, "Somente o administrador pode apagar os dados.");
    const b = await readJson<{ confirm?: string }>(req);
    if (b?.confirm !== "APAGAR") return err(400, "Confirmação ausente.");
    await names.resetData();
    return json({ ok: true });
  }
  if (path === "/members/search" && method === "GET") {
    // Para marcar um membro de outra ala que veio visitar: só nomes que combinam com o que foi digitado.
    const ward = url.searchParams.get("ward");
    if (!isWardId(ward) || !canSeeNames(user, ward)) return denyNames();
    const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const q = norm(url.searchParams.get("q") ?? "");
    if (q.length < 3) return json([]);
    const words = q.split(" ");
    const found = (await names.membersOutside(ward))
      .filter((m) => { const n = norm(m.name); return words.every((w) => n.includes(w)); })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .slice(0, 20);
    return json(found.map((m) => ({ id: m.id, name: m.name, wardId: m.ward_id })));
  }
  if (path === "/away" && method === "GET") {
    const ward = url.searchParams.get("ward");
    if (!isWardId(ward) || !canSeeNames(user, ward)) return denyNames();
    const to = url.searchParams.get("to") ?? today;
    const from = url.searchParams.get("from") ?? addDays(to, -7 * 12);
    if (!isValidISODate(from) || !isValidISODate(to) || from > to || addDays(from, 366) < to) return err(400, "Período inválido (máximo de um ano).");
    return json(await names.away(ward, from < cutoff ? cutoff : from, to));
  }
  if (path === "/visitors" && method === "GET") {
    const ward = url.searchParams.get("ward");
    if (!isWardId(ward) || !canSeeNames(user, ward)) return denyNames();
    const to = url.searchParams.get("to") ?? today;
    const from = url.searchParams.get("from") ?? addDays(to, -7 * 12);
    if (!isValidISODate(from) || !isValidISODate(to) || from > to || addDays(from, 366) < to) return err(400, "Período inválido (máximo de um ano).");
    return json(await names.visitors(ward, from < cutoff ? cutoff : from, to));
  }
  if (path === "/visitors" && method === "PUT") {
    const b = await readJson<{ wardId?: string; date?: string; visitors?: { name?: unknown; kind?: unknown; memberId?: unknown }[] }>(req);
    if (!b || !isWardId(b.wardId) || !Array.isArray(b.visitors)) return err(400, "Dados inválidos.");
    if (!canSeeNames(user, b.wardId)) return denyNames();
    if (!b.date || !isValidISODate(b.date) || !isSunday(b.date) || b.date > today || b.date < cutoff) return json({ errors: ["Escolha um domingo válido."] }, 400);
    const kinds = ["conhecendo", "outra_estaca", "outro"];
    const list = b.visitors.map((v) => ({ name: cleanName(v?.name), kind: String(v?.kind), ...(typeof v?.memberId === "string" ? { memberId: v.memberId } : {}) }));
    const ok = (v: (typeof list)[number]) => (v.kind === "outra_ala" ? !!v.memberId : v.name.length >= 2 && kinds.includes(v.kind));
    if (list.length > 300 || !list.every(ok)) return json({ errors: ["Visitantes inválidos."] }, 400);
    await names.saveVisitors(b.wardId, b.date, list, user.email);
    await names.syncNameCount(b.wardId, b.date, user.email, false);
    return json({ ok: true });
  }

  return err(404, "Rota não encontrada.");
}

export async function runRetention(env: Env, today = todaySP()) {
  const cutoff = retentionCutoff(today, Number(env.BACKUP_RECOVERY_DAYS ?? 7));
  const r = await new Repo(env.DB).purge(cutoff);
  const marks = await new NamesRepo(env.DB).purge(cutoff);
  return { ...r, marks };
}
