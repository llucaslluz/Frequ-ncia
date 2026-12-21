import { handleApi, json, runRetention } from "./api";
import type { Env } from "./env";
import { ensureSchema } from "./schema";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      // Só é alcançada com login válido (o Access fica na frente): volta para o aplicativo.
      if (url.pathname === "/api/entrar") return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
      try {
        await ensureSchema(env.DB);
        return await handleApi(request, env);
      } catch (e) {
        console.error("Erro na API", e);
        return json({ error: "Erro interno. Tente novamente em instantes." }, 500);
      }
    }
    // Demais caminhos: arquivos estáticos do aplicativo (PWA).
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Não encontrado", { status: 404 });
  },

  // Executado diariamente (ver "triggers" no wrangler.jsonc): exclui dados com mais de 3 anos.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(ensureSchema(env.DB).then(() => runRetention(env)).then((r) => console.log("Limpeza de retenção", r)));
  },
} satisfies ExportedHandler<Env>;
