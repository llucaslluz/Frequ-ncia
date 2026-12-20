import { describe, expect, it } from "vitest";
import { parseNames } from "../src/lib/names";

describe("parseNames", () => {
  it("lê um nome por linha, ignora vazios, numeração e repetidos (sem acento/maiúscula)", () => {
    const r = parseNames("1. Ana Souza\n\n2) Bruno  Lima\nana souza\nJoão;Maria Clara\n x ", ["JOAO"]);
    expect(r.names).toEqual(["Ana Souza", "Bruno Lima", "Maria Clara"]);
    expect(r.duplicates).toBe(2);
  });
});
