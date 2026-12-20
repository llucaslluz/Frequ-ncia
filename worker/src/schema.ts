import { MIGRATIONS } from "./migrations.gen";

/** Divide um arquivo .sql em comandos (sem comentários "--"). Não suporta gatilhos com BEGIN…END. */
export function splitSql(sql: string): string[] {
  return sql
    .split("\n")
    .map((l) => l.replace(/--.*$/, ""))
    .join("\n")
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

let ready: Promise<void> | null = null;

/**
 * Garante que o banco tem todas as tabelas. Roda uma vez por instância do Worker.
 * Cada migração é aplicada numa transação junto com o registro da versão,
 * então duas requisições simultâneas não aplicam a mesma migração duas vezes.
 */
export function ensureSchema(db: D1Database): Promise<void> {
  const p = ready ?? migrate(db).then(() => undefined, (e) => { ready = null; throw e; });
  ready = p;
  return p;
}

export async function migrate(db: D1Database): Promise<number[]> {
  await db.prepare("CREATE TABLE IF NOT EXISTS app_schema (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)").run();
  const { results } = await db.prepare("SELECT version FROM app_schema").all<{ version: number }>();
  const done = new Set(results.map((r) => r.version));
  const applied: number[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    try {
      await db.batch([
        ...splitSql(m.sql).map((s) => db.prepare(s)),
        db.prepare("INSERT INTO app_schema (version, name, applied_at) VALUES (?, ?, ?)").bind(m.version, m.name, new Date().toISOString()),
      ]);
      applied.push(m.version);
    } catch (e) {
      // Outra requisição pode ter aplicado ao mesmo tempo: confere antes de falhar.
      const again = await db.prepare("SELECT 1 AS ok FROM app_schema WHERE version = ?").bind(m.version).first();
      if (!again) throw e;
    }
  }
  return applied;
}

/** Só para testes. */
export function resetSchemaCache() {
  ready = null;
}
