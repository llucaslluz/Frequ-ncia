import { X, Minus, Plus, Info, ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { WARDS } from "../../shared/wards";
import { useApp, type Scope } from "../data/store";

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pt-6 pb-3">
      <div>
        <h1 className="text-2xl font-bold leading-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

export function Card({ children, className = "", title, action }: { children: ReactNode; className?: string; title?: string; action?: ReactNode }) {
  return (
    <section className={`card p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "up" | "down" }) {
  const toneCls = tone === "up" ? "text-emerald-600" : tone === "down" ? "text-red-600" : "text-navy-700";
  return (
    <div>
      <div className={`text-2xl font-bold leading-tight ${toneCls}`}>{value}</div>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      {hint && <div className="text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

/** Seção recolhível: mostra o essencial e guarda os detalhes em "ver mais". */
export function Details({ title, summary, children, defaultOpen = false }: { title: string; summary?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button className="flex w-full items-center gap-3 py-4 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="flex-1">
          <span className="block font-semibold text-navy-700">{title}</span>
          {summary && !open && <span className="block text-sm text-slate-500">{summary}</span>}
        </span>
        <ChevronDown className={`h-5 w-5 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="pb-4">{children}</div>}
    </div>
  );
}

/** Indicador sem dados suficientes: nunca inventamos resultados. */
export function NaoApurado({ reason }: { reason?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-500" title={reason}>
      Não apurado
    </span>
  );
}

export function ScopeSelect({ allowStake = true }: { allowStake?: boolean }) {
  const { scope, setScope, wards } = useApp();
  if (wards.length <= 1) return null;
  const options: { id: Scope; name: string }[] = [
    ...(allowStake ? [{ id: "estaca" as Scope, name: "Estaca (todas)" }] : []),
    ...WARDS.filter((w) => wards.includes(w.id)).map((w) => ({ id: w.id as Scope, name: w.name })),
  ];
  return (
    <div className="no-print -mx-4 overflow-x-auto px-4 pb-1">
      <div className="flex gap-2" role="tablist" aria-label="Escolher ala">
        {options.map((o) => (
          <button key={o.id} role="tab" aria-selected={scope === o.id} className={scope === o.id ? "chip-on" : "chip-off"} onClick={() => setScope(o.id)}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose(): void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">{title}</h2>
          <button className="rounded-full p-2 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function NumberStepper({ value, onChange, label, max = 2000, big = false }: { value: number; onChange(v: number): void; label: string; max?: number; big?: boolean }) {
  const set = (v: number) => onChange(Math.max(0, Math.min(max, Math.round(v))));
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-secondary h-14 w-14 shrink-0 px-0" onClick={() => set(value - 1)} aria-label={`${label}: diminuir 1`}>
          <Minus className="h-6 w-6" />
        </button>
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={label}
          className={`input text-center font-bold text-navy-700 ${big ? "h-16 text-4xl" : "h-14 text-2xl"}`}
          value={String(value)}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, "") || 0))}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="btn-secondary h-14 w-14 shrink-0 px-0" onClick={() => set(value + 1)} aria-label={`${label}: aumentar 1`}>
          <Plus className="h-6 w-6" />
        </button>
      </div>
      {big && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary py-2" onClick={() => set(value - 10)} aria-label={`${label}: diminuir 10`}>
            −10
          </button>
          <button type="button" className="btn-secondary py-2" onClick={() => set(value + 10)} aria-label={`${label}: aumentar 10`}>
            +10
          </button>
        </div>
      )}
    </div>
  );
}

export function InfoBox({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "error" | "ok" }) {
  const cls = {
    info: "bg-petrol-50 border-petrol-100 text-petrol-800",
    warn: "bg-amber-50 border-amber-200 text-amber-900",
    error: "bg-red-50 border-red-200 text-red-800",
    ok: "bg-emerald-50 border-emerald-200 text-emerald-800",
  }[tone];
  return (
    <div className={`flex gap-2 rounded-2xl border p-3 text-sm ${cls}`}>
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm font-semibold shadow-lg ${
            t.kind === "erro" ? "bg-red-600 text-white" : t.kind === "info" ? "bg-navy-700 text-white" : "bg-petrol-600 text-white"
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export const fmt = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export const fmtPct = (n: number | null | undefined, signed = false) =>
  n === null || n === undefined ? "—" : `${signed && n > 0 ? "+" : ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/**
 * Os dois totais de um domingo: a contagem (número principal) e o total da chamada por nome.
 * Sem contagem, o número é o da chamada e leva a etiqueta "por nome".
 */
export function Totals({ r, big = false }: { r: { attendance: number; nameCount?: number | null; counted?: boolean }; big?: boolean }) {
  const hasNames = r.nameCount != null;
  const onlyNames = r.counted === false;
  return (
    <span className="text-right leading-tight">
      <span className={`block font-bold text-navy-700 ${big ? "text-5xl" : "text-xl"}`}>{fmt(r.attendance)}</span>
      {hasNames && (
        <span className={`block font-medium ${big ? "mt-1 text-sm" : "text-[11px]"} ${onlyNames ? "text-sky-700" : "text-slate-500"}`}>
          {onlyNames ? "por nome" : <>contagem · <span className="text-sky-700">{fmt(r.nameCount)} por nome</span></>}
        </span>
      )}
    </span>
  );
}
