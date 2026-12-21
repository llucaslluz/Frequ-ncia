import { ArrowLeft, Check, Circle, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { addDays, formatDateBR, isSunday, lastSunday, monthOf, sundaysInMonth } from "../../shared/dates";
import { canSeeNames, canWrite } from "../../shared/permissions";
import { regularityFromCounts } from "../../shared/regularity";
import type { Marks, Visitor, WardId } from "../../shared/types";
import { WARDS, wardName, wardNames } from "../../shared/wards";
import { InfoBox } from "../components/ui";
import Visitors from "../components/Visitors";
import { DuplicateError } from "../data/source";
import { useApp } from "../data/store";
import { useNames } from "../data/useNames";
import { navigate } from "../router";

type Status = "P" | "A" | undefined;
type Filter = "todos" | "P" | "A" | "pendentes";

/** Remove acentos e caixa para a pesquisa instantânea. */
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const draftKey = (w: string, d: string) => `freq:rascunho:${w}|${d}`;

const FREQUENT_WEEKS = 8;

export default function ChamadaPage({ params, embedded = false, ward, date: keptDate, onWard, onDate }: { params: URLSearchParams; embedded?: boolean; ward?: WardId; date?: string; onWard?(w: WardId): void; onDate?(d: string): void }) {
  const { mode, user, today, snapshot, saveMeeting, saveRegularity, toast, wards, source } = useApp();
  const nameWards = user ? wards.filter((w) => canSeeNames(user, w) && canWrite(user, w)) : [];
  const pWard = ward ?? (params.get("ala") as WardId | null);
  const [wardId, setWardIdRaw] = useState<WardId | undefined>(pWard && nameWards.includes(pWard) ? pWard : nameWards[0]);
  const pDate = keptDate ?? params.get("data");
  const [date, setDateRaw] = useState(pDate && isSunday(pDate) && pDate <= today ? pDate : lastSunday(today));
  const setWardId = (w: WardId) => { setWardIdRaw(w); onWard?.(w); };
  const setDate = (d: string) => { setDateRaw(d); onDate?.(d); };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const [busy, setBusy] = useState(false);
  const [marks, setMarks] = useState<Marks>({});
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  // Carrega também os 8 domingos anteriores, para pôr no começo quem costuma vir.
  const dates = useMemo(() => [date, ...Array.from({ length: FREQUENT_WEEKS }, (_, i) => addDays(date, -7 * (i + 1)))], [date]);
  const recent = useMemo(() => [0, 1, 2, 3].map((i) => addDays(lastSunday(today), -7 * i)), [today]);
  const { members, sheets, away, loading, error } = useNames(wardId, dates);
  const [visitors, setVisitors] = useState<Visitor[]>([]);

  // Visitantes do domingo (são gravados na hora em que entram ou saem da lista).
  useEffect(() => {
    if (!wardId || !source) return;
    let live = true;
    setVisitors([]);
    // Versões anteriores guardavam os visitantes só no aparelho até o Salvar: grava o que tiver ficado para trás.
    const oldKey = `freq:rascunho-visitantes:${wardId}|${date}`;
    let old: Visitor[] | null = null;
    try {
      old = JSON.parse(localStorage.getItem(oldKey) ?? "null");
    } catch {
      old = null;
    }
    if (Array.isArray(old) && old.length > 0) {
      setVisitors(old);
      setDirty(true);
      source.saveVisitors(wardId, date, old).then(() => localStorage.removeItem(oldKey)).catch(() => undefined);
    } else source.visitors(wardId, [date]).then((r) => live && setVisitors(r[date] ?? [])).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [wardId, date, source]);

  // Começa pelo rascunho (se houver) ou pela chamada já salva.
  useEffect(() => {
    if (!wardId || loading) return;
    let draft: Marks | null = null;
    try {
      draft = JSON.parse(localStorage.getItem(draftKey(wardId, date)) ?? "null");
    } catch {
      draft = null;
    }
    setMarks(draft ?? sheets[date] ?? {});
    setDirty(!!draft);
    setSaved(false);
  }, [wardId, date, sheets, loading]);

  const counts = useMemo(() => {
    let p = 0;
    let a = 0;
    for (const m of members) {
      if (marks[m.id] === "P") p++;
      // Quem foi em outra ala não esteve nesta: entra nos ausentes, identificado em azul.
      else if (marks[m.id] === "A" || away[date]?.[m.id]) a++;
    }
    return { p, a, pend: members.length - p - a, total: members.length };
  }, [members, marks, away, date]);

  if (!wardId) {
    return (
      <div className="p-5">
        <InfoBox>A chamada por nome é feita pelo bispado ou pela secretaria de cada ala. A estaca e o administrador veem apenas os números.</InfoBox>
      </div>
    );
  }

  const update = (next: Marks) => {
    setMarks(next);
    setDirty(true);
    localStorage.setItem(draftKey(wardId, date), JSON.stringify(next));
  };
  // Visitante é gravado na hora: assim a ala de origem já vê "Foi em…" sem depender do botão Salvar.
  const updateVisitors = async (next: Visitor[]) => {
    const wasSaved = isSaved;
    setVisitors(next);
    if (!source) return;
    try {
      await source.saveVisitors(wardId, date, next);
      // Chamada já salva: o total do domingo acompanha os visitantes. Senão, o Salvar cuida do total.
      if (wasSaved) await finish(next);
    } catch (e) {
      toast((e as Error).message, "erro");
    }
  };
  const total = counts.p + visitors.length;
  const cycle = (id: string) => {
    const next = { ...marks };
    const cur: Status = next[id];
    if (cur === undefined) next[id] = "P";
    else if (cur === "P") next[id] = "A";
    else delete next[id];
    update(next);
  };
  const markRestAbsent = () => {
    const next = { ...marks };
    members.forEach((m) => {
      if (!next[m.id] && !away[date]?.[m.id]) next[m.id] = "A";
    });
    update(next);
  };

  const q = normalize(query.trim());
  const frequent = useMemo(() => {
    const ids = new Set<string>();
    for (const d of dates.slice(1)) for (const [id, v] of Object.entries(sheets[d] ?? {})) if (v === "P") ids.add(id);
    return ids;
  }, [dates, sheets]);
  const grouped = frequent.size > 0;
  const list = members
    .map((m) => ({ ...m, s: marks[m.id] as Status, freq: frequent.has(m.id) }))
    .sort((a, b) => Number(b.freq) - Number(a.freq) || a.name.localeCompare(b.name, "pt-BR"))
    .filter((x) => !q || normalize(x.name).includes(q))
    .filter((x) => {
      const out = x.s !== "P" && !!away[date]?.[x.id];
      return filter === "todos" || (filter === "pendentes" ? x.s === undefined && !out : filter === "A" ? x.s === "A" || out : x.s === "P");
    });

  const isSaved = !dirty && (saved || !!sheets[date]);

  const finish = async (list: Visitor[] = visitors) => {
    const total = counts.p + list.length;
    if (!source) return;
    setBusy(true);
    try {
      await source.saveMarks(wardId, date, marks);
      await source.saveVisitors(wardId, date, list);
      localStorage.removeItem(draftKey(wardId, date));
      setDirty(false);
      setSaved(true);
      const existing = snapshot.meetings.find((m) => m.wardId === wardId && m.date === date);
      const input = { wardId, date, attendance: total, baptisms: existing?.baptisms ?? 0, notes: existing?.notes ?? "" };
      const reason = "Atualizado pela chamada por nome";
      if (!existing || existing.attendance !== total) {
        try {
          await saveMeeting(input, existing ? { expectedVersion: existing.version, reason } : undefined);
        } catch (e) {
          if (!(e instanceof DuplicateError)) throw e;
          await saveMeeting(input, { expectedVersion: e.existing.version, reason });
        }
      }
      // Se todos os domingos do mês têm chamada, apura a regularidade automaticamente.
      const month = monthOf(date);
      const sundays = sundaysInMonth(month);
      let msg = `Chamada salva: ${total} presentes${list.length ? ` (${list.length} ${list.length === 1 ? "visitante" : "visitantes"})` : ""}.`;
      if (sundays[sundays.length - 1] <= today) {
        const all = await source.marks(wardId, sundays);
        if (sundays.every((d) => all[d])) {
          const perPerson = members.map((m) => sundays.filter((d) => all[d][m.id] === "P").length);
          const r = regularityFromCounts(wardId, month, sundays.length, perPerson, user!.email);
          await saveRegularity({ wardId, month, sundays: r.sundays, distinctPeople: r.distinctPeople, distribution: r.distribution, source: "chamada" });
          msg += " Regularidade do mês apurada.";
        }
      }
      toast(msg);
    } catch (e) {
      toast((e as Error).message, "erro");
    } finally {
      setBusy(false);
    }
  };

  let lastLetter = "";
  let lastFreq: boolean | null = null;

  return (
    <div>
      {!embedded && (
        <header className="flex items-center gap-2 px-4 pt-4">
          <button className="rounded-full p-2 hover:bg-slate-100" onClick={() => navigate("registrar", { ala: wardId, data: date })} aria-label="Voltar">
            <ArrowLeft className="h-6 w-6 text-navy-700" />
          </button>
          <div>
            <h1 className="text-2xl font-bold">Chamada por nome</h1>
            <p className="text-sm text-slate-500">{wardName(wardId)} · {formatDateBR(date)}{mode === "demo" ? " · nomes fictícios" : ""}</p>
          </div>
        </header>
      )}

      <div className={`space-y-3 ${embedded ? "" : "px-4 pt-3"}`}>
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
          <div className="flex items-center gap-2">
            {recent.map((d) => (
              <button key={d} className={date === d ? "chip-on" : "chip-off"} onClick={() => setDate(d)}>
                {d === today ? "Hoje" : formatDateBR(d).slice(0, 5)}
              </button>
            ))}
            {!recent.includes(date) && <span className="chip-on">{formatDateBR(date).slice(0, 5)}</span>}
            <label className="chip-off relative cursor-pointer whitespace-nowrap">
              Outra data
              <input
                type="date"
                className="absolute inset-0 opacity-0"
                aria-label="Domingo da chamada"
                value={date}
                max={today}
                onChange={(e) => e.target.value && setDate(isSunday(e.target.value) ? e.target.value : lastSunday(e.target.value))}
              />
            </label>
          </div>
        </div>
      </div>

      {error && <div className={embedded ? "pt-3" : "px-4 pt-3"}><InfoBox tone="error">{error}</InfoBox></div>}
      {!loading && members.length === 0 && !error && (
        <div className={embedded ? "pt-3" : "px-4 pt-3"}>
          <InfoBox>A lista de membros desta ala está vazia. Cadastre os nomes em “Quem faltou” → Editar lista.</InfoBox>
          <button className="btn-secondary mt-3 w-full" onClick={() => navigate("membros", { ala: wardId, editar: "1" })}>Cadastrar nomes</button>
        </div>
      )}

      {members.length > 0 && (
        <>
          <div className={`sticky top-0 z-30 mt-3 space-y-2 border-b border-slate-200 bg-white/95 py-3 backdrop-blur ${embedded ? "-mx-5 px-5" : "px-4"}`}>
            <div className="grid grid-cols-4 gap-2 text-center" aria-live="polite">
              <Counter label="Presentes" value={counts.p} cls="bg-emerald-50 text-emerald-700 border-emerald-200" on={filter === "P"} onClick={() => setFilter(filter === "P" ? "todos" : "P")} />
              <Counter label="Ausentes" value={counts.a} cls="bg-red-50 text-red-700 border-red-200" on={filter === "A"} onClick={() => setFilter(filter === "A" ? "todos" : "A")} />
              <Counter label="Pendentes" value={counts.pend} cls="bg-slate-100 text-slate-600 border-slate-200" on={filter === "pendentes"} onClick={() => setFilter(filter === "pendentes" ? "todos" : "pendentes")} />
              <Counter label="Total" value={counts.total} cls="bg-petrol-50 text-petrol-700 border-petrol-100" on={filter === "todos"} onClick={() => setFilter("todos")} />
            </div>
            {visitors.length > 0 && (
              <button className="block w-full rounded-xl bg-sky-50 px-3 py-1.5 text-left text-sm text-sky-800" onClick={() => { setFilter("todos"); setQuery(""); window.scrollTo({ top: 0 }); }}>
                <b>+ {visitors.length} {visitors.length === 1 ? "visitante" : "visitantes"}</b>
                <span className="block truncate text-xs">{visitors.map((v) => v.name).join(", ")}</span>
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input className="input pl-10" placeholder="Pesquisar nome…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Pesquisar nome" />
              {query && (
                <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400" onClick={() => setQuery("")} aria-label="Limpar pesquisa">
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>

          <div className={embedded ? "pt-2" : "px-4 pt-2"}>
            {!q && filter === "todos" && <Visitors wardId={wardId} list={visitors} onChange={updateVisitors} />}
            {list.length === 0 && <InfoBox>Nenhum nome encontrado.</InfoBox>}
            <ul>
              {list.map((x) => {
                const letter = normalize(x.name[0]).toUpperCase();
                const section = grouped && !q && x.freq !== lastFreq ? (x.freq ? "Costumam vir" : "Demais membros") : null;
                if (section) lastLetter = "";
                lastFreq = x.freq;
                const awayIn = x.s !== "P" ? away[date]?.[x.id] : undefined;
                const header = !q && filter === "todos" && !(grouped && x.freq) && letter !== lastLetter ? letter : null;
                lastLetter = letter;
                return (
                  <li key={x.id}>
                    {section && <div className="mb-2 mt-4 border-b border-slate-200 pb-1 text-sm font-bold text-navy-700">{section}</div>}
                    {header && <div className="mb-1 mt-3 text-xs font-bold text-petrol-700">{header}</div>}
                    <button
                      onClick={() => cycle(x.id)}
                      aria-label={`${x.name}: ${x.s === "P" ? "presente" : awayIn ? "em outra ala" : x.s === "A" ? "ausente" : "pendente"}`}
                      className={`mb-1.5 flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition active:scale-[0.99] ${
                        x.s === "P" ? "border-emerald-200 bg-emerald-50" : awayIn ? "border-sky-200 bg-sky-50" : x.s === "A" ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${x.s === "P" ? "bg-emerald-500 text-white" : awayIn ? "bg-sky-500 text-white" : x.s === "A" ? "bg-red-500 text-white" : "bg-slate-200 text-slate-400"}`}>
                        {x.s === "P" || awayIn ? <Check className="h-5 w-5" strokeWidth={3} /> : x.s === "A" ? <X className="h-5 w-5" strokeWidth={3} /> : <Circle className="h-4 w-4" />}
                      </span>
                      <span className={`min-w-0 flex-1 text-base font-medium ${x.s === undefined && !awayIn ? "text-slate-500" : "text-slate-800"}`}>
                        {x.name}
                        {awayIn && <span className="block text-xs font-semibold text-sky-700">Foi em {wardNames(awayIn)}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4 space-y-2 pb-28">
              {counts.pend > 0 && (
                <button className="btn-secondary w-full" onClick={markRestAbsent}>Marcar os {counts.pend} pendentes como ausentes</button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button className="btn-ghost" onClick={() => navigate("membros", { ala: wardId, data: date })}>Quem faltou</button>
                <button className="btn-ghost" onClick={() => update({})}>Limpar</button>
              </div>
            </div>
          </div>

          {/* Sempre à mão, mesmo com a lista longa. */}
          <div className="fixed inset-x-0 z-30 mx-auto max-w-3xl px-4" style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom, 0px))" }}>
            <button className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-semibold shadow-lg ${isSaved ? "border border-emerald-200 bg-white text-emerald-700" : "bg-petrol-600 text-white active:bg-petrol-700"}`} disabled={busy || isSaved} onClick={() => finish()}>
              <Check className="h-5 w-5" /> {isSaved ? `Salvo · ${total} presentes` : `Salvar · ${total} presentes`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Counter({ label, value, cls, on, onClick }: { label: string; value: number; cls: string; on: boolean; onClick(): void }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={`rounded-2xl border px-1 py-2 ${cls} ${on ? "ring-2 ring-petrol-500" : ""}`}>
      <div className="text-2xl font-bold leading-none">{value}</div>
      <div className="mt-1 text-[11px] font-semibold">{label}</div>
    </button>
  );
}
