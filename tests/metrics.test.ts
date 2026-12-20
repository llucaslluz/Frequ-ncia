import { describe, expect, it } from "vitest";
import { addDays, isSunday, lastSunday, sundaysBetween, sundaysInMonth } from "../shared/dates";
import {
  comparePeriods, dropAlert, explainRegularity, monthlySeries, pendingSundays, regularityStats, summarizePeriod, trend,
} from "../shared/metrics";
import { buildAttendancePattern, regularityFromCounts, REQUIRED_EXAMPLE } from "../shared/regularity";
import type { MeetingRecord, WardId } from "../shared/types";

const rec = (wardId: WardId, date: string, attendance: number, baptisms = 0): MeetingRecord => ({
  id: `${wardId}|${date}`, wardId, date, attendance, baptisms, notes: "", version: 1, updatedAt: "", updatedBy: "",
});

describe("exemplo obrigatório (4 domingos × 120)", () => {
  const month = "2026-02";
  const sundays = sundaysInMonth(month);
  const records = sundays.map((d) => rec("jaragua", d, 120));
  const pattern = buildAttendancePattern(REQUIRED_EXAMPLE.perSunday, REQUIRED_EXAMPLE.groups)!;
  const summary = regularityFromCounts("jaragua", month, 4, pattern.map((p) => p.length), "teste");
  const stats = regularityStats(summary)!;
  const period = summarizePeriod(records, "2026-02-01", "2026-02-28", ["jaragua"]);

  it("fevereiro de 2026 tem 4 domingos", () => expect(sundays).toEqual(["2026-02-01", "2026-02-08", "2026-02-15", "2026-02-22"]));
  it("480 presenças acumuladas", () => expect(period.totalPresences).toBe(480));
  it("120 de média semanal", () => expect(period.weeklyAverage).toBe(120));
  it("a chamada construída tem 120 presentes em cada domingo", () => {
    for (let s = 0; s < 4; s++) expect(pattern.filter((p) => p.includes(s)).length).toBe(120);
  });
  it("150 pessoas diferentes", () => expect(stats.distinctPeople).toBe(150));
  it("90 / 15 / 30 / 15 por quantidade de domingos", () => {
    expect(summary.distribution).toEqual({ 4: 90, 3: 15, 2: 30, 1: 15 });
  });
  it("60% em todos os domingos e 40% variável", () => {
    expect(stats.pctAll).toBe(60);
    expect(stats.pctPartial).toBe(40);
  });
  it("presenças calculadas pela distribuição = 480", () => expect(stats.presencesFromDistribution).toBe(480));
  it("explica em linguagem simples", () => {
    const text = explainRegularity(stats, 480, 120).join(" ");
    expect(text).toContain("480 presenças");
    expect(text).toContain("150 pessoas diferentes");
    expect(text).toContain("90 pessoas participaram de todos os 4 domingos (60%)");
    expect(text).toContain("15 pessoas participaram de apenas um domingo (10%)");
    expect(text).toContain("60% vieram em todos os domingos e 40% tiveram participação variável");
    expect(text).not.toContain("Atenção");
  });
  it("avisa quando a apuração não bate com o lançado", () => {
    expect(explainRegularity(stats, 470, 117.5).join(" ")).toContain("Atenção");
  });
  it("metas impossíveis retornam null", () => expect(buildAttendancePattern([10, 10], { 2: 11 })).toBeNull());
});

describe("datas", () => {
  it("último domingo", () => {
    expect(lastSunday("2026-12-20")).toBe("2026-12-20");
    expect(lastSunday("2026-12-23")).toBe("2026-12-20");
  });
  it("domingos entre datas", () => {
    expect(sundaysBetween("2026-11-01", "2026-11-30")).toHaveLength(5);
    expect(sundaysBetween("2026-11-02", "2026-11-30").every(isSunday)).toBe(true);
  });
});

describe("médias e comparações", () => {
  const base = sundaysBetween("2026-01-01", "2026-06-30");
  const records = base.flatMap((d, i) => [rec("jaragua", d, 100 + i), rec("pirituba", d, 200)]);

  it("média da estaca usa só domingos completos", () => {
    const partial = [...records.filter((r) => !(r.wardId === "pirituba" && r.date === base[0]))];
    const s = summarizePeriod(partial, base[0], base[0], ["jaragua", "pirituba"]);
    expect(s.weeklyAverage).toBeNull();
    expect(s.sundaysRecorded).toBe(0);
  });

  it("série mensal", () => {
    const m = monthlySeries(records, ["2026-01"], ["jaragua"]);
    expect(m[0].sundaysInMonth).toBe(4);
    expect(m[0].average).toBe((100 + 101 + 102 + 103) / 4);
  });

  it("comparação entre períodos", () => {
    const c = comparePeriods(records, { from: "2026-01-01", to: "2026-01-31" }, { from: "2026-02-01", to: "2026-02-28" }, ["pirituba"]);
    expect(c.averagePct).toBe(0);
  });

  it("tendência de crescimento, redução e estabilidade", () => {
    expect(trend([100, 105, 110, 115])?.label).toBe("crescimento");
    expect(trend([120, 110, 100, 90])?.label).toBe("redução");
    expect(trend([100, 101, 100, 99])?.label).toBe("estabilidade");
    expect(trend([100, null])).toBeNull();
  });
});

describe("alertas", () => {
  const today = "2026-12-20";
  const end = lastSunday(today);
  const sundays = sundaysBetween(addDays(end, -7 * 20), end);

  it("domingos pendentes", () => {
    const r = sundays.filter((d) => d !== end && d !== addDays(end, -14)).map((d) => rec("jaragua", d, 100));
    expect(pendingSundays(r, "jaragua", today)).toEqual([end, addDays(end, -14)]);
  });

  it("queda de frequência", () => {
    const r = sundays.map((d, i) => rec("jaragua", d, i >= sundays.length - 4 ? 80 : 100));
    const a = dropAlert(r, "jaragua", today);
    expect(a).not.toBeNull();
    expect(Math.round(a!.pct)).toBe(-20);
  });

  it("sem queda, sem alerta", () => {
    const r = sundays.map((d) => rec("jaragua", d, 100));
    expect(dropAlert(r, "jaragua", today)).toBeNull();
  });
});
