import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { addMonths, formatDayMonth, formatMonth, monthOf, sundaysInMonth } from "../../shared/dates";
import { canSeeNames } from "../../shared/permissions";
import type { WardId } from "../../shared/types";
import { WARDS } from "../../shared/wards";
import { NaoApurado } from "../components/ui";
import { useApp } from "../data/store";
import { useNames } from "../data/useNames";
import { peopleByAttendance, type PeopleGroup } from "../lib/members";
import { normalizeName } from "../lib/text";
import { navigate } from "../router";

const GROUPS: { id: PeopleGroup; label: string; on: string; bar: string }[] = [
  { id: "sempre", label: "Vieram sempre", on: "bg-emerald-50 text-emerald-700 ring-2 ring-emerald-300", bar: "bg-emerald-500" },
  { id: "rodizio", label: "Rodízio", on: "bg-amber-50 text-amber-800 ring-2 ring-amber-300", bar: "bg-amber-400" },
  { id: "nenhum", label: "Não vieram", on: "bg-red-50 text-red-700 ring-2 ring-red-300", bar: "bg-red-400" },
];

/** Relatório por pessoas: quem veio sempre, quem faz rodízio e quem não veio, com a lista de nomes. */
export default function PeopleReport() {
  const { user, wards, today, scope } = useApp();
  const nameWards = user ? wards.filter((w) => canSeeNames(user, w)) : [];
  const [wardId, setWardId] = useState<WardId | undefined>(scope !== "estaca" && nameWards.includes(scope) ? scope : nameWards[0]);
  const monthsList = useMemo(() => [0, 1, 2, 3].map((i) => addMonths(monthOf(today), -i)), [today]);
  const [month, setMonth] = useState(monthsList[0]);
  const [group, setGroup] = useState<PeopleGroup>("rodizio");
  const [times, setTimes] = useState<number | null>(null);
  const [missing, setMissing] = useState<"todos" | "ausentes" | "pendentes">("todos");
  const [query, setQuery] = useState("");
  const sundays = useMemo(() => sundaysInMonth(month).filter((d) => d <= today), [month, today]);
  const { members, sheets, loading, error } = useNames(wardId, sundays);
  const data = useMemo(() => peopleByAttendance(members, sheets, sundays), [members, sheets, sundays]);

  if (!wardId) return null;
  const count = (g: PeopleGroup) => data?.people.filter((p) => p.group === g).length ?? 0;
  const total = data?.people.length ?? 0;
  const q = normalizeName(query);
  const list = (data?.people ?? [])
    .filter((p) => p.group === group && (group !== "rodizio" || times === null || p.present === times) && (!q || normalizeName(p.name).includes(q)))
    .filter((p) => group !== "nenhum" || missing === "todos" || (missing === "ausentes" ? p.absent > 0 : p.absent === 0))
    .sort((a, b) => b.present - a.present || b.absent - a.absent || a.name.localeCompare(b.name, "pt-BR"));
  const none = (data?.people ?? []).filter((p) => p.group === "nenhum");
  const missingOptions = [
    { id: "todos" as const, label: "Todos", n: none.length },
    { id: "ausentes" as const, label: "Ausentes", n: none.filter((p) => p.absent > 0).length },
    { id: "pendentes" as const, label: "Pendentes", n: none.length - none.filter((p) => p.absent > 0).length },
  ];
  const timesOptions = data ? Array.from({ length: Math.max(0, data.sundays.length - 1) }, (_, i) => data.sundays.length - 1 - i) : [];

  return (
    <div className="space-y-4">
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
          {monthsList.map((m) => (
            <button key={m} className={`${month === m ? "chip-on" : "chip-off"} capitalize`} onClick={() => { setMonth(m); setTimes(null); }}>
              {formatMonth(m).split(" ")[0]}
            </button>
          ))}
        </div>
      </div>

      {loading && !data ? (
        <p className="py-8 text-center text-slate-500">Carregando…</p>
      ) : error ? (
        <p className="py-8 text-center text-slate-500">{error}</p>
      ) : !data ? (
        <div className="card space-y-3 p-5 text-center">
          <NaoApurado />
          <p className="text-sm text-slate-500">Nenhuma chamada por nome em {formatMonth(month)}.</p>
          <button className="btn-primary w-full" onClick={() => navigate("registrar", { ala: wardId })}>Fazer a chamada</button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {GROUPS.map((g) => (
              <button key={g.id} aria-pressed={group === g.id} onClick={() => { setGroup(g.id); setTimes(null); }} className={`rounded-2xl px-1 py-4 text-center transition ${group === g.id ? g.on : "bg-slate-50 text-slate-500"}`}>
                <div className="text-3xl font-bold leading-none">{count(g.id)}</div>
                <div className="mt-1.5 text-xs font-semibold">{g.label}</div>
              </button>
            ))}
          </div>
          {total > 0 && (
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={GROUPS.map((g) => `${g.label}: ${count(g.id)}`).join("; ")}>
              {GROUPS.map((g) => <div key={g.id} className={g.bar} style={{ width: `${(count(g.id) / total) * 100}%` }} />)}
            </div>
          )}
          <p className="text-xs text-slate-400">
            {data.sundays.length} {data.sundays.length === 1 ? "domingo" : "domingos"} com chamada: {data.sundays.map(formatDayMonth).join(", ")}
          </p>

          {group === "rodizio" && timesOptions.length > 1 && (
            <div className="-mx-5 overflow-x-auto px-5">
              <div className="flex gap-2">
                <button className={times === null ? "chip-on" : "chip-off"} onClick={() => setTimes(null)}>Todos</button>
                {timesOptions.map((n) => (
                  <button key={n} className={times === n ? "chip-on" : "chip-off"} onClick={() => setTimes(n)}>
                    {n} {n === 1 ? "domingo" : "domingos"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {group === "nenhum" && (
            <div className="flex gap-2">
              {missingOptions.map((o) => (
                <button key={o.id} aria-pressed={missing === o.id} className={missing === o.id ? "chip-on" : "chip-off"} onClick={() => setMissing(o.id)}>
                  {o.label} · {o.n}
                </button>
              ))}
            </div>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input className="input pl-10" placeholder="Pesquisar nome…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Pesquisar nome" />
          </div>

          <ul className="card divide-y divide-slate-100 px-4">
            {list.length === 0 && <li className="py-6 text-center text-sm text-slate-500">Ninguém nesta lista.</li>}
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-800">{p.name}</span>
                  <span className="mt-1 flex gap-1" aria-hidden="true">
                    {p.marks.map((m, i) => <span key={i} className={`h-2.5 w-2.5 rounded-full ${m === "P" ? "bg-emerald-500" : m === "A" ? "bg-red-400" : "bg-slate-200"}`} />)}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-slate-500">{p.present} de {data.sundays.length}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
