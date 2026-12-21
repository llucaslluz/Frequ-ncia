import { describe, expect, it } from "vitest";
import { memberRows } from "../src/lib/members";

describe("lista de membros", () => {
  const ch = {
    "jaragua|2026-11-29": { 0: "P", 1: "A", 2: "A" },
    "jaragua|2026-12-06": { 0: "P", 1: "A", 2: "P" },
    "jaragua|2026-12-13": { 0: "A", 1: "A" },
    "jaragua|2026-12-20": { 0: "P", 1: "A" },
  } as Record<string, Record<number, "P" | "A">>;
  const rows = memberRows([{ id: "0", name: "Ana" }, { id: "1", name: "Bruno" }, { id: "2", name: "Carla" }], Object.fromEntries(Object.entries(ch).map(([k, v]) => [k.split("|")[1], v])), ["2026-11-29", "2026-12-06", "2026-12-13", "2026-12-20"]);

  it("situação do domingo e 'não sei'", () => {
    expect(rows.map((r) => r.status)).toEqual(["P", "A", undefined]);
  });
  it("domingos seguidos sem vir", () => {
    expect(rows[1].absentStreak).toBe(4);
    expect(rows[0].absentStreak).toBe(0);
    expect(rows[2].absentStreak).toBe(0); // "não sei" não conta como falta
  });
  it("veio X de Y domingos marcados", () => {
    expect([rows[0].present, rows[0].marked]).toEqual([3, 4]);
    expect([rows[2].present, rows[2].marked]).toEqual([1, 2]);
  });
});

import { peopleByAttendance } from "../src/lib/members";

describe("peopleByAttendance", () => {
  const members = [{ id: "a", name: "Ana" }, { id: "b", name: "Bruno" }, { id: "c", name: "Carla" }];
  it("separa quem veio sempre, quem faz rodízio e quem não veio, só nos domingos com chamada", () => {
    const sheets = { "2026-12-06": { a: "P", b: "P", c: "A" }, "2026-12-13": { a: "P", b: "A" } } as const;
    const r = peopleByAttendance(members, sheets, ["2026-12-06", "2026-12-13", "2026-12-20"])!;
    expect(r.sundays).toEqual(["2026-12-06", "2026-12-13"]);
    expect(r.people.map((p) => [p.name, p.group, p.present])).toEqual([["Ana", "sempre", 2], ["Bruno", "rodizio", 1], ["Carla", "nenhum", 0]]);
  });
  it("sem chamada no período: não apurado", () => {
    expect(peopleByAttendance(members, {}, ["2026-12-06"])).toBeNull();
  });
});

describe("não vieram: ausentes x pendentes", () => {
  it("separa quem foi marcado ausente de quem nunca foi marcado", () => {
    const members = [{ id: "a", name: "Ana" }, { id: "b", name: "Bia" }, { id: "c", name: "Caio" }] as never;
    const sheets = { "2026-12-06": { a: "A", c: "P" }, "2026-12-13": { c: "P" } } as never;
    const r = peopleByAttendance(members, sheets, ["2026-12-06", "2026-12-13"])!;
    const by = Object.fromEntries(r.people.map((p) => [p.id, p]));
    expect(by.a.group).toBe("nenhum");
    expect(by.a.absent).toBe(1);
    expect(by.a.marks).toEqual(["A", null]);
    expect(by.b.group).toBe("nenhum");
    expect(by.b.absent).toBe(0);
    expect(by.c.group).toBe("sempre");
  });
});

describe("membro que foi em outra ala", () => {
  const members = [{ id: "a", name: "Ana" }, { id: "b", name: "Bia" }] as never;
  const sheets = { "2026-12-06": { a: "A", b: "A" }, "2026-12-13": { a: "A", b: "A" }, "2026-12-20": { b: "A" } } as never;
  const away = { "2026-12-06": { a: ["pirituba"] }, "2026-12-13": { a: ["pirituba"] }, "2026-12-20": { a: ["pirituba", "vista-verde"] } } as never;
  const sundays = ["2026-12-06", "2026-12-13", "2026-12-20"];
  it("não conta como falta nem entra em 3+ semanas", () => {
    const [ana, bia] = memberRows(members, sheets, sundays, away);
    expect(ana.history).toEqual(["V", "V", "V"]);
    expect(ana.absentStreak).toBe(0);
    expect(ana.awayWards).toEqual(["pirituba", "vista-verde"]);
    expect(bia.absentStreak).toBe(3);
  });
  it("no relatório do mês conta como quem veio", () => {
    const r = peopleByAttendance(members, sheets, sundays, away)!;
    expect(r.people.map((p) => [p.name, p.group, p.away])).toEqual([["Ana", "sempre", 3], ["Bia", "nenhum", 0]]);
  });
});
