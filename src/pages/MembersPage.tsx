import { ArrowLeft, Check, Circle, ListChecks, Pencil, Search, Trash2, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, formatDateBR, lastSunday } from "../../shared/dates";
import { canAddNames, canSeeNames } from "../../shared/permissions";
import type { Member, Visitor, WardId } from "../../shared/types";
import { WARDS, wardName, wardNames } from "../../shared/wards";
import { InfoBox, Modal } from "../components/ui";
import { visitorTag } from "../components/Visitors";
import { useApp } from "../data/store";
import { useNames } from "../data/useNames";
import { memberRows, type Mark, type MemberRow } from "../lib/members";
import { parseNames } from "../lib/names";
import { navigate } from "../router";
import { normalize } from "./ChamadaPage";

type Filter = "faltaram" | "naosei" | "vieram" | "semanas" | "outra" | "todos";
const WEEKS = 8;

function Dot({ m }: { m: Mark | null }) {
  const cls = m === "P" ? "bg-emerald-500" : m === "V" ? "bg-sky-500" : m === "A" ? "bg-red-500" : m === undefined ? "bg-slate-300" : "bg-slate-100";
  return <span className={`h-2.5 w-2.5 rounded-full ${cls}`} />;
}

function StatusIcon({ s }: { s: Mark }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${s === "P" ? "bg-emerald-500 text-white" : s === "V" ? "bg-sky-500 text-white" : s === "A" ? "bg-red-500 text-white" : "bg-slate-200 text-slate-400"}`}>
      {s === "P" || s === "V" ? <Check className="h-5 w-5" strokeWidth={3} /> : s === "A" ? <X className="h-5 w-5" strokeWidth={3} /> : <Circle className="h-4 w-4" />}
    </span>
  );
}

export default function MembersPage({ params }: { params: URLSearchParams }) {
  const { mode, user, today, wards, source } = useApp();
  const nameWards = user ? wards.filter((w) => canSeeNames(user, w)) : [];
  const importWards = user ? wards.filter((w) => canAddNames(user, w)) : [];
  const pWard = params.get("ala") as WardId | null;
  const [wardId, setWardId] = useState<WardId | undefined>(pWard && nameWards.includes(pWard) ? pWard : nameWards[0]);
  const sundays = useMemo(() => Array.from({ length: WEEKS }, (_, i) => addDays(lastSunday(today), -7 * (WEEKS - 1 - i))), [today]);
  const pDate = params.get("data");
  const [date, setDate] = useState(pDate && sundays.includes(pDate) ? pDate : sundays[sundays.length - 1]);
  const [filter, setFilter] = useState<Filter>(params.get("filtro") === "semanas" ? "semanas" : "faltaram");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<MemberRow | null>(null);
  const [editing, setEditing] = useState(params.get("editar") === "1");
  const { members, sheets, away, loading, error, reload } = useNames(wardId, sundays);
  // Visitantes que a ala recebeu no domingo escolhido.
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  useEffect(() => {
    if (!source || !wardId) return;
    let live = true;
    setVisitors([]);
    source.visitors(wardId, [date]).then((r) => live && setVisitors(r[date] ?? [])).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, wardId, date]);

  if (params.get("importar") === "1" && importWards.length > 0) return <AdminImport wards={importWards} />;
  if (!wardId) {
    return <div className="p-5"><InfoBox>A presidência da estaca vê apenas os números. A lista de nomes fica com o bispado e a secretaria de cada ala.</InfoBox></div>;
  }

  if (loading && members.length === 0) return <div className="p-8 text-center text-slate-500">Carregando…</div>;
  if (error && members.length === 0) return <div className="p-5"><InfoBox>Não foi possível carregar a lista: {error}</InfoBox></div>;

  const upto = sundays.filter((d) => d <= date);
  const rows = memberRows(members, sheets, upto, away);
  const hasSheet = !!sheets[date];
  const count = {
    vieram: rows.filter((r) => r.status === "P").length,
    outra: rows.filter((r) => r.status === "V").length,
    faltaram: rows.filter((r) => r.status === "A" || r.status === "V").length,
    naosei: rows.filter((r) => r.status === undefined).length,
    semanas: rows.filter((r) => r.absentStreak >= 3).length,
  };
  const q = normalize(query.trim());
  const list = rows
    .filter((r) => !q || normalize(r.name).includes(q))
    .filter((r) =>
      filter === "todos" ? true : filter === "vieram" ? r.status === "P" : filter === "outra" ? r.status === "V" : filter === "faltaram" ? r.status === "A" || r.status === "V" : filter === "naosei" ? r.status === undefined : r.absentStreak >= 3,
    )
    .sort((a, b) => (filter === "semanas" ? b.absentStreak - a.absentStreak : 0) || a.name.localeCompare(b.name, "pt-BR"));

  const tile = (f: Filter, n: number, label: string, cls: string) => (
    <button onClick={() => setFilter(f)} aria-pressed={filter === f} className={`rounded-2xl px-1 py-3 text-center transition ${filter === f ? cls : "bg-slate-50 text-slate-500"}`}>
      <div className="text-2xl font-bold leading-none">{n}</div>
      <div className="mt-1 text-[11px] font-semibold">{label}</div>
    </button>
  );

  return (
    <div>
      <header className="flex items-center gap-2 px-4 pt-5">
        <button className="rounded-full p-2 hover:bg-slate-100" onClick={() => navigate("registrar")} aria-label="Voltar">
          <ArrowLeft className="h-6 w-6 text-navy-700" />
        </button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">Membros</h1>
          <p className="text-sm text-slate-500">Ala {wardName(wardId)} · {members.length} nomes</p>
        </div>
        <button className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2 text-sm font-semibold text-petrol-700" onClick={() => setEditing(true)}>
          <Pencil className="h-4 w-4" /> Editar lista
        </button>
      </header>

      <div className="space-y-4 px-5 pt-3">
        {nameWards.length > 1 && (
          <div className="-mx-5 overflow-x-auto px-5">
            <div className="flex gap-2">
              {WARDS.filter((w) => nameWards.includes(w.id)).map((w) => (
                <button key={w.id} className={wardId === w.id ? "chip-on" : "chip-off"} onClick={() => setWardId(w.id)}>{w.name}</button>
              ))}
            </div>
          </div>
        )}
        <div className="-mx-5 overflow-x-auto px-5">
          <div className="flex gap-2">
            {[...sundays].reverse().slice(0, 5).map((d) => (
              <button key={d} className={date === d ? "chip-on" : "chip-off"} onClick={() => setDate(d)}>
                {d === today ? "Hoje" : formatDateBR(d).slice(0, 5)}
              </button>
            ))}
          </div>
        </div>

        {members.length === 0 ? (
          <div className="card p-5 text-center">
            <p className="text-slate-600">A lista de membros da ala ainda está vazia.</p>
            <button className="btn-primary mt-4 w-full" onClick={() => setEditing(true)}>
              <UserPlus className="h-5 w-5" /> Incluir nomes
            </button>
          </div>
        ) : !hasSheet ? (
          <div className="card p-5 text-center">
            <p className="text-slate-600">A chamada de {formatDateBR(date)} ainda não foi feita.</p>
            <button className="btn-primary mt-4 w-full" onClick={() => navigate("chamada", { ala: wardId, data: date })}>
              <ListChecks className="h-5 w-5" /> Fazer a chamada
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2">
              {tile("vieram", count.vieram, "Vieram", "bg-emerald-50 text-emerald-700 ring-2 ring-emerald-200")}
              {tile("faltaram", count.faltaram, "Faltaram", "bg-red-50 text-red-700 ring-2 ring-red-200")}
              {tile("naosei", count.naosei, "Não sei", "bg-slate-100 text-slate-700 ring-2 ring-slate-300")}
              {tile("semanas", count.semanas, "3+ semanas", "bg-amber-50 text-amber-800 ring-2 ring-amber-200")}
            </div>
            {count.outra > 0 && (
              <button aria-pressed={filter === "outra"} onClick={() => setFilter("outra")} className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold text-sky-800 ${filter === "outra" ? "bg-sky-50 ring-2 ring-sky-300" : "bg-sky-50/60"}`}>
                <span>Foram em outra ala</span>
                <span className="text-lg font-bold">{count.outra}</span>
              </button>
            )}
            {visitors.length > 0 && (
              <div className="rounded-xl bg-sky-50/60 px-3 py-2 text-sm text-sky-800">
                <b>+ {visitors.length} {visitors.length === 1 ? "visitante" : "visitantes"}</b>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {visitors.map((v, i) => <li key={i} className="truncate">{v.name} · {visitorTag(v)}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs text-slate-400">
              {filter === "semanas" ? "Faltaram 3 ou mais domingos seguidos." : filter === "naosei" ? "Ninguém marcou se vieram ou não." : `Domingo ${formatDateBR(date)}.`} Bolinhas: últimos {upto.length} domingos.
            </p>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input className="input pl-10" placeholder="Pesquisar nome…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Pesquisar nome" />
            </div>

            <ul className="card divide-y divide-slate-100 px-4">
              {list.length === 0 && <li className="py-6 text-center text-sm text-slate-500">Ninguém nesta lista.</li>}
              {list.map((r) => (
                <li key={r.id}>
                  <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setOpen(r)}>
                    <StatusIcon s={r.status} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800">{r.name}</span>
                      {r.awayWards && <span className="block text-xs font-semibold text-sky-700">Foi em {wardNames(r.awayWards)}</span>}
                      <span className="mt-1 flex gap-1" aria-hidden="true">{r.history.map((h, i) => <Dot key={i} m={h} />)}</span>
                    </span>
                    {r.absentStreak >= 3 ? (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{r.absentStreak} seguidas</span>
                    ) : (
                      <span className="shrink-0 text-xs text-slate-400">{r.present}/{r.marked}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn-secondary w-full" onClick={() => navigate("chamada", { ala: wardId, data: date })}>
              <ListChecks className="h-5 w-5" /> Corrigir a chamada de {formatDateBR(date).slice(0, 5)}
            </button>
          </>
        )}
        <p className="pb-2 text-center text-xs text-slate-400">{mode === "demo" ? "Nomes fictícios. " : "Só o bispado e a secretaria desta ala e o administrador veem estes nomes. "}O app mostra só quem veio e quem faltou, sem presumir motivos.</p>
      </div>

      <EditList open={editing} onClose={() => setEditing(false)} wardId={wardId} members={members} onChanged={reload} />

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ""}>
        {open && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Veio em <b className="text-navy-700">{open.present}</b> de {open.marked} domingos marcados.
              {open.absentStreak >= 2 && <> Está há <b className="text-red-600">{open.absentStreak} domingos</b> sem vir.</>}
            </p>
            <ul className="divide-y divide-slate-100">
              {[...upto].reverse().map((d, i) => {
                const h = open.history[open.history.length - 1 - i];
                return (
                  <li key={d} className="flex items-center justify-between py-2 text-sm">
                    <span>{formatDateBR(d)}</span>
                    <span className={h === "P" ? "font-semibold text-emerald-600" : h === "V" ? "font-semibold text-sky-700" : h === "A" ? "font-semibold text-red-600" : "text-slate-400"}>
                      {h === "P" ? "Veio" : h === "V" ? `Foi em ${away[d]?.[open.id] ? wardNames(away[d][open.id]) : "outra ala"}` : h === "A" ? "Faltou" : h === null ? "Sem chamada" : "Não sei"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Incluir nomes (um por linha) e tirar nomes da lista. */
function EditList({ open, onClose, wardId, members, onChanged }: { open: boolean; onClose(): void; wardId: WardId; members: Member[]; onChanged(): void }) {
  const { source, toast } = useApp();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Member | null>(null);
  const [q, setQ] = useState("");
  const parsed = parseNames(text, members.map((m) => m.name));

  async function add() {
    if (!source || parsed.names.length === 0) return;
    setBusy(true);
    try {
      await source.addMembers(wardId, parsed.names);
      toast(`${parsed.names.length} ${parsed.names.length === 1 ? "nome incluído" : "nomes incluídos"}.`);
      setText("");
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(m: Member) {
    if (!source) return;
    setBusy(true);
    try {
      await source.removeMember(m.id);
      toast(`${m.name} saiu da lista.`);
      setConfirm(null);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const nq = normalize(q.trim());
  const shown = members.filter((m) => !nq || normalize(m.name).includes(nq));

  return (
    <Modal open={open} onClose={onClose} title="Editar lista de membros">
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="novos-nomes">Incluir nomes (um por linha)</label>
          <textarea id="novos-nomes" className="input min-h-28" placeholder={"Ana Souza\nBruno Lima\n…"} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">
            Dá para colar a lista inteira de uma vez.
            {parsed.duplicates > 0 && ` ${parsed.duplicates} já ${parsed.duplicates === 1 ? "estava" : "estavam"} na lista e ${parsed.duplicates === 1 ? "será ignorado" : "serão ignorados"}.`}
          </p>
          <button className="btn-primary mt-2 w-full" disabled={busy || parsed.names.length === 0} onClick={add}>
            <UserPlus className="h-5 w-5" /> Incluir {parsed.names.length > 0 ? parsed.names.length : ""} {parsed.names.length === 1 ? "nome" : "nomes"}
          </button>
        </div>

        {members.length > 0 && (
          <div>
            <div className="label">Na lista ({members.length})</div>
            {members.length > 8 && <input className="input mb-2" placeholder="Pesquisar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pesquisar na lista" />}
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {shown.map((m) => (
                <li key={m.id} className="flex items-center gap-2 py-2">
                  <span className="flex-1 truncate text-sm">{m.name}</span>
                  {confirm?.id === m.id ? (
                    <>
                      <button className="rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white" disabled={busy} onClick={() => remove(m)}>Tirar</button>
                      <button className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold" onClick={() => setConfirm(null)}>Cancelar</button>
                    </>
                  ) : (
                    <button className="rounded-full p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Tirar ${m.name}`} onClick={() => setConfirm(m)}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-slate-500">Ao tirar um nome, o histórico de presença dessa pessoa também é apagado.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Administrador: envia a lista inicial de uma ala sem ver os nomes depois. */
function AdminImport({ wards }: { wards: WardId[] }) {
  const { source, toast } = useApp();
  const [wardId, setWardId] = useState<WardId>(wards[0]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState<Partial<Record<WardId, number>>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const parsed = parseNames(text, []);
  const current = counts[wardId] ?? 0;

  const loadCounts = useCallback(async () => {
    if (!source) return;
    try {
      setCounts(await source.memberCounts());
    } catch {
      /* sem conexão: mantém o que tinha */
    }
  }, [source]);
  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  async function send() {
    if (!source || parsed.names.length === 0) return;
    setBusy(true);
    try {
      await source.addMembers(wardId, parsed.names);
      toast(`Lista enviada para a ala ${wardName(wardId)}.`);
      setText("");
      await loadCounts();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function clear() {
    if (!source) return;
    setBusy(true);
    try {
      const n = await source.clearMembers(wardId);
      toast(`${n} nomes apagados da ala ${wardName(wardId)}.`);
      setConfirmClear(false);
      await loadCounts();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 p-5">
      <header className="flex items-center gap-2">
        <button className="rounded-full p-2 hover:bg-slate-100" onClick={() => navigate("ajustes")} aria-label="Voltar">
          <ArrowLeft className="h-6 w-6 text-navy-700" />
        </button>
        <h1 className="text-2xl font-bold">Listas de membros</h1>
      </header>
      <InfoBox>Envie a lista de nomes de cada ala. Depois de enviada, o bispado e a secretaria da ala veem os nomes e podem incluir ou tirar pessoas. Nomes que já estão na lista são ignorados.</InfoBox>
      <div className="-mx-5 overflow-x-auto px-5">
        <div className="flex gap-2">
          {WARDS.filter((w) => wards.includes(w.id)).map((w) => (
            <button key={w.id} className={wardId === w.id ? "chip-on" : "chip-off"} onClick={() => { setWardId(w.id); setConfirmClear(false); }}>
              {w.name} <span className="opacity-70">({counts[w.id] ?? 0})</span>
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-slate-600">
        A ala {wardName(wardId)} tem <b className="text-navy-700">{current}</b> {current === 1 ? "nome" : "nomes"} na lista.
      </p>
      <textarea className="input min-h-48" placeholder="Um nome por linha" value={text} onChange={(e) => setText(e.target.value)} aria-label="Nomes" />
      <button className="btn-primary w-full" disabled={busy || parsed.names.length === 0} onClick={send}>
        <UserPlus className="h-5 w-5" /> Enviar {parsed.names.length || ""} nomes para {wardName(wardId)}
      </button>
      {current > 0 &&
        (!confirmClear ? (
          <button className="btn-ghost w-full text-red-600" disabled={busy} onClick={() => setConfirmClear(true)}>
            <Trash2 className="h-5 w-5" /> Apagar a lista de {wardName(wardId)}
          </button>
        ) : (
          <div className="card space-y-3 p-4">
            <p className="text-sm text-slate-700">
              Apagar os <b>{current} nomes</b> da ala {wardName(wardId)} e todas as chamadas por nome dessa ala? Os números de presença lançados não são apagados.
            </p>
            <div className="flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirmClear(false)}>Cancelar</button>
              <button className="btn-danger flex-1" disabled={busy} onClick={clear}>Apagar</button>
            </div>
          </div>
        ))}
    </div>
  );
}
