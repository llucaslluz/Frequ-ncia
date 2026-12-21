import { CheckCircle2, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { addDays, addMonths, formatDateBR, formatMonth, isSunday, lastSunday, monthEnd, monthOf, sundaysInMonth } from "../../shared/dates";
import { canSeeNames, canWrite } from "../../shared/permissions";
import type { MeetingRecord, WardId } from "../../shared/types";
import { WARDS, wardName } from "../../shared/wards";
import { CorrectionModal } from "../components/CorrectionModal";
import { fmt, InfoBox, NumberStepper, PageHeader } from "../components/ui";
import { useApp } from "../data/store";
import { DuplicateError, ValidationError } from "../data/source";
import ChamadaPage from "./ChamadaPage";
import { summarizePeriod } from "../../shared/metrics";
import { retentionCutoff } from "../../shared/retention";

type How = "nome" | "total" | "regularidade";

export default function RegisterPage({ params }: { params: URLSearchParams }) {
  const { user, wards } = useApp();
  // Quem vê os nomes registra pela chamada por nome (a regularidade do mês é calculada sozinha).
  const byName = !!user && wards.some((w) => canSeeNames(user, w) && canWrite(user, w));
  const initial: How = params.get("aba") === "regularidade" ? "regularidade" : params.get("modo") === "total" || !byName ? "total" : "nome";
  const [how, setHow] = useState<How>(initial);
  // A ala e o domingo escolhidos valem para as duas abas.
  const [sel, setSel] = useState<{ ward?: WardId; date?: string }>({});
  const keep = { ward: sel.ward, date: sel.date, onWard: (ward: WardId) => setSel((s) => ({ ...s, ward })), onDate: (date: string) => setSel((s) => ({ ...s, date })) };
  const tabs: [How, string][] = byName ? [["nome", "Por nome"], ["total", "Só o total"]] : [["total", "Domingo"], ["regularidade", "Regularidade do mês"]];
  return (
    <div>
      <PageHeader title="Registrar" />
      <div className="space-y-4 px-5">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
          {tabs.map(([k, label]) => (
            <button key={k} className={`rounded-xl py-2.5 text-sm font-semibold ${how === k ? "bg-white text-petrol-700 shadow" : "text-slate-600"}`} onClick={() => setHow(k)}>
              {label}
            </button>
          ))}
        </div>
        {how === "nome" ? <ChamadaPage params={params} embedded {...keep} /> : how === "total" ? <SundayForm params={params} {...keep} /> : <RegularityForm />}
      </div>
    </div>
  );
}

function useWritableWards(): WardId[] {
  const { user, wards } = useApp();
  return user ? wards.filter((w) => canWrite(user, w)) : [];
}

function WardPicker({ value, onChange, options }: { value: WardId; onChange(w: WardId): void; options: WardId[] }) {
  if (options.length <= 1) return <p className="font-semibold text-navy-700">Ala {wardName(value)}</p>;
  return (
    <div>
      <div className="label">Ala</div>
      <div className="flex flex-wrap gap-2">
        {WARDS.filter((w) => options.includes(w.id)).map((w) => (
          <button key={w.id} className={value === w.id ? "chip-on" : "chip-off"} onClick={() => onChange(w.id)}>{w.name}</button>
        ))}
      </div>
    </div>
  );
}

interface Keep { ward?: WardId; date?: string; onWard?(w: WardId): void; onDate?(d: string): void }

function SundayForm({ params, ward, date: keptDate, onWard, onDate }: { params: URLSearchParams } & Keep) {
  const { snapshot, today, saveMeeting, toast, scope } = useApp();
  const writable = useWritableWards();
  const initialWard = ward || (params.get("ala") as WardId) || (scope !== "estaca" ? scope : writable[0]);
  const [wardId, setWardIdRaw] = useState<WardId>(writable.includes(initialWard) ? initialWard : writable[0]);
  const [date, setDateRaw] = useState(keptDate ?? (params.get("data") && isSunday(params.get("data")!) ? params.get("data")! : lastSunday(today)));
  const setWardId = (w: WardId) => { setWardIdRaw(w); onWard?.(w); };
  const setDate = (d: string) => { setDateRaw(d); onDate?.(d); };
  const [attendance, setAttendance] = useState(0);
  const [baptisms, setBaptisms] = useState(0);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<MeetingRecord | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [otherDate, setOtherDate] = useState(false);
  const [showExtras, setShowExtras] = useState(false);

  const existing = snapshot.meetings.find((m) => m.wardId === wardId && m.date === date);
  const recentSundays = useMemo(() => [0, 1, 2, 3].map((i) => addDays(lastSunday(today), -7 * i)), [today]);
  const lastValue = useMemo(
    () => snapshot.meetings.filter((m) => m.wardId === wardId && m.date < date).sort((a, b) => b.date.localeCompare(a.date))[0],
    [snapshot.meetings, wardId, date],
  );

  useEffect(() => {
    setErrors([]);
    setSavedOk(false);
    setAttendance(lastValue?.attendance ?? 0);
    setBaptisms(0);
    setNotes("");
  }, [wardId, date, lastValue?.attendance]);

  if (!writable.length) {
    return <InfoBox>Seu perfil permite apenas consultar. Os lançamentos são feitos pelo bispado ou pela secretaria de cada ala.</InfoBox>;
  }

  const submit = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const rec = await saveMeeting({ wardId, date, attendance, baptisms, notes });
      setSavedOk(true);
      toast(
        rec.pending
          ? `Sem internet: ${attendance} presentes guardados neste aparelho. Enviaremos quando a conexão voltar.`
          : `Frequência de ${formatDateBR(date)} salva: ${attendance} presentes.`,
        rec.pending ? "info" : "ok",
      );
    } catch (e) {
      if (e instanceof DuplicateError) setErrors(["Este domingo já foi lançado para esta ala. Use “Corrigir” para alterar."]);
      else if (e instanceof ValidationError) setErrors(e.errors);
      else setErrors([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="card p-5">
        <div className="space-y-6">
          <WardPicker value={wardId} onChange={setWardId} options={writable} />
          <div>
            <div className="label">Domingo</div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {recentSundays.map((d) => {
                const done = snapshot.meetings.some((m) => m.wardId === wardId && m.date === d && m.counted !== false);
                return (
                  <button key={d} className={date === d ? "chip-on" : "chip-off"} onClick={() => { setDate(d); setOtherDate(false); }}>
                    {done && <CheckCircle2 className="h-4 w-4" />} {d === today ? "Hoje" : formatDateBR(d).slice(0, 5)}
                  </button>
                );
              })}
              <button className={otherDate ? "chip-on" : "chip-off"} onClick={() => setOtherDate(true)}>Outra data</button>
            </div>
            {otherDate && (
              <input
                type="date"
                aria-label="Outra data"
                className="input mt-2"
                value={date}
                min={retentionCutoff(today)}
                max={today}
                step={7}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  setDate(isSunday(v) ? v : lastSunday(v));
                }}
              />
            )}
          </div>

          {existing && existing.counted !== false ? (
            <div className="text-center">
              <p className="flex items-center justify-center gap-2 text-sm font-semibold text-petrol-700">
                <CheckCircle2 className="h-5 w-5" /> {savedOk ? "Salvo!" : "Já lançado"}
              </p>
              <p className="mt-1 text-5xl font-bold text-navy-700">{fmt(existing.attendance)}</p>
              <p className="text-sm text-slate-500">contagem{existing.baptisms > 0 ? ` · ${existing.baptisms} batismo(s)` : ""}</p>
              {existing.nameCount != null && <p className="mt-1 text-sm font-semibold text-sky-700">{fmt(existing.nameCount)} por nome</p>}
              <button className="btn-secondary mt-4 w-full" onClick={() => setEditing(existing)}>Corrigir</button>
            </div>
          ) : (
            <>
              <NumberStepper label="Contagem" value={attendance} onChange={setAttendance} big />
              {existing?.nameCount != null && <p className="-mt-3 text-center text-sm font-semibold text-sky-700">{fmt(existing.nameCount)} por nome</p>}
              {!showExtras ? (
                <button className="text-sm font-semibold text-petrol-700" onClick={() => setShowExtras(true)}>+ Batismos ou observação</button>
              ) : (
                <>
                  <NumberStepper label="Batismos nesta semana" value={baptisms} onChange={setBaptisms} max={200} />
                  <div>
                    <label className="label" htmlFor="notes">Observação</label>
                    <input id="notes" className="input" maxLength={280} placeholder="Ex.: conferência de estaca (sem nomes)" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                </>
              )}
              {errors.length > 0 && <InfoBox tone="error">{errors.join(" ")}</InfoBox>}
              <button className="btn-primary w-full py-4 text-lg" disabled={busy} onClick={submit}>
                <Save className="h-6 w-6" /> Salvar
              </button>
            </>
          )}
        </div>
      </section>

      <CorrectionModal record={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function RegularityForm() {
  const { snapshot, today, saveRegularity, toast, scope } = useApp();
  const writable = useWritableWards();
  const [wardId, setWardId] = useState<WardId>(scope !== "estaca" && writable.includes(scope) ? scope : writable[0]);
  const lastClosedMonth = (() => {
    const cur = monthOf(today);
    const s = sundaysInMonth(cur);
    return s[s.length - 1] <= today ? cur : addMonths(cur, -1);
  })();
  const [month, setMonth] = useState(lastClosedMonth);
  const sundays = sundaysInMonth(month).length;
  const existing = snapshot.regularity.find((r) => r.wardId === wardId && r.month === month);
  const [dist, setDist] = useState<Record<number, number>>({});
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    const d: Record<number, number> = {};
    for (let n = 1; n <= sundays; n++) d[n] = existing?.distribution[n] ?? 0;
    setDist(d);
    setErrors([]);
  }, [wardId, month, sundays, existing]);

  if (!writable.length) return <InfoBox>Seu perfil permite apenas consultar.</InfoBox>;

  const distinct = Object.values(dist).reduce((a, b) => a + b, 0);
  const presences = Object.entries(dist).reduce((a, [k, v]) => a + Number(k) * v, 0);
  const monthSum = summarizePeriod(snapshot.meetings, `${month}-01`, monthEnd(month), [wardId]);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(lastClosedMonth, -i));

  const save = async () => {
    try {
      await saveRegularity({ wardId, month, sundays, distinctPeople: distinct, distribution: dist, source: "manual" });
      toast("Apuração do mês salva.");
    } catch (e) {
      setErrors(e instanceof ValidationError ? e.errors : [(e as Error).message]);
    }
  };

  return (
    <section className="card p-5">
      <div className="space-y-5">
        <p className="text-sm text-slate-500">Quantas pessoas vieram em quantos domingos do mês. Só números, sem nomes.</p>
        <WardPicker value={wardId} onChange={setWardId} options={writable} />
        <div>
          <label className="label" htmlFor="reg-month">Mês</label>
          <select id="reg-month" className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatMonth(m)} ({sundaysInMonth(m).length} domingos){snapshot.regularity.some((r) => r.wardId === wardId && r.month === m) ? " ✓" : ""}
              </option>
            ))}
          </select>

        </div>
        <div className="space-y-3">
          {Array.from({ length: sundays }, (_, i) => sundays - i).map((n) => (
            <NumberStepper
              key={n}
              label={n === sundays ? `Vieram em todos os ${n} domingos` : n === 1 ? "Vieram em 1 domingo" : `Vieram em ${n} domingos`}
              value={dist[n] ?? 0}
              onChange={(v) => setDist((d) => ({ ...d, [n]: v }))}
              max={10000}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-50 p-3 text-center">
            <div className="text-xs font-semibold text-slate-500">Pessoas diferentes</div>
            <div className="text-2xl font-bold text-navy-700">{fmt(distinct)}</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3 text-center">
            <div className="text-xs font-semibold text-slate-500">Presenças calculadas</div>
            <div className={`text-2xl font-bold ${presences === monthSum.totalPresences ? "text-emerald-600" : "text-navy-700"}`}>{fmt(presences)}</div>
          </div>
        </div>
        {errors.length > 0 && <InfoBox tone="error">{errors.join(" ")}</InfoBox>}
        <button className="btn-primary w-full" disabled={distinct === 0} onClick={save}>
          <Save className="h-5 w-5" /> {existing ? "Atualizar apuração" : "Salvar apuração"}
        </button>
      </div>
    </section>
  );
}
