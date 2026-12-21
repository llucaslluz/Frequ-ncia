// Simulação mínima do Cloudflare D1 sobre o SQLite embutido do Node (node:sqlite), para testes da API.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type Param = string | number | null;

class Stmt {
  params: Param[] = [];
  constructor(private db: DatabaseSync, public sql: string) {}
  bind(...args: unknown[]) {
    const s = new Stmt(this.db, this.sql);
    s.params = args.map((a) => (a === undefined ? null : (a as Param)));
    return s;
  }
  async first<T>() {
    return (this.db.prepare(this.sql).get(...this.params) as T) ?? null;
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[] };
  }
  runSync() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { meta: { changes: Number(r.changes) } };
  }
  async run() {
    return this.runSync();
  }
}

export function createFakeD1(opts: { empty?: boolean } = {}) {
  const db = new DatabaseSync(":memory:");
  if (!opts.empty) for (const f of ["0001_init.sql", "0002_members.sql", "0003_visitors.sql", "0004_name_count.sql"]) db.exec(readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), "utf8"));
  const d1 = {
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s.runSync());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return { d1: d1 as unknown as D1Database, raw: db };
}
