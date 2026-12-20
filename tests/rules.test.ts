import { describe, expect, it } from "vitest";
import { canView, canWrite, visibleWards } from "../shared/permissions";
import { retentionCutoff } from "../shared/retention";
import type { User } from "../shared/types";
import { validateMeeting, validateRegularity } from "../shared/validation";

const u = (role: User["role"], wardId: User["wardId"] = null): User => ({ id: "x", email: "x@x", name: "", role, wardId });

describe("permissões", () => {
  it("estaca vê todas as alas; ala vê só a sua", () => {
    expect(visibleWards(u("admin"))).toHaveLength(5);
    expect(visibleWards(u("stake"))).toHaveLength(5);
    expect(visibleWards(u("clerk", "jaragua"))).toEqual(["jaragua"]);
    expect(canView(u("bishopric", "pirituba"), "jaragua")).toBe(false);
  });
  it("presidência consulta, não lança", () => {
    expect(canWrite(u("stake"), "jaragua")).toBe(false);
    expect(canWrite(u("admin"), "jaragua")).toBe(true);
    expect(canWrite(u("clerk", "jaragua"), "jaragua")).toBe(true);
    expect(canWrite(u("clerk", "jaragua"), "pirituba")).toBe(false);
  });
});

describe("retenção de 3 anos", () => {
  it("corte considera os 7 dias de backup", () => {
    expect(retentionCutoff("2026-12-20")).toBe("2023-12-27");
    expect(retentionCutoff("2026-12-20", 30)).toBe("2024-01-19");
  });
});

describe("validação", () => {
  const today = "2026-12-20";
  const ok = { wardId: "jaragua" as const, date: "2026-12-13", attendance: 100, baptisms: 0 };
  it("aceita lançamento válido", () => expect(validateMeeting(ok, today).ok).toBe(true));
  it("recusa dia que não é domingo, futuro, negativo e antigo", () => {
    expect(validateMeeting({ ...ok, date: "2026-12-14" }, today).ok).toBe(false);
    expect(validateMeeting({ ...ok, date: "2026-12-27" }, today).ok).toBe(false);
    expect(validateMeeting({ ...ok, attendance: -1 }, today).ok).toBe(false);
    expect(validateMeeting({ ...ok, attendance: 1.5 }, today).ok).toBe(false);
    expect(validateMeeting({ ...ok, date: "2020-01-05" }, today).ok).toBe(false);
    expect(validateMeeting({ ...ok, wardId: "outra" as never }, today).ok).toBe(false);
  });
  it("regularidade: soma das faixas deve fechar com pessoas diferentes", () => {
    const base = { wardId: "jaragua" as const, month: "2026-02", sundays: 4, distinctPeople: 150, distribution: { 4: 90, 3: 15, 2: 30, 1: 15 } };
    expect(validateRegularity(base, today).ok).toBe(true);
    expect(validateRegularity({ ...base, distinctPeople: 149 }, today).ok).toBe(false);
    expect(validateRegularity({ ...base, sundays: 5 }, today).ok).toBe(false);
    expect(validateRegularity({ ...base, month: "2027-01" }, today).ok).toBe(false);
  });
});
