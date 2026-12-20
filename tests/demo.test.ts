import { describe, expect, it } from "vitest";
import { sundaysInMonth } from "../shared/dates";
import { regularityStats } from "../shared/metrics";
import { generateDemo, EXAMPLE_MONTH, EXAMPLE_WARD } from "../src/data/demoSeed";
import { DemoSource, DemoStore, DEMO_PROFILES } from "../src/data/demoSource";
import { DuplicateError, PermissionError } from "../src/data/source";

const TODAY = "2026-12-20";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

describe("dados de demonstração", () => {
  const demo = generateDemo(TODAY);

  it("contém o exemplo obrigatório em Jaraguá, fev/2026", () => {
    const ms = demo.meetings.filter((m) => m.wardId === EXAMPLE_WARD && m.date.startsWith(EXAMPLE_MONTH));
    expect(ms.map((m) => m.attendance)).toEqual([120, 120, 120, 120]);
    const reg = demo.regularity.find((r) => r.wardId === EXAMPLE_WARD && r.month === EXAMPLE_MONTH)!;
    const st = regularityStats(reg)!;
    expect(st.distinctPeople).toBe(150);
    expect(st.pctAll).toBe(60);
  });

  it("chamada nominal do exemplo bate com o total", () => {
    for (const d of sundaysInMonth(EXAMPLE_MONTH)) {
      const marks = Object.values(demo.chamadas[`${EXAMPLE_WARD}|${d}`]);
      expect(marks.filter((x) => x === "P")).toHaveLength(120);
    }
  });

  it("apurações geradas são consistentes com os lançamentos", () => {
    for (const r of demo.regularity) {
      const total = demo.meetings.filter((m) => m.wardId === r.wardId && m.date.startsWith(r.month)).reduce((a, b) => a + b.attendance, 0);
      expect(regularityStats(r)!.presencesFromDistribution).toBe(total);
    }
  });

  it("guarda no máximo 3 anos e tem pendências propositais", () => {
    expect(demo.meetings.every((m) => m.date >= "2023-12-27")).toBe(true);
    expect(demo.meetings.some((m) => m.wardId === "sao-domingos" && m.date === TODAY)).toBe(false);
  });

  it("não usa nomes repetidos", () => {
    for (const list of Object.values(demo.members)) expect(new Set(list).size).toBe(list.length);
  });
});

describe("fonte de demonstração (mesmas regras do servidor)", () => {
  const clerk = DEMO_PROFILES.find((p) => p.id === "demo-clerk-jaragua")!;
  const stake = DEMO_PROFILES.find((p) => p.id === "demo-stake")!;

  it("isola as alas por perfil", async () => {
    const store = new DemoStore(memoryStorage(), TODAY);
    const snap = await new DemoSource(store, clerk, TODAY).load();
    expect(new Set(snap.meetings.map((m) => m.wardId))).toEqual(new Set(["jaragua"]));
    const all = await new DemoSource(store, stake, TODAY).load();
    expect(new Set(all.meetings.map((m) => m.wardId)).size).toBe(5);
  });

  it("impede duplicidade, exige permissão e registra correções", async () => {
    const store = new DemoStore(memoryStorage(), TODAY);
    const src = new DemoSource(store, clerk, TODAY);
    const existing = { ...store.get().meetings.find((m) => m.wardId === "jaragua" && m.date === "2026-12-13")! };
    await expect(src.saveMeeting({ wardId: "jaragua", date: "2026-12-13", attendance: 1, baptisms: 0 })).rejects.toBeInstanceOf(DuplicateError);
    await expect(src.saveMeeting({ wardId: "pirituba", date: "2026-12-20", attendance: 1, baptisms: 0 })).rejects.toBeInstanceOf(PermissionError);
    const upd = await src.saveMeeting({ wardId: "jaragua", date: "2026-12-13", attendance: 99, baptisms: 0 }, { expectedVersion: existing.version, reason: "teste" });
    expect(upd.version).toBe(existing.version + 1);
    expect((await src.audit())[0].action).toBe("corrigir");
  });
});
