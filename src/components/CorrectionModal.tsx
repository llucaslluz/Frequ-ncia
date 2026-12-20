import { useEffect, useState } from "react";
import { formatDateLong } from "../../shared/dates";
import type { MeetingRecord } from "../../shared/types";
import { wardName } from "../../shared/wards";
import { useApp } from "../data/store";
import { ConflictError, ValidationError } from "../data/source";
import { InfoBox, Modal, NumberStepper } from "./ui";

/** Correção de lançamento já existente (exige motivo, fica registrada no histórico de alterações). */
export function CorrectionModal({ record, onClose }: { record: MeetingRecord | null; onClose(): void }) {
  const { saveMeeting, deleteMeeting, toast, user } = useApp();
  const [attendance, setAttendance] = useState(0);
  const [baptisms, setBaptisms] = useState(0);
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (record) {
      setAttendance(record.attendance);
      setBaptisms(record.baptisms);
      setNotes(record.notes);
      setReason("");
      setErrors([]);
      setConfirmDelete(false);
    }
  }, [record]);

  if (!record) return null;

  const save = async () => {
    setBusy(true);
    setErrors([]);
    try {
      await saveMeeting(
        { wardId: record.wardId, date: record.date, attendance, baptisms, notes },
        { expectedVersion: record.version, reason },
      );
      toast("Correção salva.");
      onClose();
    } catch (e) {
      if (e instanceof ValidationError) setErrors(e.errors);
      else if (e instanceof ConflictError) setErrors([e.message]);
      else setErrors([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!reason.trim()) {
      setErrors(["Informe o motivo da exclusão."]);
      return;
    }
    setBusy(true);
    try {
      await deleteMeeting(record.id, reason);
      toast("Lançamento excluído.");
      onClose();
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Corrigir lançamento">
      <p className="mb-4 text-sm text-slate-600">
        <b className="text-navy-700">{wardName(record.wardId)}</b> · {formatDateLong(record.date)}
        {record.updatedBy && <span className="block text-xs text-slate-400">Último registro por {record.updatedBy}</span>}
      </p>
      <div className="space-y-4">
        <NumberStepper label="Presentes" value={attendance} onChange={setAttendance} big />
        <NumberStepper label="Batismos" value={baptisms} onChange={setBaptisms} max={200} />
        <div>
          <label className="label" htmlFor="c-notes">Observação (opcional, sem nomes de pessoas)</label>
          <input id="c-notes" className="input" maxLength={280} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="c-reason">Motivo da correção *</label>
          <input id="c-reason" className="input" placeholder="Ex.: contagem revisada" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {errors.length > 0 && <InfoBox tone="error">{errors.join(" ")}</InfoBox>}
        <button className="btn-primary w-full" disabled={busy || !user} onClick={save}>
          Salvar correção
        </button>
        {!confirmDelete ? (
          <button className="btn-ghost w-full text-red-600" onClick={() => setConfirmDelete(true)}>
            Excluir lançamento
          </button>
        ) : (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
            <p className="mb-2 text-sm text-red-800">Tem certeza? Informe o motivo acima e confirme.</p>
            <div className="flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button className="btn-danger flex-1" disabled={busy} onClick={remove}>Excluir</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
