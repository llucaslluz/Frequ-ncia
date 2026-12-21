import { WARDS } from "../../shared/wards";
import { normalizeName } from "./text";

export interface ImportRow {
  wardId: string;
  date: string;
  attendance: number;
}

/** Lê linhas "Ala;DD/MM/AAAA;presentes" (também aceita AAAA-MM-DD, vírgula ou tabulação). */
export function parseMeetingLines(text: string): { rows: ImportRow[]; errors: string[] } {
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const parts = line.split(/[;,\t]/).map((p) => p.trim());
    const fail = () => errors.push(`Linha ${i + 1}: use Ala;DD/MM/AAAA;presentes.`);
    if (parts.length !== 3) return fail();
    const key = normalizeName(parts[0]);
    const ward = WARDS.find((w) => normalizeName(w.name) === key || w.id === parts[0]);
    const br = parts[1].match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const date = br ? `${br[3]}-${br[2]}-${br[1]}` : parts[1];
    if (!ward || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d+$/.test(parts[2])) return fail();
    rows.push({ wardId: ward.id, date, attendance: Number(parts[2]) });
  });
  return { rows, errors };
}
