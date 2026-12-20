// Gera worker/src/migrations.gen.ts a partir de db/migrations/*.sql.
// O Worker aplica essas migrações sozinho na primeira requisição (não precisa rodar comandos no deploy).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../db/migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
const list = files.map((f) => ({ version: Number(f.slice(0, 4)), name: f, sql: readFileSync(new URL(f, dir), "utf8") }));
const out = `// ARQUIVO GERADO por scripts/gen-migrations.mjs — não edite à mão. Rode: npm run gen:migrations\nexport const MIGRATIONS: { version: number; name: string; sql: string }[] = ${JSON.stringify(list, null, 2)};\n`;
writeFileSync(new URL("../worker/src/migrations.gen.ts", import.meta.url), out);
console.log(`migrations.gen.ts: ${files.join(", ")}`);
