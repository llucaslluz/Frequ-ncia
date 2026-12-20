// Lê uma lista colada (um nome por linha; também aceita ";" ou CSV simples).
import { normalizeName } from "./text";

export function parseNames(text: string, existing: string[]): { names: string[]; duplicates: number } {
  const seen = new Set(existing.map(normalizeName));
  const names: string[] = [];
  let duplicates = 0;
  for (const raw of text.split(/\r?\n|;/)) {
    const name = raw.replace(/^\s*\d+[\s.)-]+/, "").replace(/\s+/g, " ").replace(/^"|"$/g, "").trim();
    if (name.length < 2) continue;
    const key = normalizeName(name);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    names.push(name.slice(0, 120));
  }
  return { names, duplicates };
}
