import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import { AppProvider } from "../src/data/store";
import { DEMO_PROFILE_KEY } from "../src/data/demoSource";

vi.mock("recharts", async (orig) => {
  const mod = await orig<typeof import("recharts")>();
  return { ...mod, ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div style={{ width: 400, height: 200 }}>{children}</div> };
});

(globalThis as Record<string, unknown>).__SINGLE_FILE__ = true;

function renderAt(hash: string) {
  window.location.hash = hash;
  return render(
    <AppProvider initialMode="demo">
      <App />
    </AppProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(DEMO_PROFILE_KEY, "demo-clerk-jaragua");
  class RO { observe() {} unobserve() {} disconnect() {} }
  (globalThis as Record<string, unknown>).ResizeObserver = RO;
});

describe("telas", () => {
  it("início mostra a ala do perfil e o menu inferior", async () => {
    renderAt("#/inicio");
    expect(await screen.findByRole("heading", { name: "Ala Jaraguá" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Menu principal" });
    for (const label of ["Início", "Histórico", "Registrar", "Relatórios", "Ajustes"]) expect(within(nav).getByText(label)).toBeInTheDocument();
  });

  it("chamada interativa: tocar no nome alterna os estados e atualiza contadores; pesquisa e filtros funcionam", async () => {
    const user = userEvent.setup();
    renderAt("#/chamada?ala=jaragua&data=2026-10-04");
    await screen.findByRole("heading", { name: "Chamada por nome" });
    const counter = (label: string) => Number(screen.getByText(label, { selector: "div" }).previousSibling!.textContent);
    const total = counter("Total");
    expect(counter("Pendentes")).toBe(total);

    const first = screen.getAllByRole("button", { name: /: pendente$/ })[0];
    const name = first.getAttribute("aria-label")!.split(":")[0];
    await user.click(first);
    expect(counter("Presentes")).toBe(1);
    await user.click(screen.getByRole("button", { name: `${name}: presente` }));
    expect(counter("Ausentes")).toBe(1);
    await user.click(screen.getByRole("button", { name: `${name}: ausente` }));
    expect(counter("Pendentes")).toBe(total);

    await user.type(screen.getByLabelText("Pesquisar nome"), name.split(" ")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
    const shown = screen.getAllByRole("button", { name: /: pendente$/ });
    expect(shown.length).toBeLessThan(total);
    expect(shown.every((b) => b.getAttribute("aria-label")!.startsWith(name.split(" ")[0]))).toBe(true);

    await user.clear(screen.getByLabelText("Pesquisar nome"));
    await user.click(screen.getAllByRole("button", { name: /: pendente$/ })[0]);
    await user.click(screen.getByText("Presentes", { selector: "div" }).parentElement!);
    expect(screen.getAllByRole("button", { name: /: (presente|ausente|pendente)$/ })).toHaveLength(1);
  });

  it("registrar: impede lançar duas vezes o mesmo domingo", async () => {
    renderAt("#/registrar?ala=jaragua&data=2026-12-13&modo=total");
    expect(await screen.findByText("Já lançado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Corrigir" })).toBeInTheDocument();
  });

  it("relatórios mostram 'Não apurado' quando faltam dados", async () => {
    renderAt("#/relatorios");
    await screen.findByRole("heading", { name: "Relatórios" });
    const user = userEvent.setup();
    // Quem vê nomes abre na aba Pessoas, com os três grupos.
    expect(await screen.findByRole("button", { name: /Rodízio/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Números" }));
    await user.click(screen.getByRole("button", { name: "Este mês" }));
    await waitFor(() => expect(screen.getAllByText("Não apurado").length).toBeGreaterThan(0));
  });
});

describe("lista de membros", () => {
  it("secretaria inclui nomes colando uma lista e eles aparecem na chamada", async () => {
    const user = userEvent.setup();
    renderAt("#/membros?ala=jaragua&editar=1");
    const box = await screen.findByLabelText("Incluir nomes (um por linha)");
    await user.type(box, "Zuleica Teste{enter}Zacarias Teste");
    await user.click(screen.getByRole("button", { name: /Incluir 2 nomes/ }));
    expect(await screen.findByText("2 nomes incluídos.")).toBeInTheDocument();
    cleanup();
    renderAt("#/chamada?ala=jaragua&data=2026-10-04");
    expect(await screen.findByRole("button", { name: "Zuleica Teste: pendente" })).toBeInTheDocument();
  });

  it("presidência da estaca não vê nomes", async () => {
    localStorage.setItem(DEMO_PROFILE_KEY, "demo-stake");
    renderAt("#/membros?ala=jaragua");
    expect(await screen.findByText(/vê apenas os números/)).toBeInTheDocument();
  });
});
