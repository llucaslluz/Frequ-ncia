import { Download, RefreshCw, RotateCcw, Shield, Smartphone, Trash2, UserPlus, Users } from "lucide-react";
import { parseMeetingLines } from "../lib/importMeetings";
import { useEffect, useState } from "react";
import { formatDateBR } from "../../shared/dates";
import { canAddNames, canManageUsers, canSeeNames, ROLE_LABELS } from "../../shared/permissions";
import { BACKUP_RECOVERY_DAYS, RETENTION_YEARS, retentionCutoff } from "../../shared/retention";
import type { Role, User, WardId } from "../../shared/types";
import { WARDS, wardName } from "../../shared/wards";
import { Card, Details, InfoBox, Modal, PageHeader } from "../components/ui";
import { ApiSource } from "../data/apiSource";
import { DEMO_PROFILES } from "../data/demoSource";
import { useApp } from "../data/store";
import { navigate } from "../router";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

export default function SettingsPage() {
  const { user, mode, prodAvailable, prodError, setMode, setDemoProfile, resetDemo, pending, online, syncNow, today, source } = useApp();
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (!user) return null;

  return (
    <div>
      <PageHeader title="Ajustes" />
      <div className="space-y-5 px-5">
        <Card title="Meu perfil">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-slate-500">Nome</dt><dd className="font-semibold">{user.name}</dd>
            <dt className="text-slate-500">E-mail</dt><dd>{user.email}</dd>
            <dt className="text-slate-500">Perfil</dt><dd>{ROLE_LABELS[user.role]}</dd>
            <dt className="text-slate-500">Acesso</dt><dd>{user.wardId ? `Somente ala ${wardName(user.wardId)}` : "Todas as alas da estaca"}</dd>
          </dl>
        </Card>

        {(user.wardId ? canSeeNames(user, user.wardId) : WARDS.some((w) => canAddNames(user, w.id))) && (
          <button className="card flex w-full items-center gap-3 p-4 text-left" onClick={() => navigate("membros", user.wardId ? { ala: user.wardId, editar: "1" } : { importar: "1" })}>
            <Users className="h-6 w-6 text-petrol-600" />
            <span className="flex-1">
              <span className="block font-semibold text-navy-700">{user.wardId ? "Lista de membros" : "Listas de membros"}</span>
              <span className="block text-sm text-slate-500">{user.wardId ? "Incluir ou tirar nomes da ala" : "Enviar ou apagar a lista de cada ala"}</span>
            </span>
          </button>
        )}

        {mode === "demo" && <Card title="Ambiente">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
              <button className={`rounded-xl py-2.5 text-sm font-semibold ${mode === "demo" ? "bg-white text-amber-700 shadow" : "text-slate-600"}`} onClick={() => setMode("demo")}>
                Demonstração
              </button>
              <button
                className={`rounded-xl py-2.5 text-sm font-semibold ${(mode as string) === "prod" ? "bg-white text-petrol-700 shadow" : "text-slate-600"} disabled:opacity-40`}
                disabled={!prodAvailable || !!prodError}
                onClick={() => setMode("prod")}
              >
                Produção
              </button>
            </div>
            {!prodAvailable && <InfoBox>O servidor de produção não está disponível neste endereço. Você está usando a demonstração, com dados fictícios guardados só neste aparelho.</InfoBox>}
            {prodError && <InfoBox tone="warn">{prodError}</InfoBox>}
            {mode === "demo" && (
              <>
                <div>
                  <label className="label" htmlFor="demo-profile">Testar como</label>
                  <select id="demo-profile" className="input" value={user.id} onChange={(e) => setDemoProfile(e.target.value)}>
                    {DEMO_PROFILES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {ROLE_LABELS[p.role]}{p.wardId ? ` · ${wardName(p.wardId)}` : ""}
                      </option>
                    ))}
                  </select>

                </div>
                {!confirmReset ? (
                  <button className="btn-ghost w-full" onClick={() => setConfirmReset(true)}><RotateCcw className="h-5 w-5" /> Restaurar dados de demonstração</button>
                ) : (
                  <div className="flex gap-2">
                    <button className="btn-ghost flex-1" onClick={() => setConfirmReset(false)}>Cancelar</button>
                    <button className="btn-danger flex-1" onClick={() => { resetDemo(); setConfirmReset(false); }}>Restaurar</button>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>}

        {mode === "prod" && (
          <Card title="Sincronização">
            <p className="text-sm">{online ? "Conectado." : "Sem internet no momento."} {pending ? `${pending} alteração(ões) aguardando envio.` : "Tudo enviado."}</p>
            <button className="btn-secondary mt-3 w-full" disabled={!online} onClick={syncNow}><RefreshCw className="h-5 w-5" /> Sincronizar agora</button>
          </Card>
        )}

        {mode === "prod" && canManageUsers(user) && source instanceof ApiSource && <UsersCard api={source} />}
        {mode === "prod" && canManageUsers(user) && source instanceof ApiSource && <ImportMeetingsCard api={source} />}
        {mode === "prod" && canManageUsers(user) && source instanceof ApiSource && <ResetCard api={source} />}

        <section className="card px-5">
        <Details title="Instalar no celular">
          {installEvt ? (
            <button className="btn-primary w-full" onClick={() => installEvt.prompt()}><Download className="h-5 w-5" /> Instalar aplicativo</button>
          ) : (
            <div className="space-y-2 text-sm">
              <p className="flex gap-2"><Smartphone className="h-5 w-5 shrink-0 text-petrol-600" /><span><b>Android (Chrome):</b> toque nos três pontinhos ⋮ e depois em “Instalar aplicativo” ou “Adicionar à tela inicial”.</span></p>
              <p className="flex gap-2"><Smartphone className="h-5 w-5 shrink-0 text-petrol-600" /><span><b>iPhone (Safari):</b> toque em Compartilhar (quadrado com seta) e depois em “Adicionar à Tela de Início”.</span></p>
              <p className="flex gap-2"><Smartphone className="h-5 w-5 shrink-0 text-petrol-600" /><span><b>Computador:</b> no Chrome ou Edge, clique no ícone de instalar na barra de endereço.</span></p>
            </div>
          )}
        </Details>

        <Details title="Dados e privacidade">
          <ul className="space-y-2 text-sm">
            <li className="flex gap-2"><Shield className="h-5 w-5 shrink-0 text-petrol-600" />Nomes de membros e a chamada por nome ficam visíveis só para o bispado e a secretaria da própria ala e para o administrador. A presidência da estaca vê apenas números.</li>
            <li className="flex gap-2"><Shield className="h-5 w-5 shrink-0 text-petrol-600" />Histórico máximo de {RETENTION_YEARS} anos. Registros anteriores a {formatDateBR(retentionCutoff(today))} são excluídos automaticamente, {BACKUP_RECOVERY_DAYS} dias antes de completar {RETENTION_YEARS} anos, para que nem os backups (que guardam {BACKUP_RECOVERY_DAYS} dias) passem do prazo.</li>
            <li className="flex gap-2"><Shield className="h-5 w-5 shrink-0 text-petrol-600" />Cada ala vê apenas os próprios registros; a estaca vê todas. As permissões são conferidas no servidor.</li>
          </ul>
        </Details>
        </section>

        <p className="pb-4 text-center text-xs text-slate-400">Frequência v0.1 · Estaca Pirituba</p>
      </div>
    </div>
  );
}

function ImportMeetingsCard({ api }: { api: ApiSource }) {
  const { toast, refresh } = useApp();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = parseMeetingLines(text);
  const run = async () => {
    if (parsed.errors.length) return toast(parsed.errors[0], "erro");
    setBusy(true);
    try {
      const r = await api.importMeetings(parsed.rows);
      await refresh();
      setText("");
      toast(`${r.created} lançamentos incluídos${r.skipped ? `, ${r.skipped} já existiam` : ""}.`);
    } catch (e) {
      toast((e as Error).message, "erro");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Importar lançamentos">
      <textarea
        className="input h-32 font-mono text-xs"
        placeholder={"Jaraguá;06/12/2026;101"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn-primary mt-3 w-full" disabled={busy || !parsed.rows.length} onClick={run}>
        Importar {parsed.rows.length || ""} {parsed.rows.length === 1 ? "lançamento" : "lançamentos"}
      </button>
    </Card>
  );
}

function ResetCard({ api }: { api: ApiSource }) {
  const { toast, refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!confirm("Apagar TODOS os lançamentos, chamadas por nome e visitantes de todas as alas?\n\nAs listas de membros e os usuários continuam.\n\nNão dá para desfazer.")) return;
    setBusy(true);
    try {
      await api.resetData();
      await refresh();
      toast("Dados apagados. Pode começar de novo.");
    } catch (e) {
      toast((e as Error).message, "erro");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Recomeçar os testes">
      <p className="text-sm text-slate-600">Apaga lançamentos, chamadas e visitantes de todas as alas. Mantém as listas de membros e os usuários.</p>
      <button className="btn-danger mt-3 w-full" disabled={busy} onClick={run}><Trash2 className="h-5 w-5" /> Apagar lançamentos e chamadas</button>
    </Card>
  );
}

function UsersCard({ api }: { api: ApiSource }) {
  const { toast } = useApp();
  const [users, setUsers] = useState<User[]>([]);
  const [editing, setEditing] = useState<Partial<User> | null>(null);
  const load = () => api.users().then(setUsers).catch((e) => toast(e.message, "erro"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = async () => {
    if (!editing) return;
    try {
      await api.saveUser(editing as User);
      setEditing(null);
      load();
      toast("Usuário salvo.");
    } catch (e) {
      toast((e as Error).message, "erro");
    }
  };
  const needsWard = editing?.role === "bishopric" || editing?.role === "clerk";
  return (
    <Card title="Usuários" action={<button className="btn-secondary px-3 py-2 text-sm" onClick={() => setEditing({ role: "clerk", wardId: "jaragua", name: "", email: "" })}><UserPlus className="h-4 w-4" /> Novo</button>}>
      <ul className="divide-y divide-slate-100 text-sm">
        {users.map((u) => (
          <li key={u.id} className="flex items-center gap-2 py-2">
            <Users className="h-4 w-4 text-slate-400" />
            <button className="flex-1 text-left" onClick={() => setEditing(u)}>
              <b>{u.name || u.email}</b>
              <span className="block text-xs text-slate-500">{u.email} · {ROLE_LABELS[u.role]}{u.wardId ? ` · ${wardName(u.wardId)}` : ""}</span>
            </button>
            <button aria-label="Remover usuário" className="rounded-full p-2 text-red-500 hover:bg-red-50" onClick={async () => { if (confirm(`Remover ${u.email}?`)) { await api.deleteUser(u.id).catch((e) => toast(e.message, "erro")); load(); } }}>
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-500">O e-mail também precisa estar autorizado na política do Cloudflare Access.</p>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Editar usuário" : "Novo usuário"}>
        {editing && (
          <div className="space-y-3">
            <label className="block"><span className="label">Nome</span><input className="input" value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label className="block"><span className="label">E-mail</span><input className="input" type="email" value={editing.email ?? ""} onChange={(e) => setEditing({ ...editing, email: e.target.value })} /></label>
            <label className="block"><span className="label">Perfil</span>
              <select className="input" value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value as Role, wardId: e.target.value === "admin" || e.target.value === "stake" ? null : editing.wardId ?? "jaragua" })}>
                {(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </label>
            {needsWard && (
              <label className="block"><span className="label">Ala</span>
                <select className="input" value={editing.wardId ?? ""} onChange={(e) => setEditing({ ...editing, wardId: e.target.value as WardId })}>
                  {WARDS.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
            )}
            <button className="btn-primary w-full" onClick={save}>Salvar</button>
          </div>
        )}
      </Modal>
    </Card>
  );
}
