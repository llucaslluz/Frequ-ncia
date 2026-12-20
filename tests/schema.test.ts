// @vitest-environment node
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleApi } from "../worker/src/api";
import { MIGRATIONS } from "../worker/src/migrations.gen";
import { migrate } from "../worker/src/schema";
import { createFakeD1 } from "./fakeD1";

describe("criação automática do banco", () => {
  it("migrations.gen.ts está em dia com db/migrations", () => {
    const files = readdirSync(new URL("../db/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
    expect(MIGRATIONS.map((m) => m.name)).toEqual(files);
  });

  it("cria todas as tabelas num banco vazio, uma única vez", async () => {
    const { d1, raw } = createFakeD1({ empty: true });
    expect(await migrate(d1)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(await migrate(d1)).toEqual([]);
    const tables = (raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    for (const t of ["wards", "users", "meetings", "regularity", "audit_log", "members", "attendance_marks", "app_schema"]) expect(tables).toContain(t);
    expect(raw.prepare("SELECT COUNT(*) AS n FROM wards").get()).toEqual({ n: 5 });
  });

  it("o e-mail de ADMIN_EMAIL vira administrador no primeiro acesso; outros continuam barrados", async () => {
    const { d1 } = createFakeD1({ empty: true });
    await migrate(d1);
    const env = { DB: d1, ADMIN_EMAIL: " Lider@Exemplo.com " };
    const call = (email: string) => handleApi(new Request("https://f.example/api/me"), env, { email: async () => email, today: () => "2026-12-20" });
    expect((await call("outro@exemplo.com")).status).toBe(403);
    const r = await call("lider@exemplo.com");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { role: string }).role).toBe("admin");
  });
});
