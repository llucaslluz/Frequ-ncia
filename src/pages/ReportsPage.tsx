import { FileDown, FileSpreadsheet, TrendingDown, TrendingUp, MoveRight } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { canSeeNames } from "../../shared/permissions";
import PeopleReport from "./PeopleReport";
import {
  addMonths, formatDateBR, formatDayMonth, formatMonth, formatMonthShort, monthEnd, monthOf, monthsBetween, sundaysInMonth,
} from "../../shared/dates";
import {
  combineRegularity, comparePeriods, explainRegularity, inRange, monthlyAverageOf, monthlySeries, regularityStats,
  summarizePeriod, totalsByDate, trend, yearlySeries, type RegularityStats,
} from "../../shared/metrics";
import { buildAttendancePattern, regularityFromCounts, REQUIRED_EXAMPLE } from "../../shared/regularity";
import { WARD_COLORS, WARDS, wardName } from "../../shared/wards";
import { AttendanceBaptisms, CHART, MultiLine, SimpleBars } from "../components/charts";
import { Details, fmt, fmtPct, NaoApurado, PageHeader, ScopeSelect, Stat } from "../components/ui";
import { useApp, useScopeWards } from "../data/store";
import { download, exportPDF, meetingsCSV, type PdfSection } from "../lib/export";
import { EXAMPLE_MONTH, EXAMPLE_WARD } from "../data/demoSeed";

type Preset = "mes" | "mes-anterior" | "3m" | "12m" | "ano" | "ano-anterior" | "personalizado";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "mes", label: "Este mês" },
  { id: "mes-anterior", label: "Mês passado" },
  { id: "12m", label: "12 meses" },
  { id: "ano", label: "Este ano" },
  { id: "personalizado", label: "Outro período" },
];

function presetRange(p: Preset, today: string, custom: { from: string; to: string }): { fromMonth: string; toMonth: string } {
  const cur = monthOf(today);
  const y = Number(today.slice(0, 4));
  switch (p) {
    case "mes": return { fromMonth: cur, toMonth: cur };
    case "mes-anterior": return { fromMonth: addMonths(cur, -1), toMonth: addMonths(cur, -1) };
    case "3m": return { fromMonth: addMonths(cur, -2), toMonth: cur };
    case "12m": return { fromMonth: addMonths(cur, -11), toMonth: cur };
    case "ano": return { fromMonth: `${y}-01`, toMonth: cur };
    case "ano-anterior": return { fromMonth: `${y - 1}-01`, toMonth: `${y - 1}-12` };
    default: return custom.from <= custom.to ? { fromMonth: custom.from, toMonth: custom.to } : { fromMonth: custom.to, toMonth: custom.from };
  }
}

