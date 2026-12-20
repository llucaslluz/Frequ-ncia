import { useEffect, useState } from "react";

export type Route = "inicio" | "historico" | "registrar" | "relatorios" | "ajustes" | "chamada" | "membros";
const ROUTES: Route[] = ["inicio", "historico", "registrar", "relatorios", "ajustes", "chamada", "membros"];

export interface Location {
  route: Route;
  params: URLSearchParams;
}

export function parseHash(hash: string): Location {
  const clean = hash.replace(/^#\/?/, "");
  const [path, query = ""] = clean.split("?");
  const route = (ROUTES as string[]).includes(path) ? (path as Route) : "inicio";
  return { route, params: new URLSearchParams(query) };
}

export function navigate(route: Route, params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  window.location.hash = `#/${route}${q}`;
  window.scrollTo({ top: 0 });
}

export function useLocation(): Location {
  const [loc, setLoc] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const h = () => setLoc(parseHash(window.location.hash));
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return loc;
}
