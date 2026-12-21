import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiSource, SessionExpiredError } from "../src/data/apiSource";
import worker from "../worker/src/index";

afterEach(() => vi.unstubAllGlobals());

describe("login vencido", () => {
  it("o desvio do Access vira pedido de login, não falta de conexão", async () => {
    const f = vi.fn(async () => ({ type: "opaqueredirect", status: 0, ok: false, headers: new Headers() }) as unknown as Response);
    vi.stubGlobal("fetch", f);
    const api = new ApiSource("/api", localStorage);
    const seen: boolean[] = [];
    api.onSession = (e) => seen.push(e);
    await expect(api.resetData()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(seen).toEqual([true]);
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe("manual");
  });

  it("sem rede continua sendo falta de conexão", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(new ApiSource("/api", localStorage).resetData()).rejects.toThrow("Sem conexão com o servidor.");
  });

  it("depois do login, /api/entrar volta para o início do app", async () => {
    const r = await worker.fetch(new Request("https://freq.example/api/entrar"), {} as never);
    expect([r.status, r.headers.get("Location")]).toEqual([302, "/"]);
  });
});
