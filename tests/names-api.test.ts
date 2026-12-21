import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { handleApi, runRetention } from "../worker/src/api";
import type { Env } from "../worker/src/env";
import { createFakeD1 } from "./fakeD1";

const TODAY = "2026-12-20";
let env: Env;
let raw: ReturnType<typeof createFakeD1>["raw"];

function call(email: string, method: string, path: string, body?: unknown) {
  const req = new Request(`https://freq.example/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "frequencia" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handleApi(req, env, { email: async () => email, today: () => TODAY });
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const j = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

const SEC = "sec.jaragua@x.com";
const BISPO_J = "bispo.jaragua@x.com";

beforeEach(() => {
  const f = createFakeD1();
  raw = f.raw;
  env = { DB: f.d1, BACKUP_RECOVERY_DAYS: "7" };
  raw.exec(`INSERT INTO users (id, email, name, role, ward_id) VALUES
    ('a','admin@x.com','Admin','admin',NULL),
    ('s','estaca@x.com','Estaca','stake',NULL),
    ('j','sec.jaragua@x.com','Sec J','clerk','jaragua'),
    ('b','bispo.jaragua@x.com','Bispo J','bishopric','jaragua'),
    ('p','bispo.pirituba@x.com','Bispo P','bishopric','pirituba')`);
});

describe("API de nomes", () => {
  it("secretaria inclui, lista e tira nomes da própria ala; bispado da ala vê os mesmos nomes", async () => {
    const r = await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "Bruno Lima"] });
    expect(r.status).toBe(201);
    const list = await j(call(BISPO_J, "GET", "/members?ward=jaragua"));
    expect(list.map((m: { name: string }) => m.name).sort()).toEqual(["Ana Souza", "Bruno Lima"]);
    const ana = list.find((m: { name: string }) => m.name === "Ana Souza");
    expect((await call(SEC, "DELETE", `/members/${ana.id}`)).status).toBeLessThan(300);
    expect((await j(call(SEC, "GET", "/members?ward=jaragua"))).length).toBe(1);
  });

  it("outra ala e presidência não veem os nomes; administrador vê", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    expect((await call("bispo.pirituba@x.com", "GET", "/members?ward=jaragua")).status).toBe(403);
    expect((await call("estaca@x.com", "GET", "/members?ward=jaragua")).status).toBe(403);
    expect((await call("admin@x.com", "GET", "/members?ward=jaragua")).status).toBe(200);
    expect((await call("estaca@x.com", "POST", "/members", { wardId: "jaragua", names: ["X Y"] })).status).toBe(403);
    expect((await call("bispo.pirituba@x.com", "GET", "/marks?ward=jaragua&from=2026-12-01&to=2026-12-20")).status).toBe(403);
  });

  it("outra ala não consegue tirar nome de Jaraguá", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    expect((await call("bispo.pirituba@x.com", "DELETE", `/members/${ana.id}`)).status).toBe(404);
    expect((await j(call(SEC, "GET", "/members?ward=jaragua"))).length).toBe(1);
  });

  it("administrador envia a lista inicial", async () => {
    const r = await call("admin@x.com", "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "Bruno Lima", "Carla Dias"] });
    expect(r.status).toBe(201);
    expect((await j(r)).length).toBe(3);
    expect((await j(call(SEC, "GET", "/members?ward=jaragua"))).length).toBe(3);
  });

  it("salva a chamada; ignora marcações de membro de outra ala; substitui a chamada ao corrigir", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "Bruno Lima"] });
    await call("bispo.pirituba@x.com", "POST", "/members", { wardId: "pirituba", names: ["Pedro Alves"] });
    const [ana, bruno] = (await j(call(SEC, "GET", "/members?ward=jaragua"))).sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
    const [pedro] = await j(call("bispo.pirituba@x.com", "GET", "/members?ward=pirituba"));

    const put = await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "P", [bruno.id]: "A", [pedro.id]: "P" } });
    expect(put.status).toBeLessThan(300);
    let rows = await j(call(BISPO_J, "GET", "/marks?ward=jaragua&from=2026-12-01&to=2026-12-20"));
    expect(rows.length).toBe(2);
    expect(raw.prepare("SELECT COUNT(*) AS n FROM attendance_marks WHERE member_id = ?").get(pedro.id)).toEqual({ n: 0 });

    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "A" } });
    rows = await j(call(SEC, "GET", "/marks?ward=jaragua&from=2026-12-01&to=2026-12-20"));
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("A");
  });

  it("recusa chamada em dia que não é domingo, no futuro ou com valor inválido", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    expect((await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-14", marks: { [ana.id]: "P" } })).status).toBe(400);
    expect((await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-27", marks: { [ana.id]: "P" } })).status).toBe(400);
    expect((await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "X" } })).status).toBe(400);
  });

  it("tirar um nome apaga também o histórico dele", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "P" } });
    await call(SEC, "DELETE", `/members/${ana.id}`);
    expect(raw.prepare("SELECT COUNT(*) AS n FROM attendance_marks").get()).toEqual({ n: 0 });
  });

  it("exclusão automática também apaga chamadas antigas", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    raw.prepare("INSERT INTO attendance_marks (member_id, ward_id, date, status, updated_at, updated_by) VALUES (?, 'jaragua', '2023-12-17', 'P', '', '')").run(ana.id);
    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "P" } });
    await runRetention(env, TODAY);
    const left = raw.prepare("SELECT date FROM attendance_marks").all() as { date: string }[];
    expect(left.map((r) => r.date)).toEqual(["2026-12-13"]);
  });

  it("administrador vê só as quantidades, não duplica nomes ao reenviar e apaga a lista de uma ala", async () => {
    await call("admin@x.com", "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "Bruno Lima", "Ana Souza"] });
    await call("admin@x.com", "POST", "/members", { wardId: "jaragua", names: ["ana souza", "Carla Dias"] });
    const counts = await j(call("admin@x.com", "GET", "/members/count"));
    expect(counts.jaragua).toBe(3);
    expect(counts.pirituba).toBe(0);
    expect((await call("estaca@x.com", "GET", "/members/count")).status).toBe(403);
    expect((await call("bispo.pirituba@x.com", "DELETE", "/members?ward=jaragua")).status).toBe(403);
    const r = await j(call("admin@x.com", "DELETE", "/members?ward=jaragua"));
    expect(r.removed).toBe(3);
    expect((await j(call("admin@x.com", "GET", "/members/count"))).jaragua).toBe(0);
  });
});

describe("visitantes e membros em outra ala", () => {
  const SUN = "2026-12-13";
  async function seed() {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "João Gonçalves"] });
    const pid = "p1";
    raw.exec(`INSERT INTO members (id, ward_id, name, created_by) VALUES ('${pid}','pirituba','Sidney Camargo','x')`);
    return pid;
  }
  it("guarda visitantes por tipo e só aceita domingo e tipos válidos", async () => {
    await seed();
    const ok = await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: SUN, visitors: [{ name: " Maria  Silva ", kind: "conhecendo" }, { name: "Pedro", kind: "outra_estaca" }] });
    expect(ok.status).toBe(200);
    const rows = await j(call(SEC, "GET", `/visitors?ward=jaragua&from=${SUN}&to=${SUN}`));
    expect(rows.map((r: { name: string; kind: string }) => [r.name, r.kind])).toEqual([["Maria Silva", "conhecendo"], ["Pedro", "outra_estaca"]]);
    expect((await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: SUN, visitors: [{ name: "X", kind: "conhecendo" }] })).status).toBe(400);
    expect((await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: SUN, visitors: [{ name: "Fulano", kind: "inventado" }] })).status).toBe(400);
    expect((await call(SEC, "PUT", "/visitors", { wardId: "pirituba", date: SUN, visitors: [] })).status).toBe(403);
    expect((await call(SEC, "GET", "/visitors?ward=pirituba")).status).toBe(403);
  });
  it("pesquisa nomes só das outras alas, sem acento, a partir de 3 letras", async () => {
    await seed();
    expect(await j(call(SEC, "GET", "/members/search?ward=jaragua&q=si"))).toEqual([]);
    const r = await j(call(SEC, "GET", "/members/search?ward=jaragua&q=sidney%20cam"));
    expect(r).toEqual([{ id: "p1", name: "Sidney Camargo", wardId: "pirituba" }]);
    // Nomes da própria ala não entram; quem não vê nomes não pesquisa.
    expect(await j(call(SEC, "GET", "/members/search?ward=jaragua&q=goncalves"))).toEqual([]);
    expect((await call(SEC, "GET", "/members/search?ward=pirituba&q=sidney")).status).toBe(403);
  });
  it("membro marcado em outra ala aparece para a ala de origem; id inventado ou da própria ala é ignorado", async () => {
    const pid = await seed();
    const own = (await j(call(SEC, "GET", "/members?ward=jaragua")))[0].id;
    await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: SUN, visitors: [{ kind: "outra_ala", memberId: pid }, { kind: "outra_ala", memberId: "nao-existe" }, { kind: "outra_ala", memberId: own }] });
    const rows = await j(call(SEC, "GET", `/visitors?ward=jaragua&from=${SUN}&to=${SUN}`));
    expect(rows).toEqual([{ date: SUN, name: "Sidney Camargo", kind: "outra_ala", home_ward_id: "pirituba", member_id: pid }]);
    expect(await j(call("bispo.pirituba@x.com", "GET", `/away?ward=pirituba&from=${SUN}&to=${SUN}`))).toEqual([{ member_id: pid, date: SUN, ward_id: "jaragua" }]);
    expect((await call(SEC, "GET", "/away?ward=pirituba")).status).toBe(403);
    // Tirar o membro da lista apaga também a visita.
    await call("bispo.pirituba@x.com", "DELETE", `/members/${pid}`);
    expect(await j(call(SEC, "GET", `/visitors?ward=jaragua&from=${SUN}&to=${SUN}`))).toEqual([]);
  });
});

describe("recomeçar os testes", () => {
  it("só o administrador apaga, com confirmação; nomes e usuários ficam", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const id = (await j(call(SEC, "GET", "/members?ward=jaragua")))[0].id;
    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [id]: "P" } });
    await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: "2026-12-13", visitors: [{ name: "Pedro", kind: "outro" }] });
    await call(SEC, "PUT", "/meetings", { wardId: "jaragua", date: "2026-12-13", attendance: 2, baptisms: 0, notes: "" });
    expect((await call(SEC, "POST", "/reset", { confirm: "APAGAR" })).status).toBe(403);
    expect((await call("admin@x.com", "POST", "/reset", {})).status).toBe(400);
    expect((await call("admin@x.com", "POST", "/reset", { confirm: "APAGAR" })).status).toBe(200);
    const n = (t: string) => (raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    expect(["meetings", "attendance_marks", "visitors", "regularity", "audit_log"].map(n)).toEqual([0, 0, 0, 0, 0]);
    expect(n("members")).toBe(1);
    expect(n("users")).toBe(5);
  });
});

describe("importação de lançamentos", () => {
  it("só o administrador importa; domingos já lançados ficam como estão", async () => {
    const rows = [
      { wardId: "jaragua", date: "2026-11-01", attendance: 118 },
      { wardId: "pirituba", date: "2026-11-01", attendance: 134 },
    ];
    expect((await call(SEC, "POST", "/meetings/import", { rows })).status).toBe(403);
    expect((await call("admin@x.com", "POST", "/meetings/import", { rows: [{ wardId: "jaragua", date: "2026-11-02", attendance: 1 }] })).status).toBe(400);
    const a = await j(call("admin@x.com", "POST", "/meetings/import", { rows }));
    expect(a.created + a.skipped).toBe(2);
    const b = await j(call("admin@x.com", "POST", "/meetings/import", { rows }));
    expect(b).toEqual({ created: 0, skipped: 2 });
  });
});

describe("contagem e total por nome", () => {
  const meeting = async () => (await j(call(SEC, "GET", "/meetings?ward=jaragua&from=2026-12-01&to=2026-12-20"))).find((m: { date: string }) => m.date === "2026-12-13");

  it("a chamada por nome não substitui a contagem; os dois totais ficam guardados", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "Bruno Lima"] });
    const [ana, bruno] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    expect((await call(SEC, "PUT", "/meetings", { wardId: "jaragua", date: "2026-12-13", attendance: 83, baptisms: 0 })).status).toBe(201);
    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "P", [bruno.id]: "P" } });
    expect(await meeting()).toMatchObject({ attendance: 83, nameCount: 2, counted: true });
    await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: "2026-12-13", visitors: [{ name: "Marcos Oliveira", kind: "conhecendo" }] });
    expect(await meeting()).toMatchObject({ attendance: 83, nameCount: 3, counted: true });
  });

  it("sem contagem, vale o total por nome até a contagem ser lançada (sem pedir motivo)", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    await call(SEC, "PUT", "/visitors", { wardId: "jaragua", date: "2026-12-13", visitors: [{ name: "Marcos Oliveira", kind: "conhecendo" }] });
    expect(await meeting()).toBeUndefined();
    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "P" } });
    expect(await meeting()).toMatchObject({ attendance: 2, nameCount: 2, counted: false });
    expect((await call(SEC, "PUT", "/meetings", { wardId: "jaragua", date: "2026-12-13", attendance: 90, baptisms: 0 })).status).toBe(200);
    expect(await meeting()).toMatchObject({ attendance: 90, nameCount: 2, counted: true });
    expect((await call(SEC, "PUT", "/meetings", { wardId: "jaragua", date: "2026-12-13", attendance: 91, baptisms: 0 })).status).toBe(409);
  });

  it("a importação preenche a contagem de domingo que só tinha chamada", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    await call(SEC, "PUT", "/marks", { wardId: "jaragua", date: "2026-12-13", marks: { [ana.id]: "P" } });
    const r = await j(call("admin@x.com", "POST", "/meetings/import", { rows: [{ wardId: "jaragua", date: "2026-12-13", attendance: 117 }] }));
    expect(r).toEqual({ created: 1, skipped: 0 });
    expect(await meeting()).toMatchObject({ attendance: 117, nameCount: 1, counted: true });
  });
});

describe("migração 0004: recupera contagens substituídas pela chamada", () => {
  it("volta a contagem anterior e guarda o valor da chamada como total por nome", () => {
    const db = new DatabaseSync(":memory:");
    const sql = (f: string) => readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), "utf8");
    for (const f of ["0001_init.sql", "0002_members.sql", "0003_visitors.sql"]) db.exec(sql(f));
    const X = "Atualizado pela chamada por nome";
    db.exec(`INSERT INTO meetings (id, ward_id, date, attendance, updated_by) VALUES
      ('m1','sao-domingos','2026-12-20',2,'a'), ('m2','sao-domingos','2026-12-13',83,'a'), ('m3','sao-domingos','2026-11-29',71,'a');
      INSERT INTO audit_log (id, at, user_email, action, ward_id, date, before, after, reason) VALUES
      ('1','2026-12-21T10:00:00Z','a','criar','sao-domingos','2026-12-20',NULL,'{"attendance":75}',''),
      ('2','2026-12-21T12:00:00Z','a','corrigir','sao-domingos','2026-12-20','{"attendance":75,"baptisms":0}','{"attendance":1}','${X}'),
      ('3','2026-12-21T12:05:00Z','a','corrigir','sao-domingos','2026-12-20','{"attendance":1,"baptisms":0}','{"attendance":2}','${X}'),
      ('4','2026-12-21T10:00:00Z','a','criar','sao-domingos','2026-12-13',NULL,'{"attendance":83}',''),
      ('5','2026-12-21T10:00:00Z','a','criar','sao-domingos','2026-11-29',NULL,'{"attendance":3}',''),
      ('6','2026-12-21T12:00:00Z','a','corrigir','sao-domingos','2026-11-29','{"attendance":3}','{"attendance":5}','${X}'),
      ('7','2026-12-21T13:00:00Z','a','corrigir','sao-domingos','2026-11-29','{"attendance":5}','{"attendance":71}','Contei errado')`);
    db.exec(sql("0004_name_count.sql"));
    const rows = db.prepare("SELECT id, attendance, name_count, counted FROM meetings ORDER BY id").all();
    expect(rows).toEqual([
      { id: "m1", attendance: 75, name_count: 2, counted: 1 },
      { id: "m2", attendance: 83, name_count: null, counted: 1 },
      { id: "m3", attendance: 71, name_count: null, counted: 1 },
    ]);
  });
});
