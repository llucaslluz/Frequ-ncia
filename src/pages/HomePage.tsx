import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, ChevronRight, PlusCircle } from "lucide-react";
import { addDays, formatDateBR, formatDayMonth, lastSunday, monthOf } from "../../shared/dates";
import { dropAlert, pctChange, pendingSundays, summarizePeriod, totalsByDate } from "../../shared/metrics";
import { canWrite, ROLE_LABELS } from "../../shared/permissions";
import { WARDS, wardName } from "../../shared/wards";
import { SimpleArea } from "../components/charts";
import { HeroIllustration } from "../components/Illustrations";
import { Details, fmt, fmtPct, ScopeSelect } from "../components/ui";
import { useApp, useScopeWards } from "../data/store";
import { navigate } from "../router";

export default function HomePage() {
  const { user, scope, snapshot, today, setScope } = useApp();
  const wards = useScopeWards();
  const meetings = snapshot.meetings;
  const sunday = lastSunday(today);
  const month = monthOf(today);
  const scopeName = scope === "estaca" ? "Estaca Pirituba" : `Ala ${wardName(scope)}`;

  const lastWeek = meetings.filter((m) => m.date === sunday && wards.includes(m.wardId));
  const lastWeekTotal = lastWeek.reduce((a, b) => a + b.attendance, 0);
  const lastComplete = lastWeek.length === wards.length;
  const monthSum = summarizePeriod(meetings, `${month}-01`, today, wards);
  const recent = summarizePeriod(meetings, addDays(sunday, -7 * 11), sunday, wards);
  const before = summarizePeriod(meetings, addDays(sunday, -7 * 23), addDays(sunday, -7 * 12), wards);
  const change = pctChange(before.weeklyAverage, recent.weeklyAverage);

  const series = totalsByDate(meetings.filter((m) => wards.includes(m.wardId) && m.date > addDays(sunday, -7 * 12)))
    .filter((d) => d.wards === wards.length)
    .map((d) => ({ label: formatDayMonth(d.date), presentes: d.attendance }));

  const pending = wards.map((w) => ({ wardId: w, dates: pendingSundays(meetings, w, today, 8) })).filter((p) => p.dates.length);
  const drops = wards.map((w) => dropAlert(meetings, w, today)).filter((x) => x !== null);
  const myPending = user ? pending.find((p) => canWrite(user, p.wardId)) : undefined;
  const alerts = pending.length + drops.length;

  return (
    <div>
      <div className="relative">
        <HeroIllustration className="block h-28 w-full" />
      </div>
      <div className="px-5 pt-4">
        <p className="text-sm text-slate-500">{user ? ROLE_LABELS[user.role] : ""}</p>
        <h1 className="text-2xl font-bold">{scopeName}</h1>
      </div>

      <div className="space-y-5 px-5 pt-4">
        <ScopeSelect />

        <section className="card p-5">
          <p className="text-sm text-slate-500">Último domingo · {formatDateBR(sunday)}</p>
          <p className="mt-1 text-5xl font-bold tracking-tight text-navy-700">{lastWeek.length ? fmt(lastWeekTotal) : "—"}</p>
          <p className="text-sm text-slate-500">
            {lastWeek.length === 0 ? "ainda não lançado" : lastComplete ? "pessoas presentes" : `presentes · ${lastWeek.length} de ${wards.length} alas lançaram`}
          </p>
          <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-4 text-sm">
            <span className="flex-1 text-slate-600">
              Média do mês <b className="text-navy-700">{fmt(monthSum.weeklyAverage)}</b>
            </span>
            {change !== null && (
              <span className={`inline-flex items-center gap-1 font-semibold ${change > 2 ? "text-emerald-600" : change < -2 ? "text-red-600" : "text-slate-500"}`}>
                {change >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                {fmtPct(change, true)} <span className="font-normal text-slate-400">em 3 meses</span>
              </span>
            )}
          </div>
        </section>

        {myPending && (
          <button className="btn-primary w-full py-4 text-lg" onClick={() => navigate("registrar", { ala: myPending.wardId, data: myPending.dates[0] })}>
            <PlusCircle className="h-6 w-6" /> Lançar domingo {formatDateBR(myPending.dates[0]).slice(0, 5)}
          </button>
        )}

        {alerts > 0 && (
          <section className="card px-5">
            <Details
              title={`${alerts} ${alerts === 1 ? "aviso" : "avisos"}`}
              summary={[pending.length && `${pending.length} ${pending.length === 1 ? "ala com domingo pendente" : "alas com domingos pendentes"}`, drops.length && `${drops.length} com queda na frequência`].filter(Boolean).join(" · ")}
            >
              <ul className="space-y-3 text-sm">
                {pending.map((p) => (
                  <li key={p.wardId}>
                    <button className="flex w-full items-center gap-3 text-left" onClick={() => navigate("registrar", { ala: p.wardId, data: p.dates[0] })}>
                      <CalendarClock className="h-5 w-5 shrink-0 text-amber-500" />
                      <span className="flex-1">
                        <b className="text-navy-700">{wardName(p.wardId)}</b> · falta lançar {p.dates.map((d) => formatDateBR(d).slice(0, 5)).slice(0, 3).join(", ")}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </button>
                  </li>
                ))}
                {drops.map((d) => (
                  <li key={d!.wardId} className="flex items-center gap-3">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-red-500" />
                    <span>
                      <b className="text-navy-700">{wardName(d!.wardId)}</b> · média recente {fmtPct(Math.abs(d!.pct))} menor ({fmt(d!.recentAverage)} contra {fmt(d!.previousAverage)})
                    </span>
                  </li>
                ))}
              </ul>
            </Details>
          </section>
        )}

        {series.length > 1 && (
          <section className="card p-5">
            <h2 className="mb-2 text-base font-bold">Últimos domingos</h2>
            <SimpleArea minimal data={series} x="label" y="presentes" name="Presentes" description={`Presentes nos últimos domingos: ${series.map((s) => `${s.label}: ${s.presentes}`).join("; ")}`} />
          </section>
        )}

        {scope === "estaca" && wards.length > 1 && (
          <section className="card px-5 py-2">
            <ul className="divide-y divide-slate-100">
              {WARDS.filter((w) => wards.includes(w.id)).map((w) => {
                const last = meetings.find((m) => m.wardId === w.id && m.date === sunday);
                const r = summarizePeriod(meetings, addDays(sunday, -7 * 3), sunday, [w.id]);
                const p = summarizePeriod(meetings, addDays(sunday, -7 * 7), addDays(sunday, -7 * 4), [w.id]);
                const c = pctChange(p.weeklyAverage, r.weeklyAverage);
                return (
                  <li key={w.id}>
                    <button className="flex w-full items-center gap-3 py-3.5 text-left" onClick={() => setScope(w.id)}>
                      <span className="flex-1 font-medium text-navy-700">{w.name}</span>
                      {c !== null && Math.abs(c) > 2 && (
                        <span className={c < 0 ? "text-red-500" : "text-emerald-600"} aria-label={`${fmtPct(c, true)} no último mês`}>
                          {c < 0 ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                        </span>
                      )}
                      <span className={`text-right text-lg font-bold leading-tight ${last ? "text-navy-700" : "text-amber-500"}`}>
                        {last ? fmt(last.attendance) : "—"}
                        {last && last.nameCount != null && <span className="block text-[11px] font-medium text-sky-700">{last.counted === false ? "por nome" : `${fmt(last.nameCount)} por nome`}</span>}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