export default function ReportsPage() {
  const { user, wards: visible } = useApp();
  const hasNames = !!user && visible.some((w) => canSeeNames(user, w));
  const [tab, setTab] = useState<"pessoas" | "numeros">(hasNames ? "pessoas" : "numeros");
  if (!hasNames) return <NumbersReport />;
  return (
    <NumbersReport
      tab={tab}
      tabs={
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
          {([["pessoas", "Pessoas"], ["numeros", "Números"]] as const).map(([k, label]) => (
            <button key={k} className={`rounded-xl py-2.5 text-sm font-semibold ${tab === k ? "bg-white text-petrol-700 shadow" : "text-slate-600"}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
      }
    />
  );
}

function NumbersReport({ tab = "numeros", tabs }: { tab?: "pessoas" | "numeros"; tabs?: ReactNode }) {
  const { snapshot, today, scope, mode, setScope, wards: allWards } = useApp();
  const wards = useScopeWards();
  const [preset, setPreset] = useState<Preset>("mes-anterior");
  const [custom, setCustom] = useState({ from: addMonths(monthOf(today), -2), to: monthOf(today) });
  const { fromMonth, toMonth } = presetRange(preset, today, custom);
  const from = `${fromMonth}-01`;
  const to = monthEnd(toMonth) > today ? today : monthEnd(toMonth);
  const months = monthsBetween(fromMonth, toMonth);
  const nMonths = months.length;
  const prevFromMonth = addMonths(fromMonth, -nMonths);
  const prevToMonth = addMonths(toMonth, -nMonths);
  const scopeName = scope === "estaca" ? "Estaca Pirituba" : `Ala ${wardName(scope)}`;
  const periodLabel = nMonths === 1 ? formatMonth(fromMonth) : `${formatMonth(fromMonth)} a ${formatMonth(toMonth)}`;

  const m = snapshot.meetings;
  const summary = summarizePeriod(m, from, to, wards);
  const series = monthlySeries(m, months, wards);
  const monthlyAvg = monthlyAverageOf(series);
  const years = [...new Set(months.map((x) => x.slice(0, 4)))];
  const yearly = yearlySeries(m, years, wards);
  const cmp = comparePeriods(m, { from: `${prevFromMonth}-01`, to: monthEnd(prevToMonth) }, { from, to }, wards);

  // Tendência: últimos 12 meses até o fim do período (mais estável que o período curto).
  const trendMonths = monthsBetween(addMonths(toMonth, -11), toMonth);
  const trendSeries = monthlySeries(m, trendMonths, wards);
  const tr = trend(trendSeries.map((p) => p.average));

  // Regularidade (somente para um único mês completo).
  const reg = useMemo(() => {
    if (nMonths !== 1) return { stats: null as RegularityStats | null, reason: "multi" as const, missing: [] as string[] };
    const list = snapshot.regularity.filter((r) => r.month === fromMonth && wards.includes(r.wardId));
    const missing = wards.filter((w) => !list.some((r) => r.wardId === w)).map(wardName);
    if (missing.length) return { stats: null, reason: "faltando" as const, missing };
    const combined = combineRegularity(list);
    return { stats: combined ? regularityStats(combined) : null, reason: "ok" as const, missing };
  }, [nMonths, snapshot.regularity, fromMonth, wards]);

  const sundaysData = totalsByDate(inRange(m, from, to, wards))
    .filter((d) => d.wards === wards.length)
    .map((d) => ({ label: formatDayMonth(d.date), presentes: d.attendance }));

  const byName = inRange(m, from, to, wards).filter((r) => r.nameCount != null).sort((a, b) => b.date.localeCompare(a.date) || a.wardId.localeCompare(b.wardId));

  const monthsForChart = nMonths >= 3 ? months : monthsBetween(addMonths(toMonth, -11), toMonth);
  const monthChart = monthlySeries(m, monthsForChart, wards).map((p) => ({
    label: formatMonthShort(p.month),
    media: p.average === null ? null : Math.round(p.average),
    average: p.average === null ? null : Math.round(p.average),
    baptisms: p.baptisms,
  }));

  const wardCompare = WARDS.filter((w) => allWards.includes(w.id)).map((w) => {
    const s = summarizePeriod(m, from, to, [w.id]);
    const c = comparePeriods(m, { from: `${prevFromMonth}-01`, to: monthEnd(prevToMonth) }, { from, to }, [w.id]);
    const regW = nMonths === 1 ? snapshot.regularity.find((r) => r.wardId === w.id && r.month === fromMonth) : undefined;
    const st = regW ? regularityStats(regW) : null;
    return { id: w.id, name: w.name, avg: s.weeklyAverage, total: s.totalPresences, baptisms: s.baptisms, pct: c.averagePct, recorded: s.sundaysRecorded, inPeriod: s.sundaysInPeriod, regular: st?.pctAll ?? null };
  });
  const wardLines = monthsForChart.map((mm) => {
    const row: Record<string, string | number | null> = { label: formatMonthShort(mm) };
    for (const w of WARDS.filter((w) => allWards.includes(w.id))) row[w.id] = summarizePeriod(m, `${mm}-01`, monthEnd(mm), [w.id]).weeklyAverage;
    return row;
  });

  const { toast } = useApp();
  const exportCsv = () => {
    download(`frequencia_${scope}_${fromMonth}_${toMonth}.csv`, meetingsCSV(inRange(m, from, to, wards))).catch((e) =>
      toast(e?.code === "declined" ? "Download cancelado." : "Não foi possível baixar o arquivo aqui.", "erro"),
    );
  };

  const exportPdf = () => {
    const sections: PdfSection[] = [
      {
        title: "Resumo do período",
        lines: [
          `Presenças acumuladas: ${fmt(summary.totalPresences)}`,
          `Média semanal: ${fmt(summary.weeklyAverage)} pessoas por domingo`,
          `Média mensal: ${fmt(monthlyAvg)}`,
          `Domingos completos: ${summary.sundaysRecorded} de ${summary.sundaysInPeriod}`,
          `Batismos: ${fmt(summary.baptisms)}`,
          `Comparação com o período anterior: ${cmp.averagePct === null ? "Não apurado" : fmtPct(cmp.averagePct, true)}`,
          `Tendência (12 meses): ${tr ? `${tr.label} (${fmtPct(tr.changePct, true)})` : "Não apurado"}`,
        ],
      },
      {
        title: "Regularidade de participação",
        lines: reg.stats
          ? explainRegularity(reg.stats, summary.sundaysRecorded === summary.sundaysInPeriod ? summary.totalPresences : null, summary.weeklyAverage)
          : ["Não apurado. " + (reg.reason === "multi" ? "Disponível para um único mês." : `Sem apuração para: ${reg.missing.join(", ")}.`)],
      },
      {
        title: "Comparação entre meses",
        table: { head: ["Mês", "Média semanal", "Presenças", "Domingos", "Batismos"], body: series.map((p) => [formatMonth(p.month), fmt(p.average), fmt(p.total), `${p.sundaysRecorded}/${p.sundaysInMonth}`, p.baptisms]) },
      },
      {
        title: "Médias anuais",
        table: { head: ["Ano", "Média semanal", "Presenças", "Batismos"], body: yearly.map((y) => [y.year, fmt(y.average), fmt(y.total), y.baptisms]) },
      },
    ];
    if (wards.length > 1)
      sections.push({
        title: "Comparação entre alas",
        table: {
          head: ["Ala", "Média semanal", "Variação", "Presenças", "Batismos", "Todos os domingos"],
          body: wardCompare.map((w) => [w.name, fmt(w.avg), w.pct === null ? "—" : fmtPct(w.pct, true), fmt(w.total), w.baptisms, w.regular === null ? "Não apurado" : fmtPct(w.regular)]),
        },
      });
    sections.push({
      title: "Domingos do período",
      table: {
        head: ["Data", "Ala", "Contagem", "Por nome", "Batismos"],
        body: inRange(m, from, to, wards).sort((a, b) => a.date.localeCompare(b.date)).map((r) => [formatDateBR(r.date), wardName(r.wardId), r.counted === false ? "—" : r.attendance, r.nameCount ?? "—", r.baptisms]),
      },
    });
    exportPDF(`relatorio_${scope}_${fromMonth}_${toMonth}.pdf`, `Relatório de frequência · ${scopeName}`, `Período: ${periodLabel}${mode === "demo" ? " · DADOS FICTÍCIOS (demonstração)" : ""}`, sections).catch((e) =>
      toast(e?.code === "declined" ? "Download cancelado." : "Não foi possível gerar o PDF aqui.", "erro"),
    );
  };

  const showExample = () => {
    if (allWards.includes(EXAMPLE_WARD)) setScope(EXAMPLE_WARD);
    setPreset("personalizado");
    setCustom({ from: EXAMPLE_MONTH, to: EXAMPLE_MONTH });
  };

  const mainIsSundays = nMonths <= 3;
  const incomplete = summary.sundaysInPeriod - summary.sundaysRecorded;

  return (
    <div>
      <PageHeader
        title="Relatórios"
        subtitle={tab === "pessoas" ? undefined : periodLabel.replace(/^./, (c) => c.toUpperCase())}
        right={tab === "pessoas" ? undefined :
          <div className="no-print flex gap-1">
            <button className="rounded-full p-2.5 text-petrol-700 hover:bg-petrol-50" onClick={exportPdf} aria-label="Baixar PDF" title="Baixar PDF"><FileDown className="h-6 w-6" /></button>
            <button className="rounded-full p-2.5 text-petrol-700 hover:bg-petrol-50" onClick={exportCsv} aria-label="Baixar CSV" title="Baixar CSV"><FileSpreadsheet className="h-6 w-6" /></button>
          </div>
        }
      />
      {tab === "pessoas" ? (
        <div className="space-y-4 px-5">
          {tabs}
          <PeopleReport />
        </div>
      ) : (
      <div className="space-y-5 px-5">
        {tabs}
        <ScopeSelect />
        <div className="no-print -mx-5 overflow-x-auto px-5">
          <div className="flex gap-2">
            {PRESETS.map((p) => (
              <button key={p.id} className={preset === p.id ? "chip-on" : "chip-off"} onClick={() => setPreset(p.id)}>{p.label}</button>
            ))}
          </div>
        </div>
        {preset === "personalizado" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm">
              <span className="label">De</span>
              <input type="month" className="input" value={custom.from} max={monthOf(today)} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))} />
            </label>
            <label className="text-sm">
              <span className="label">Até</span>
              <input type="month" className="input" value={custom.to} max={monthOf(today)} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))} />
            </label>
          </div>
        )}

        <section className="card p-5">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="média por domingo" value={fmt(summary.weeklyAverage)} />
            <Stat label="presenças no total" value={fmt(summary.totalPresences)} />
            <Stat label="batismos" value={fmt(summary.baptisms)} />
          </div>
          {incomplete > 0 && <p className="mt-3 text-xs text-slate-400">{incomplete} domingo(s) sem lançamento completo não entram na média.</p>}
          <div className="mt-5">
            {mainIsSundays ? (
              sundaysData.length ? (
                <SimpleBars data={sundaysData} x="label" y="presentes" name="Presentes" showLabels={sundaysData.length <= 6} description={`Presentes por domingo: ${sundaysData.map((s) => `${s.label} ${s.presentes}`).join("; ")}`} height={190} />
              ) : (
                <NaoApurado />
              )
            ) : (
              <SimpleBars data={monthChart} x="label" y="media" name="Média por domingo" colors={monthChart.map(() => CHART.primary)} description={`Média por domingo em cada mês: ${monthChart.map((x) => `${x.label} ${x.media ?? "não apurado"}`).join("; ")}`} height={190} />
            )}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-bold">Regularidade</h2>
          {reg.stats ? (
            <>
              <p className="mt-2 text-4xl font-bold text-navy-700">{fmtPct(reg.stats.pctAll)}</p>
              <p className="text-sm text-slate-500">vieram em todos os domingos · {fmt(reg.stats.distinctPeople)} pessoas diferentes no mês</p>
              <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-petrol-100" role="img" aria-label={`${fmtPct(reg.stats.pctAll)} em todos os domingos e ${fmtPct(reg.stats.pctPartial)} com participação variável`}>
                <div className="bg-petrol-600" style={{ width: `${reg.stats.pctAll}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-xs text-slate-400">
                <span>Todos os domingos</span>
                <span>Variável {fmtPct(reg.stats.pctPartial)}</span>
              </div>
              <Details title="Entender estes números">
                <RegularityView stats={reg.stats} total={incomplete === 0 ? summary.totalPresences : null} avg={incomplete === 0 ? summary.weeklyAverage : null} />
              </Details>
            </>
          ) : (
            <div className="mt-2 space-y-1">
              <NaoApurado />
              <p className="text-sm text-slate-500">
                {reg.reason === "multi" ? "Escolha um único mês para ver quem veio sempre e quem veio às vezes." : `Falta a apuração do mês de: ${reg.missing.join(", ")}.`}
              </p>
            </div>
          )}
        </section>

        <section className="card px-5">
          <Details title="Comparar com o período anterior" summary={cmp.averagePct === null ? "Não apurado" : `${cmp.averagePct >= 0 ? "Subiu" : "Caiu"} ${fmtPct(Math.abs(cmp.averagePct))}`}>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
              <div>
                <div className="text-xs text-slate-500">{nMonths === 1 ? formatMonth(prevFromMonth) : `${formatMonthShort(prevFromMonth)} a ${formatMonthShort(prevToMonth)}`}</div>
                <div className="text-2xl font-bold text-slate-500">{fmt(cmp.a.weeklyAverage)}</div>
              </div>
              <MoveRight className="h-5 w-5 text-slate-300" />
              <div>
                <div className="text-xs text-slate-500">{nMonths === 1 ? formatMonth(fromMonth) : `${formatMonthShort(fromMonth)} a ${formatMonthShort(toMonth)}`}</div>
                <div className="text-2xl font-bold text-navy-700">{fmt(cmp.b.weeklyAverage)}</div>
              </div>
            </div>
            <p className="mt-2 text-center text-sm text-slate-500">média de pessoas por domingo</p>
          </Details>

          <Details title="Tendência dos últimos 12 meses" summary={tr ? `${tr.label[0].toUpperCase()}${tr.label.slice(1)} (${fmtPct(tr.changePct, true)})` : "Não apurado"}>
            {tr ? (
              <div className="flex items-start gap-3 text-sm">
                {tr.label === "redução" ? <TrendingDown className="h-6 w-6 shrink-0 text-red-500" /> : tr.label === "crescimento" ? <TrendingUp className="h-6 w-6 shrink-0 text-emerald-600" /> : <MoveRight className="h-6 w-6 shrink-0 text-slate-400" />}
                <p>Pela linha de tendência das médias mensais até {formatMonth(toMonth)}, a frequência mostra <b>{tr.label}</b>. Variações de até 3% contam como estabilidade.</p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">São necessários pelo menos 3 meses com lançamentos.</p>
            )}
            <div className="mt-3">
              <SimpleBars data={monthChart} x="label" y="media" name="Média por domingo" colors={monthChart.map((_, i) => (i === monthChart.length - 1 ? CHART.primary : CHART.primaryLight))} description="Média por domingo em cada mês" height={170} />
            </div>
          </Details>

          {!mainIsSundays && sundaysData.length > 0 && (
            <Details title="Comparar domingos" summary={summary.highest ? `Maior ${fmt(summary.highest.attendance)} · menor ${fmt(summary.lowest?.attendance)}` : undefined}>
              <SimpleBars data={sundaysData} x="label" y="presentes" name="Presentes" description="Presentes por domingo" height={190} />
            </Details>
          )}
          {mainIsSundays && summary.highest && (
            <Details title="Maior e menor domingo" summary={`${fmt(summary.highest.attendance)} e ${fmt(summary.lowest?.attendance)}`}>
              <p className="text-sm">Maior: <b>{fmt(summary.highest.attendance)}</b> em {formatDateBR(summary.highest.date)}</p>
              <p className="text-sm">Menor: <b>{fmt(summary.lowest?.attendance)}</b> em {summary.lowest && formatDateBR(summary.lowest.date)}</p>
            </Details>
          )}

          {byName.length > 0 && (
            <Details title="Contagem e por nome" summary={`${byName.length} ${byName.length === 1 ? "domingo" : "domingos"} com chamada por nome`}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Domingo</th><th className="font-medium">Ala</th><th className="text-right font-medium">Contagem</th><th className="text-right font-medium">Por nome</th></tr>
                </thead>
                <tbody>
                  {byName.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="py-1.5">{formatDayMonth(r.date)}</td>
                      <td>{wardName(r.wardId)}</td>
                      <td className="text-right font-semibold text-navy-700">{r.counted === false ? "—" : fmt(r.attendance)}</td>
                      <td className="text-right font-semibold text-sky-700">{fmt(r.nameCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Details>
          )}

          {allWards.length > 1 && (
            <Details title="Comparar alas" summary="Média por domingo de cada ala">
              <SimpleBars horizontal showLabels data={wardCompare.map((w) => ({ name: w.name, media: w.avg === null ? 0 : Math.round(w.avg) }))} x="name" y="media" name="Média por domingo" colors={wardCompare.map((w) => WARD_COLORS[w.id])} height={210} description={`Média por domingo de cada ala: ${wardCompare.map((w) => `${w.name} ${fmt(w.avg)}`).join("; ")}`} />
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {wardCompare.map((w) => (
                  <li key={w.id} className="flex items-center gap-2 py-2">
                    <span className="flex-1">{w.name}</span>
                    <span className={w.pct === null ? "text-slate-400" : w.pct < 0 ? "text-red-600" : "text-emerald-600"}>{w.pct === null ? "—" : fmtPct(w.pct, true)}</span>
                    <span className="w-24 text-right text-xs text-slate-500">{w.regular === null ? "regularidade —" : `${fmtPct(w.regular)} sempre`}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                <MultiLine data={wardLines} x="label" series={WARDS.filter((w) => allWards.includes(w.id)).map((w) => ({ key: w.id, name: w.name, color: WARD_COLORS[w.id] }))} description="Evolução da média por domingo de cada ala" />
              </div>
            </Details>
          )}

          <Details title="Batismos e frequência" summary={`${fmt(summary.baptisms)} batismo(s) no período`}>
            <AttendanceBaptisms data={monthChart} description={`Média por domingo e batismos por mês: ${monthChart.map((x) => `${x.label}: média ${x.average ?? "não apurado"}, ${x.baptisms} batismos`).join("; ")}`} />
          </Details>

          <Details title="Médias mensal e anual" summary={`Média mensal ${fmt(monthlyAvg)}`}>
            <ul className="divide-y divide-slate-100 text-sm">
              {yearly.map((y) => (
                <li key={y.year} className="flex justify-between py-2">
                  <span>{y.year}</span>
                  <span><b>{y.average === null ? "Não apurado" : fmt(y.average)}</b> <span className="text-slate-400">por domingo</span></span>
                </li>
              ))}
            </ul>
          </Details>

          <Details title="Como ler os indicadores">
            <ExampleCard onShow={mode === "demo" ? showExample : undefined} />
          </Details>
        </section>
      </div>
      )}
    </div>
  );
}

function RegularityView({ stats, total, avg }: { stats: RegularityStats; total: number | null; avg: number | null }) {
  const data = stats.byCount.map((b) => ({ label: b.sundays === stats.sundays ? `Todos (${b.sundays})` : `${b.sundays} dom.`, pessoas: b.people }));
  return (
    <div className="space-y-3">
      <SimpleBars data={data} x="label" y="pessoas" name="Pessoas" showLabels colors={data.map((_, i) => (i === 0 ? CHART.primary : CHART.primaryLight))} description={`Pessoas por quantidade de domingos: ${data.map((d) => `${d.label}: ${d.pessoas}`).join("; ")}`} height={180} />
      <div className="space-y-1 text-sm text-slate-700">
        {explainRegularity(stats, total, avg).map((l, i) => <p key={i}>{l}</p>)}
      </div>
    </div>
  );
}

/** Exemplo obrigatório, calculado pelas mesmas funções do sistema (não é texto fixo). */
function ExampleCard({ onShow }: { onShow?: () => void }) {
  const pattern = buildAttendancePattern(REQUIRED_EXAMPLE.perSunday, REQUIRED_EXAMPLE.groups)!;
  const summary = regularityFromCounts(EXAMPLE_WARD, EXAMPLE_MONTH, sundaysInMonth(EXAMPLE_MONTH).length, pattern.map((p) => p.length), "exemplo");
  const stats = regularityStats(summary)!;
  const total = REQUIRED_EXAMPLE.perSunday.reduce((a, b) => a + b, 0);
  return (
    <div>
      <p className="mb-2 text-sm text-slate-600">Exemplo: uma ala com quatro domingos no mês e 120 presentes em cada um.</p>
      <div className="mb-3 grid grid-cols-4 gap-2 text-center">
        {REQUIRED_EXAMPLE.perSunday.map((v, i) => (
          <div key={i} className="rounded-xl bg-slate-50 p-2">
            <div className="text-[11px] text-slate-500">{i + 1}º domingo</div>
            <div className="text-lg font-bold text-navy-700">{v}</div>
          </div>
        ))}
      </div>
      <div className="space-y-1 text-sm">
        {explainRegularity(stats, total, total / REQUIRED_EXAMPLE.perSunday.length).map((l, i) => <p key={i}>{l}</p>)}
      </div>
      {onShow && (
        <button className="btn-secondary mt-3 w-full" onClick={onShow}>Ver no app (Jaraguá, fev/2026)</button>
      )}
    </div>
  );
}
