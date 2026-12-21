import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { todaySP } from "../../shared/dates";
import { visibleWards } from "../../shared/permissions";
import type { MeetingInput, MeetingRecord, RegularitySummary, User, WardId } from "../../shared/types";
import { ApiSource } from "./apiSource";
import { DEMO_PROFILE_KEY, DEMO_PROFILES, DemoSource, DemoStore } from "./demoSource";
import type { DataSource, Mode, Snapshot } from "./source";

export type Scope = "estaca" | WardId;

interface Toast {
  id: number;
  text: string;
  kind: "ok" | "erro" | "info";
}

interface AppState {
  ready: boolean;
  mode: Mode;
  prodAvailable: boolean;
  prodError: string | null;
  /** O login venceu e é preciso entrar de novo. */
  loginExpired: boolean;
  user: User | null;
  source: DataSource | null;
  snapshot: Snapshot;
  today: string;
  online: boolean;
  pending: number;
  scope: Scope;
  setScope(s: Scope): void;
  wards: WardId[];
  refresh(): Promise<void>;
  setMode(m: Mode): void;
  setDemoProfile(id: string): void;
  resetDemo(): void;
  saveMeeting(input: MeetingInput, opts?: { expectedVersion?: number; reason?: string }): Promise<MeetingRecord>;
  deleteMeeting(id: string, reason: string): Promise<void>;
  saveRegularity(s: Omit<RegularitySummary, "updatedAt" | "updatedBy">): Promise<RegularitySummary>;
  syncNow(): Promise<void>;
  toast(text: string, kind?: Toast["kind"]): void;
  toasts: Toast[];
  demoStore: DemoStore | null;
}

const Ctx = createContext<AppState | null>(null);

const MODE_KEY = "freq:mode";
const SCOPE_KEY = "freq:scope";

function getDemoProfile(): User {
  const id = localStorage.getItem(DEMO_PROFILE_KEY);
  return DEMO_PROFILES.find((p) => p.id === id) ?? DEMO_PROFILES[0];
}

export function AppProvider({ children, initialMode }: { children: ReactNode; initialMode?: Mode }) {
  const today = useMemo(() => todaySP(), []);
  const [ready, setReady] = useState(false);
  const [mode, setModeState] = useState<Mode>(initialMode ?? "demo");
  const [prodAvailable, setProdAvailable] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);
  const [loginExpired, setLoginExpired] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>({ meetings: [], regularity: [] });
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [pending, setPending] = useState(0);
  const [scope, setScopeState] = useState<Scope>("estaca");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [demoProfileId, setDemoProfileId] = useState(() => getDemoProfile().id);
  const demoStoreRef = useRef<DemoStore | null>(null);
  const apiRef = useRef<ApiSource | null>(null);

  const toast = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  // Descobre se há servidor de produção disponível.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (__SINGLE_FILE__ || initialMode === "demo") {
        setReady(true);
        return;
      }
      const api = new ApiSource();
      api.onSession = setLoginExpired;
      try {
        await api.me();
        if (cancelled) return;
        apiRef.current = api;
        setProdAvailable(true);
        // No app publicado, só o ambiente real: os dados fictícios ficam apenas no arquivo de demonstração.
        const saved = localStorage.getItem(MODE_KEY) as Mode | null;
        setModeState(import.meta.env.DEV && saved === "demo" ? "demo" : "prod");
      } catch (e) {
        if (cancelled) return;
        const msg = (e as Error).message;
        if (/permiss|cadastr|autoriz/i.test(msg)) {
          apiRef.current = api;
          setProdAvailable(true);
          setProdError(msg);
          setModeState("prod");
        } else if (import.meta.env.DEV) {
          setModeState("demo");
        } else {
          setProdError("Não foi possível conectar ao servidor. Verifique a internet e tente de novo.");
          setModeState("prod");
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialMode]);

  const source: DataSource | null = useMemo(() => {
    if (!ready) return null;
    if (mode === "prod" && apiRef.current && !prodError) return apiRef.current;
    if (!demoStoreRef.current) demoStoreRef.current = new DemoStore(localStorage, today);
    return new DemoSource(demoStoreRef.current, DEMO_PROFILES.find((p) => p.id === demoProfileId) ?? DEMO_PROFILES[0], today);
  }, [ready, mode, demoProfileId, today, prodError]);

  const refresh = useCallback(async () => {
    if (!source) return;
    try {
      const [u, snap] = await Promise.all([source.me(), source.load()]);
      setUser(u);
      setSnapshot(snap);
      setPending(source.pendingCount());
    } catch (e) {
      toast((e as Error).message, "erro");
    }
  }, [source, toast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Escopo inicial conforme o perfil.
  useEffect(() => {
    if (!user) return;
    const allowed = visibleWards(user);
    const saved = localStorage.getItem(SCOPE_KEY) as Scope | null;
    if (user.role === "admin" || user.role === "stake") {
      setScopeState(saved && (saved === "estaca" || allowed.includes(saved as WardId)) ? saved : "estaca");
    } else {
      setScopeState(allowed[0] ?? "estaca");
    }
  }, [user]);

  const setScope = useCallback((s: Scope) => {
    setScopeState(s);
    localStorage.setItem(SCOPE_KEY, s);
  }, []);

  const syncNow = useCallback(async () => {
    if (!source) return;
    const r = await source.sync();
    if (r.sent) toast(`${r.sent} lançamento(s) sincronizado(s).`);
    if (r.failed) toast(`${r.failed} lançamento(s) recusado(s) pelo servidor. Confira o histórico.`, "erro");
    await refresh();
  }, [source, refresh, toast]);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      syncNow();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [syncNow]);

  const value: AppState = {
    ready: ready && !!user,
    mode: source?.mode ?? mode,
    prodAvailable,
    prodError,
    loginExpired,
    user,
    source,
    snapshot,
    today,
    online,
    pending,
    scope,
    setScope,
    wards: user ? visibleWards(user) : [],
    refresh,
    setMode: (m) => {
      localStorage.setItem(MODE_KEY, m);
      setModeState(m);
    },
    setDemoProfile: (id) => {
      localStorage.setItem(DEMO_PROFILE_KEY, id);
      setDemoProfileId(id);
    },
    resetDemo: () => {
      demoStoreRef.current?.reset();
      refresh();
      toast("Dados de demonstração restaurados.");
    },
    saveMeeting: async (input, opts) => {
      const r = await source!.saveMeeting(input, opts);
      await refresh();
      return r;
    },
    deleteMeeting: async (id, reason) => {
      await source!.deleteMeeting(id, reason);
      await refresh();
    },
    saveRegularity: async (s) => {
      const r = await source!.saveRegularity(s);
      await refresh();
      return r;
    },
    syncNow,
    toast,
    toasts,
    demoStore: demoStoreRef.current,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp fora do AppProvider");
  return v;
}

/** Alas consideradas no escopo atual. */
export function useScopeWards(): WardId[] {
  const { scope, wards } = useApp();
  return scope === "estaca" ? wards : wards.includes(scope) ? [scope] : [];
}
