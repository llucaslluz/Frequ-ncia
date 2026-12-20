import { isSunday, isValidISODate, sundaysInMonth } from "./dates";
import { retentionCutoff } from "./retention";
import type { MeetingInput, RegularitySummary } from "./types";
import { isWardId } from "./wards";

export const MAX_ATTENDANCE = 2000;
export const MAX_BAPTISMS = 200;
export const MAX_NOTES = 280;

export type ValidationResult = { ok: true } | { ok: false; errors: string[] };

function result(errors: string[]): ValidationResult {
  return errors.length ? { ok: false, errors } : { ok: true };
}

export function validateMeeting(input: Partial<MeetingInput>, today: string): ValidationResult {
  const e: string[] = [];
  if (!isWardId(input.wardId)) e.push("Escolha uma ala válida.");
  if (!input.date || !isValidISODate(input.date)) e.push("Informe uma data válida.");
  else {
    if (!isSunday(input.date)) e.push("A data precisa ser um domingo.");
    if (input.date > today) e.push("Não é possível lançar um domingo que ainda não aconteceu.");
    if (input.date < retentionCutoff(today)) e.push("A data está fora do período de três anos guardado pelo sistema.");
  }
  if (!Number.isInteger(input.attendance) || (input.attendance as number) < 0 || (input.attendance as number) > MAX_ATTENDANCE)
    e.push(`O número de presentes deve ser um número inteiro entre 0 e ${MAX_ATTENDANCE}.`);
  if (!Number.isInteger(input.baptisms) || (input.baptisms as number) < 0 || (input.baptisms as number) > MAX_BAPTISMS)
    e.push(`O número de batismos deve ser um número inteiro entre 0 e ${MAX_BAPTISMS}.`);
  if ((input.notes ?? "").length > MAX_NOTES) e.push(`A observação pode ter no máximo ${MAX_NOTES} caracteres.`);
  return result(e);
}

export function validateRegularity(s: Partial<RegularitySummary>, today: string): ValidationResult {
  const e: string[] = [];
  if (!isWardId(s.wardId)) e.push("Escolha uma ala válida.");
  if (!s.month || !/^\d{4}-\d{2}$/.test(s.month)) {
    e.push("Informe um mês válido.");
    return result(e);
  }
  if (s.month > today.slice(0, 7)) e.push("Não é possível apurar um mês futuro.");
  const expectedSundays = sundaysInMonth(s.month).length;
  if (s.sundays !== expectedSundays) e.push(`Este mês tem ${expectedSundays} domingos.`);
  const dist = s.distribution ?? {};
  let sum = 0;
  for (const [k, v] of Object.entries(dist)) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 1 || n > expectedSundays) e.push(`Quantidade de domingos inválida: ${k}.`);
    if (!Number.isInteger(v) || v < 0 || v > MAX_ATTENDANCE * 5) e.push("As quantidades de pessoas devem ser números inteiros positivos.");
    sum += Number(v) || 0;
  }
  if (!Number.isInteger(s.distinctPeople) || (s.distinctPeople as number) < 0)
    e.push("Informe o número de pessoas diferentes.");
  else if (sum !== s.distinctPeople)
    e.push(`A soma das faixas (${sum}) precisa ser igual ao total de pessoas diferentes (${s.distinctPeople}).`);
  return result(e);
}
