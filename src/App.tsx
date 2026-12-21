import { BarChart3, Home, History, PlusCircle, Settings, WifiOff, CloudUpload, LogIn } from "lucide-react";
import { Toasts } from "./components/ui";
import { ChapelIcon } from "./components/Illustrations";
import { LOGIN_URL } from "./data/apiSource";
import { useApp } from "./data/store";
import { navigate, useLocation, type Route } from "./router";
import HomePage from "./pages/HomePage";
import HistoryPage from "./pages/HistoryPage";
import RegisterPage from "./pages/RegisterPage";
import ReportsPage from "./pages/ReportsPage";
import SettingsPage from "./pages/SettingsPage";
import ChamadaPage from "./pages/ChamadaPage";
import MembersPage from "./pages/MembersPage";

const NAV: { route: Route; label: string; icon: typeof Home }[] = [
  { route: "inicio", label: "Início", icon: Home },
  { route: "historico", label: "Histórico", icon: History },
  { route: "registrar", label: "Registrar", icon: PlusCircle },
  { route: "relatorios", label: "Relatórios", icon: BarChart3 },
  { route: "ajustes", label: "Ajustes", icon: Settings },
];

function BottomNav({ current }: { current: Route }) {
  const active = current === "chamada" || current === "membros" ? "registrar" : current;
  return (
    <nav className="no-print safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur" aria-label="Menu principal">
      <ul className="mx-auto grid max-w-3xl grid-cols-5">
        {NAV.map(({ route, label, icon: Icon }) => {
          const on = active === route;
          const center = route === "registrar";
          return (
            <li key={route}>
              <button
                onClick={() => navigate(route)}
                aria-current={on ? "page" : undefined}
                className={`flex w-full flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${on ? "text-petrol-700" : "text-slate-500"}`}
              >
                <span
                  className={
                    center
                      ? `-mt-6 flex h-14 w-14 items-center justify-center rounded-full shadow-lg ring-4 ring-white ${on ? "bg-petrol-700" : "bg-petrol-600"} text-white`
                      : `flex h-8 w-12 items-center justify-center rounded-full ${on ? "bg-petrol-100" : ""}`
                  }
                >
                  <Icon className={center ? "h-7 w-7" : "h-5 w-5"} />
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function StatusBar() {
  const { mode, online, pending, syncNow, loginExpired } = useApp();
  return (
    <div className="no-print">
      {mode === "demo" && (
        <div className="bg-amber-50 px-4 py-1 text-center text-[11px] font-medium text-amber-800">Demonstração · dados fictícios</div>
      )}
      {!online && (
        <div className="flex items-center justify-center gap-2 bg-slate-700 px-4 py-1.5 text-xs font-semibold text-white">
          <WifiOff className="h-4 w-4" /> Sem internet. Você pode continuar lançando; enviaremos depois.
        </div>
      )}
      {online && loginExpired && (
        <a href={LOGIN_URL} className="flex w-full items-center justify-center gap-2 bg-amber-400 px-4 py-3 text-base font-bold text-navy-900">
          <LogIn className="h-5 w-5" /> Entrar de novo
        </a>
      )}
      {online && !loginExpired && pending > 0 && (
        <button onClick={syncNow} className="flex w-full items-center justify-center gap-2 bg-petrol-700 px-4 py-1.5 text-xs font-semibold text-white">
          <CloudUpload className="h-4 w-4" /> {pending} lançamento(s) aguardando envio. Toque para sincronizar.
        </button>
      )}
    </div>
  );
}

export default function App() {
  const { ready, prodError, mode, loginExpired } = useApp();
  const { route, params } = useLocation();

  if (!ready) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-petrol-700">
        <ChapelIcon className="h-12 w-12 animate-pulse" />
        <p className="font-semibold">Carregando Frequência…</p>
      </div>
    );
  }

  if (mode === "prod" && prodError) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <ChapelIcon className="h-14 w-14 text-petrol-700" />
        <h1 className="text-2xl font-bold">Frequência</h1>
        {loginExpired ? (
          <a className="btn-primary" href={LOGIN_URL}><LogIn className="h-5 w-5" /> Entrar de novo</a>
        ) : (
          <>
            <p className="max-w-sm text-slate-600">{prodError}</p>
            <button className="btn-primary" onClick={() => window.location.reload()}>Tentar de novo</button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-full bg-white">
      <StatusBar />
      <Toasts />
      <main className="mx-auto max-w-3xl pb-28">
        {route === "inicio" && <HomePage />}
        {route === "historico" && <HistoryPage />}
        {route === "registrar" && <RegisterPage key={params.toString()} params={params} />}
        {route === "relatorios" && <ReportsPage />}
        {route === "ajustes" && <SettingsPage />}
        {route === "chamada" && <ChamadaPage key={params.toString()} params={params} />}
        {route === "membros" && <MembersPage key={params.toString()} params={params} />}
      </main>
      <BottomNav current={route} />
    </div>
  );
}
