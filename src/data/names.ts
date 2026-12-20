// Nomes FICTÍCIOS, usados apenas no ambiente de demonstração.
export const FIRST_NAMES = [
  "Ana", "Bruno", "Carla", "Daniel", "Eduarda", "Felipe", "Gabriela", "Heitor", "Isabela", "João",
  "Karina", "Lucas", "Mariana", "Nicolas", "Olívia", "Pedro", "Rafaela", "Samuel", "Tatiane", "Vinícius",
  "Alice", "Bernardo", "Cecília", "Davi", "Elisa", "Fernando", "Giovana", "Henrique", "Ingrid", "Júlia",
  "Leonardo", "Larissa", "Mateus", "Natália", "Otávio", "Paula", "Renato", "Sofia", "Thiago", "Valentina",
  "Arthur", "Beatriz", "Caio", "Débora", "Enzo", "Fabiana", "Gustavo", "Helena", "Igor", "Joana",
  "Laura", "Miguel", "Nathan", "Patrícia", "Raquel", "Sérgio", "Teresa", "Ulisses", "Vitória", "Yasmin",
];
export const LAST_NAMES = [
  "Almeida", "Barbosa", "Cardoso", "Duarte", "Esteves", "Ferreira", "Gomes", "Honorato", "Ibrahim", "Jardim",
  "Lacerda", "Moreira", "Nogueira", "Oliveira", "Pacheco", "Queiroz", "Ribeiro", "Santana", "Teixeira", "Uchoa",
  "Vasconcelos", "Xavier", "Zanetti", "Andrade", "Brandão", "Campos", "Dias", "Freitas", "Guimarães", "Lima",
  "Macedo", "Neves", "Pires", "Rocha", "Siqueira", "Tavares", "Vieira", "Azevedo", "Bezerra", "Coelho",
];

/** Gera `n` nomes fictícios únicos, de forma determinística a partir de `seed`. */
export function fictitiousNames(n: number, seed: number): string[] {
  const out = new Set<string>();
  let i = 0;
  while (out.size < n) {
    const f = FIRST_NAMES[(seed * 7 + i * 13) % FIRST_NAMES.length];
    const l1 = LAST_NAMES[(seed * 3 + i * 7 + Math.floor(i / FIRST_NAMES.length)) % LAST_NAMES.length];
    const l2 = LAST_NAMES[(seed + i * 11 + 5) % LAST_NAMES.length];
    const name = l1 === l2 ? `${f} ${l1}` : `${f} ${l1} ${l2}`;
    out.add(name);
    i++;
  }
  return [...out].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
