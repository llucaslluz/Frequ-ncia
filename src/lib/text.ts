/** Minúsculas, sem acentos e sem espaços extras — para pesquisar e comparar nomes. */
export function normalizeName(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
