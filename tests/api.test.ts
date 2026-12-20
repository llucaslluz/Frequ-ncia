// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { handleApi, runRetention } from "../worker/src/api";
import type { Env } from "../worker/src/env";
import { createFakeD1 } from "./fakeD1";

const TODAY = "2026-12-20";
let env: Env;
let raw: ReturnType<typeof createFakeD1>["raw"];

function call(email: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const req = new Request(`https://freq.example/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "frequencia", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handleApi(req, env, { email: async () => email, today: () => TODAY });
}

beforeEach(() => {
  const f = createFakeD1();
  raw = f.raw;
  env = { DB: f.d1, BACKUP_RECOVERY_DAYS: "7" };
  raw.exec(`INSERT INTO users (id, email, name, role, ward_id) VALUES
    ('a','admin@x.com','Admin','admin',NULL),
    ('s','estaca@x.com','Estaca','stake',NULL),
    ('j','sec.jaragua@x.com','Sec J','clerk','jaragua'),
    ('p','bispo.pirituba@x.com','Bispo P','bishopric','pirituba')`);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const j = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

const meeting = { wardId: "jaragua", date: "2026-12-13", attendance: 120, baptisms: 1 };

describe("API", () => {
  it("recusa e-mail não cadastrado", async () => {
    const r = await call("intruso@x.com", "GET", "/me");
    expect(r.status).toBe(403);
  });

  it("recusa alteração sem cabeçalho anti-CSRF", async () => {
    const r = await call("sec.jaragua@x.com", "PUT", "/meetings", meeting, { "X-Requested-With": "" });
    expect(r.status).toBe(403);
  });

  it("secretaria lança na própria ala e impede duplicidade", async () => {
    const r1 = await call("sec.jaragua@x.com", "PUT", "/meetings", meeting);
    expect(r1.status).toBe(201);
    const r2 = await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, attendance: 999 });
    expect(r2.status).toBe(409);
    const body = await j(r2);
    expect(body.existing.attendance).toBe(120);
    const count = raw.prepare("SELECT COUNT(*) AS n FROM meetings").get() as { n: number };
    expect(count.n).toBe(1);
  });

  it("secretaria não lança nem vê outra ala", async () => {
    expect((await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, wardId: "pirituba" })).status).toBe(403);
    await call("bispo.pirituba@x.com", "PUT", "/meetings", { ...meeting, wardId: "pirituba" });
    const list = await j(call("sec.jaragua@x.com", "GET", "/meetings"));
    expect(list).toHaveLength(0);
    expect((await call("sec.jaragua@x.com", "GET", "/meetings?ward=pirituba")).status).toBe(403);
  });

  it("presidência vê todas as alas, mas não lança", async () => {
    await call("sec.jaragua@x.com", "PUT", "/meetings", meeting);
    await call("bispo.pirituba@x.com", "PUT", "/meetings", { ...meeting, wardId: "pirituba" });
    const list = await j(call("estaca@x.com", "GET", "/meetings"));
    expect(list).toHaveLength(2);
    expect((await call("estaca@x.com", "PUT", "/meetings", { ...meeting, date: "2026-12-06" })).status).toBe(403);
  });

  it("correção exige motivo e versão; conflito é detectado; auditoria registrada", async () => {
    const created = await j(call("sec.jaragua@x.com", "PUT", "/meetings", meeting));
    expect((await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, attendance: 118, expectedVersion: 1 })).status).toBe(400);
    const ok = await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, attendance: 118, expectedVersion: created.version, reason: "recontagem" });
    expect(ok.status).toBe(200);
    expect((await j(ok)).version).toBe(2);
    const stale = await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, attendance: 117, expectedVersion: 1, reason: "x" });
    expect(stale.status).toBe(409);
    const audit = await j(call("sec.jaragua@x.com", "GET", "/audit"));
    expect(audit.map((a: { action: string }) => a.action).sort()).toEqual(["corrigir", "criar"]);
  });

  it("valida domingo e números", async () => {
    expect((await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, date: "2026-12-14" })).status).toBe(400);
    expect((await call("sec.jaragua@x.com", "PUT", "/meetings", { ...meeting, attendance: -5 })).status).toBe(400);
  });

  it("exclusão com motivo e permissão", async () => {
    const created = await j(call("sec.jaragua@x.com", "PUT", "/meetings", meeting));
    expect((await call("bispo.pirituba@x.com", "DELETE", `/meetings/${created.id}`, { reason: "x" })).status).toBe(404);
    expect((await call("sec.jaragua@x.com", "DELETE", `/meetings/${created.id}`, {})).status).toBe(400);
    expect((await call("sec.jaragua@x.com", "DELETE", `/meetings/${created.id}`, { reason: "lançado em dobro" })).status).toBe(200);
  });

  it("apuração de regularidade (exemplo obrigatório)", async () => {
    const body = { wardId: "jaragua", month: "2026-02", sundays: 4, distinctPeople: 150, distribution: { 4: 90, 3: 15, 2: 30, 1: 15 } };
    expect((await call("sec.jaragua@x.com", "PUT", "/regularity", body)).status).toBe(200);
    expect((await call("sec.jaragua@x.com", "PUT", "/regularity", { ...body, distinctPeople: 151 })).status).toBe(400);
    const list = await j(call("estaca@x.com", "GET", "/regularity"));
    expect(list[0].distribution).toEqual({ 4: 90, 3: 15, 2: 30, 1: 15 });
  });

  it("somente administrador gerencia usuários", async () => {
    expect((await call("estaca@x.com", "GET", "/users")).status).toBe(403);
    const r = await call("admin@x.com", "PUT", "/users", { email: "Novo@X.com", name: "Novo", role: "clerk", wardId: "vista-verde" });
    expect(r.status).toBe(200);
    expect((await call("novo@x.com", "GET", "/me")).status).toBe(200);
    expect((await call("admin@x.com", "PUT", "/users", { email: "y@x.com", role: "clerk" })).status).toBe(400);
  });

  it("exclui automaticamente dados com mais de 3 anos (menos o prazo de backup)", async () => {
    raw.exec(`INSERT INTO meetings (id, ward_id, date, attendance, updated_by) VALUES
      ('old','jaragua','2023-12-24',100,'x'), ('edge','jaragua','2023-12-31',100,'x'), ('new','jaragua','2026-12-13',100,'x')`);
    const r = await runRetention(env, TODAY);
    expect(r.meetings).toBe(1);
    const left = raw.prepare("SELECT id FROM meetings ORDER BY date").all() as { id: string }[];
    expect(left.map((x) => x.id)).toEqual(["edge", "new"]);
  });

  it("banco recusa duplicidade e dia que não é domingo mesmo sem a API", () => {
    raw.exec(`INSERT INTO meetings (id, ward_id, date, attendance, updated_by) VALUES ('m1','jaragua','2026-12-13',1,'x')`);
    expect(() => raw.exec(`INSERT INTO meetings (id, ward_id, date, attendance, updated_by) VALUES ('m2','jaragua','2026-12-13',1,'x')`)).toThrow();
    expect(() => raw.exec(`INSERT INTO meetings (id, ward_id, date, attendance, updated_by) VALUES ('m3','jaragua','2026-12-14',1,'x')`)).toThrow();
  });
});
