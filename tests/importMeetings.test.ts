import { describe, expect, it } from "vitest";
import { parseMeetingLines } from "../src/lib/importMeetings";

describe("parseMeetingLines", () => {
  it("lê ala, data e presentes", () => {
    const r = parseMeetingLines("Jaraguá;06/12/2026;101\n\nsao domingos;2026-12-13;83\n");
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { wardId: "jaragua", date: "2026-12-06", attendance: 101 },
      { wardId: "sao-domingos", date: "2026-12-13", attendance: 83 },
    ]);
  });
  it("aponta a linha errada", () => {
    expect(parseMeetingLines("Outra;06/12/2026;10").errors[0]).toContain("Linha 1");
  });
});
