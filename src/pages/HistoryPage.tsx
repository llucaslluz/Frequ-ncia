import { ChevronRight, CloudOff, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatDateBR, formatMonth, lastSunday, monthOf, sundaysBetween, sundayOrdinal } from "../../shared/dates";
import { canWrite } from "../../shared/permissions";
import type { AuditEntry, MeetingRecord } from "../../shared/types";
import { WARDS, wardName } from "../../shared/wards";
import { CorrectionModal } from "../components/CorrectionModal";
import { Card, fmt, InfoBox, PageHeader, ScopeSelect, Totals } from "../components/ui";
import { useApp, useScopeWards } from "../data/store";
import { navigate } from "../router";

export default function HistoryPage() {
  const { snapshot, today, user, source, scope } = useApp();
  const wards = useScopeWards();
  const years = useMemo(() => {
    const ys = new Set(snapshot.meetings.map((m) => m.date.slice(0, 4)));
    ys.add(today.slice(0, 4));
    return [...ys].sort().reverse();
  }, [snapshot.meetings, today]);
  const [year, setYear] = useState(today.slice(0, 4));
  const [tab, setTab] = useState<"lancamentos" | "alteracoes">("lancamentos");
  const [editing, setEditing] = useState<MeetingRecord | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);

  useEffect(() => {
    if (tab === "alteracoes") source?.audit().then(setAudit).catch(() => setAudit([]));
  }, [tab, source, snapshot]);

  const end = year === today.slice(0, 4) ? lastSunday(today) : `${year}-12-31`;
  const sundays = sundaysBetween(`${year}-01-01`, end).reverse();
  const byKey = new Map(snapshot.meetings.map((m) => [`${m.wardId}|${m.date}`, m]));
  const months = [...new Set(sundays.map(monthOf))];

  return (
    <div>
      <PageHeader title="Histórico" />
      <div className="space-y-5 px-5">
        <ScopeSelect />
        <div className="flex gap-2">
          <button className={tab === "lancamentos" ? "chip-on" : "chip-off"} onClick={() => setTab("lancamentos")}>Lançamentos</button>
          <button className={tab === "alteracoes" ? "chip-on" : "chip-off"} onClick={() => setTab("alteracoes")}>Correções</button>
          {tab === "lancamentos" && (
            <select aria-label="Ano" className="ml-auto rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold" value={year} onChange={(e) => setYear(e.target.value)}>
              {years.map((y) => <option key={y}>{y}</option>)}
            </select>
          )}
        </div>

        {tab === "lancamentos" &&
          months.map((m) => {
            const ms = sundays.filter((d) => monthOf(d) === m);
            return (
              <section key={m}>
                <h2 className="mb-1 px-1 text-sm font-semibold text-slate-500">{formatMonth(m).replace(/^./, (c) => c.toUpperCase())}</h2>
                <ul className="card divide-y divide-slate-100 px-4">
                  {ms.map((d) => {
                    const recs = wards.map((w) => byKey.get(`${w}|${d}`)).filter(Boolean) as MeetingRecord[];
                    const missing = wards.filter((w) => !byKey.has(`${w}|${d}`));
                    const total = recs.reduce((a, b) => a + b.attendance, 0);
                    const baptisms = recs.reduce((a, b) => a + b.baptisms, 0);
                    return (
                      <li key={d}>
                        <SundayRow
                          date={d}
                          recs={recs}
                          wards={wards}
                          total={total}
                          baptisms={baptisms}
                          missing={missing}
                          onEdit={(r) => user && canWrite(user, r.wardId) && setEditing(r)}
                        />
                      </li>                    );
                  })}
                </ul>
              </section>
            );
          })}

        {tab === "alteracoes" && (
          <Card title="Registro de alterações">
            {audit.filter((a) => scope === "estaca" || a.wardId === scope).length === 0 ? (
              <InfoBox>Nenhuma alteração registrada ainda. Toda criação, correção ou exclusão aparece aqui, com data, usuário e motivo.</InfoBox>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {audit
                  .filter((a) => scope === "estaca" || a.wardId === scope)
                  .slice(0, 200)
                  .map((a) => (
                    <li key={a.id} className="py-2">
                      <div className="font-semibold text-navy-700">
                        {a.action[0].toUpperCase() + a.action.slice(1)} · {wardName(a.wardId)} · {formatDateBR(a.date)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {new Date(a.at).toLocaleString("pt-BR")} · {a.userEmail}
                      </div>
                      {a.before && <div className="text-xs">Antes: {describe(a.before)}</div>}
                      {a.after && <div className="text-xs">Depois: {describe(a.after)}</div>}
                      {a.reason && <div className="text-xs italic">Motivo: {a.reason}</div>}
                    </li>
                  ))}
              </ul>
            )}
          </Card>
        )}
      </div>
      <CorrectionModal record={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function describe(json: string): string {
  try {
    const o = JSON.parse(json);
    const parts: string[] = [];
    if ("attendance" in o) parts.push(`${o.attendance} presentes`);
    if ("baptisms" in o) parts.push(`${o.baptisms} batismo(s)`);
    if ("distinctPeople" in o) parts.push(`${o.distinctPeople} pessoas diferentes`);
    return parts.join(", ");
  } catch {
    return json;
  }
}

function MissingButton({ wardId, date, compact = false }: { wardId: MeetingRecord["wardId"]; date: string; compact?: boolean }) {
  const { user } = useApp();
  const can = user && canWrite(user, wardId);
  if (compact) return can ? <button className="font-semibold text-amber-600" onClick={() => navigate("registrar", { ala: wardId, data: date })}>lançar</button> : <span className="text-amber-600">pendente</span>;
  return can ? (
    <button className="flex w-full items-center gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm font-semibold text-amber-800" onClick={() => navigate("registrar", { ala: wardId, data: date })}>
      <Plus className="h-4 w-4" /> Lançar <ChevronRight className="ml-auto h-4 w-4" />
    </button>
  ) : (
    <span className="text-sm font-semibold text-amber-700">Não lançado</span>
  );
}

function SundayRow({ date, recs, wards, total, missing, onEdit }: {
  date: string; recs: MeetingRecord[]; wards: MeetingRecord["wardId"][]; total: number; baptisms: number; missing: MeetingRecord["wardId"][]; onEdit(r: MeetingRecord): void;
}) {
  const [open, setOpen] = useState(false);
  const single = wards.length === 1;
  const day = (
    <span className="w-10 shrink-0 text-center">
      <span className="block text-lg font-bold leading-none text-navy-700">{date.slice(8)}</span>
      <span className="text-[11px] text-slate-400">{sundayOrdinal(date)}º</span>
    </span>
  );
  if (single) {
    const r = recs[0];
    if (!r) return <div className="flex items-center gap-3 py-3">{day}<span className="flex-1"><MissingButton wardId={wards[0]} date={date} /></span></div>;
    return (
      <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => onEdit(r)}>
        {day}
        <span className="flex-1 text-sm text-slate-500">
          {r.baptisms > 0 && <span className="mr-2 text-amber-700">{r.baptisms} batismo(s)</span>}
          {r.pending && <CloudOff className="inline h-4 w-4 text-slate-400" aria-label="Aguardando envio" />}
          {r.notes && <span className="block truncate text-xs">{r.notes}</span>}
        </span>
        <Totals r={r} />
        <Pencil className="h-4 w-4 text-slate-300" />
      </button>
    );
  }
  return (
    <div>
      <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        {day}
        <span className="flex-1 text-sm">
          {missing.length > 0 ? <span className="text-amber-600">{missing.length} {missing.length === 1 ? "pendente" : "pendentes"}</span> : <span className="text-slate-400">todas as alas</span>}
          
        </span>
        <span className="text-xl font-bold text-navy-700">{recs.length ? fmt(total) : "—"}</span>
        <ChevronRight className={`h-4 w-4 text-slate-300 transition ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ul className="mb-3 ml-[52px] space-y-1 text-sm">
          {WARDS.filter((w) => wards.includes(w.id)).map((w) => {
            const r = recs.find((x) => x.wardId === w.id);
            return (
              <li key={w.id} className="flex items-center justify-between">
                <span className="text-slate-600">{w.name}</span>
                {r ? (
                  <button className="font-semibold text-navy-700" onClick={() => onEdit(r)}>
                    {fmt(r.attendance)}
                    {r.nameCount != null && <span className="ml-1.5 text-xs font-medium text-sky-700">{r.counted === false ? "por nome" : `· ${fmt(r.nameCount)} por nome`}</span>}
                  </button>
                ) : <MissingButton wardId={w.id} date={date} compact />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
