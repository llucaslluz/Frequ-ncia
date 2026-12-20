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

  it("outra ala, presidência e administrador não veem os nomes", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    expect((await call("bispo.pirituba@x.com", "GET", "/members?ward=jaragua")).status).toBe(403);
    expect((await call("estaca@x.com", "GET", "/members?ward=jaragua")).status).toBe(403);
    expect((await call("admin@x.com", "GET", "/members?ward=jaragua")).status).toBe(403);
    expect((await call("estaca@x.com", "POST", "/members", { wardId: "jaragua", names: ["X Y"] })).status).toBe(403);
    expect((await call("bispo.pirituba@x.com", "GET", "/marks?ward=jaragua&from=2026-12-01&to=2026-12-20")).status).toBe(403);
  });

  it("outra ala não consegue tirar nome de Jaraguá", async () => {
    await call(SEC, "POST", "/members", { wardId: "jaragua", names: ["Ana Souza"] });
    const [ana] = await j(call(SEC, "GET", "/members?ward=jaragua"));
    expect((await call("bispo.pirituba@x.com", "DELETE", `/members/${ana.id}`)).status).toBe(404);
    expect((await j(call(SEC, "GET", "/members?ward=jaragua"))).length).toBe(1);
  });

  it("administrador envia a lista inicial e recebe só a quantidade", async () => {
    const r = await call("admin@x.com", "POST", "/members", { wardId: "jaragua", names: ["Ana Souza", "Bruno Lima", "Carla Dias"] });
    expect(r.status).toBe(201);
    expect(await j(r)).toEqual({ added: 3 });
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
