import { addDays, addYears } from "./dates";

/** Histórico máximo guardado: três anos. */
export const RETENTION_YEARS = 3;
/**
 * Prazo em que um dado excluído ainda pode ser recuperado pelos backups automáticos
 * do Cloudflare D1 (Time Travel): 7 dias no plano gratuito, 30 dias no plano pago.
 * Para que nenhuma cópia (nem em backup) ultrapasse três anos, a exclusão ocorre
 * esse número de dias ANTES de completar três anos.
 */
export const BACKUP_RECOVERY_DAYS = 7;

/** Data de corte: registros com data anterior a ela são excluídos. */
export function retentionCutoff(today: string, backupDays = BACKUP_RECOVERY_DAYS): string {
  return addDays(addYears(today, -RETENTION_YEARS), backupDays);
}
