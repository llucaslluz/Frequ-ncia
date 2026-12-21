import { Search, UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { VISITOR_KINDS, visitorKindLabel, type Visitor, type VisitorKind, type WardId } from "../../shared/types";
import { wardName } from "../../shared/wards";
import { useApp } from "../data/store";
import { Modal } from "./ui";

/** Texto curto de quem é o visitante: o tipo, ou a ala de origem. */
export function visitorTag(v: Visitor): string {
  return v.kind === "outra_ala" && v.homeWardId ? `Ala ${wardName(v.homeWardId)}` : visitorKindLabel(v.kind);
}

/** Visitantes do domingo: quem estava presente e não está na lista da ala. */
export default function Visitors({ wardId, list, onChange, compact = false }: { wardId: WardId; list: Visitor[]; onChange(next: Visitor[]): void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 rounded-2xl border border-sky-100 bg-sky-50/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-navy-700">Visitantes{list.length > 0 ? ` · ${list.length}` : ""}</span>
        <button className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-sky-700 shadow-sm" onClick={() => setOpen(true)}>
          <UserPlus className="h-4 w-4" /> Adicionar
        </button>
      </div>
      {!compact && list.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {list.map((v, i) => (
            <li key={`${v.memberId ?? v.name}-${i}`} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-800">{v.name}</span>
                <span className="block text-xs font-semibold text-sky-700">{visitorTag(v)}</span>
              </span>
              <button className="rounded-full p-1.5 text-slate-400" aria-label={`Tirar ${v.name}`} onClick={() => onChange(list.filter((_, j) => j !== i))}>
                <X className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <AddVisitor open={open} onClose={() => setOpen(false)} wardId={wardId} list={list} onAdd={(v) => onChange([...list, v])} />
    </div>
  );
}

function AddVisitor({ open, onClose, wardId, list, onAdd }: { open: boolean; onClose(): void; wardId: WardId; list: Visitor[]; onAdd(v: Visitor): void }) {
  const { source, toast } = useApp();
  const [kind, setKind] = useState<VisitorKind>("conhecendo");
  const [name, setName] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; wardId: WardId }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = name.replace(/\s+/g, " ").trim();

  useEffect(() => {
    if (open) {
      setName("");
      setFound(null);
      setError(null);
    }
  }, [open, kind]);

  // Membro de outra ala: procura pelo nome (a partir de 3 letras), sem mostrar a lista inteira.
  useEffect(() => {
    if (!open || kind !== "outra_ala" || !source) return;
    if (text.length < 3) {
      setFound(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      source
        .searchMembers(wardId, text)
        .then((r) => live && (setFound(r), setError(null)))
        .catch(() => live && setError("Sem conexão: não foi possível procurar agora."));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, kind, text, source, wardId]);

  const add = (v: Visitor) => {
    onAdd(v);
    toast(`${v.name} adicionado.`);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Adicionar visitante">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {VISITOR_KINDS.map((k) => (
            <button key={k.id} aria-pressed={kind === k.id} className={kind === k.id ? "chip-on" : "chip-off"} onClick={() => setKind(k.id)}>{k.label}</button>
          ))}
        </div>
        {kind === "outra_ala" ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input className="input pl-10" autoFocus placeholder="Digite o nome (3 letras ou mais)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Procurar membro de outra ala" />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {found && found.length === 0 && <p className="text-sm text-slate-500">Nenhum nome encontrado nas outras alas.</p>}
            {found && found.length > 0 && (
              <ul className="divide-y divide-slate-100">
                {found.map((m) => {
                  const already = list.some((v) => v.memberId === m.id && v.homeWardId === m.wardId);
                  return (
                    <li key={`${m.wardId}-${m.id}`}>
                      <button className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-50" disabled={already} onClick={() => add({ name: m.name, kind: "outra_ala", homeWardId: m.wardId, memberId: m.id })}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-800">{m.name}</span>
                          <span className="block text-xs font-semibold text-sky-700">Ala {wardName(m.wardId)}</span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-petrol-700">{already ? "Já está" : "Adicionar"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (text.length >= 2) add({ name: text.slice(0, 120), kind }); }}>
            <input className="input" autoFocus placeholder="Nome do visitante" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome do visitante" />
            <button type="submit" className="btn-primary w-full" disabled={text.length < 2}>Adicionar</button>
          </form>
        )}
      </div>
    </Modal>
  );
}
