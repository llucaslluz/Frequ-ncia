import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./env";

// Cache das chaves públicas do Cloudflare Access por instância do Worker.
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) {
    super(message);
  }
}

/**
 * Retorna o e-mail autenticado pelo Cloudflare Access, validando o JWT enviado
 * no cabeçalho Cf-Access-Jwt-Assertion (assinatura, AUD, emissor e validade).
 * Em desenvolvimento local (ENVIRONMENT=development), aceita DEV_USER_EMAIL.
 */
export async function authenticatedEmail(request: Request, env: Env): Promise<string> {
  if (env.ENVIRONMENT === "development" && env.DEV_USER_EMAIL) return env.DEV_USER_EMAIL.toLowerCase();
  if (!env.ACCESS_TEAM_DOMAIN) throw new AuthError(403, "Servidor sem configuração do Cloudflare Access.");
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new AuthError(401, "Acesso não autenticado.");
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "")}`;
  let jwks = jwksCache.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksCache.set(issuer, jwks);
  }
  try {
    // O AUD é opcional: sem ele, aceita qualquer aplicativo da MESMA equipe do Access (o emissor continua conferido).
    const { payload } = await jwtVerify(token, jwks, env.ACCESS_AUD ? { issuer, audience: env.ACCESS_AUD } : { issuer });
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (!email) throw new Error("sem e-mail");
    return email;
  } catch {
    throw new AuthError(401, "Sessão inválida ou expirada. Entre novamente.");
  }
}
