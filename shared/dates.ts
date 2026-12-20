// Utilitários de datas. Todas as datas são tratadas como texto AAAA-MM-DD
// (sem fuso horário), evitando erros de "um dia a menos".

const MS_DAY = 86_400_000;

export function parseISO(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISO(parseISO(s)) === s;
}

export function addDays(d: string, n: number): string {
  return toISO(new Date(parseISO(d).getTime() + n * MS_DAY));
}

export function isSunday(d: string): boolean {
  return parseISO(d).getUTCDay() === 0;
}

/** Hoje no fuso de São Paulo, no formato AAAA-MM-DD. */
export function todaySP(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts; // en-CA => AAAA-MM-DD
}

/** Último domingo até a data informada (inclusive). */
export function lastSunday(today: string): string {
  const dow = parseISO(today).getUTCDay();
  return addDays(today, -dow);
}

/** Lista de domingos entre duas datas (inclusive). */
export function sundaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const startDow = parseISO(from).getUTCDay();
  let cur = addDays(from, (7 - startDow) % 7);
  while (cur <= to) {
    out.push(cur);
    cur = addDays(cur, 7);
  }
  return out;
}

export function monthOf(d: string): string {
  return d.slice(0, 7);
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return toISO(new Date(Date.UTC(y, m, 0)));
}

export function sundaysInMonth(month: string): string[] {
  return sundaysBetween(monthStart(month), monthEnd(month));
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function monthsBetween(fromMonth: string, toMonth: string): string[] {
  const out: string[] = [];
  let cur = fromMonth;
  while (cur <= toMonth) {
    out.push(cur);
    cur = addMonths(cur, 1);
  }
  return out;
}

export function addYears(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y + n, m - 1, day));
  // 29/02 em ano não bissexto vira 01/03; ajusta para 28/02.
  if (dt.getUTCMonth() !== m - 1) return toISO(new Date(Date.UTC(y + n, m, 0)));
  return toISO(dt);
}

const MONTHS_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function formatDateBR(d: string): string {
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

export function formatDateLong(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return `${day} de ${MONTHS_PT[m - 1]} de ${y}`;
}

export function formatDayMonth(d: string): string {
  const [, m, day] = d.split("-").map(Number);
  return `${String(day).padStart(2, "0")}/${MONTHS_SHORT[m - 1]}`;
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS_PT[m - 1]} de ${y}`;
}

export function formatMonthShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS_SHORT[m - 1]}/${String(y).slice(2)}`;
}

/** Posição do domingo no mês (1º, 2º...). */
export function sundayOrdinal(d: string): number {
  return Math.floor((parseISO(d).getUTCDate() - 1) / 7) + 1;
}
