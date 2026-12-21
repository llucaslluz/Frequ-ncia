import { useCallback, useEffect, useState } from "react";
import type { Member, Marks, WardId } from "../../shared/types";
import type { Away } from "./source";
import { useApp } from "./store";

/** Carrega membros e chamadas de uma ala (demonstração ou produção). */
export function useNames(wardId: WardId | undefined, dates: string[]) {
  const { source } = useApp();
  const [members, setMembers] = useState<Member[]>([]);
  const [sheets, setSheets] = useState<Record<string, Marks>>({});
  const [away, setAway] = useState<Away>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const key = dates.join(",");

  const reload = useCallback(async () => {
    if (!source || !wardId) return;
    setLoading(true);
    setError(null);
    try {
      const [m, s] = await Promise.all([source.members(wardId), source.marks(wardId, key.split(","))]);
      setMembers(m);
      setSheets(s);
      // Quem foi em outra ala: se falhar, a tela continua funcionando sem essa informação.
      setAway(await source.away(wardId, key.split(",")).catch(() => ({})));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [source, wardId, key]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { members, sheets, away, loading, error, reload };
}
