export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  ENVIRONMENT?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  DEV_USER_EMAIL?: string;
  BACKUP_RECOVERY_DAYS?: string;
  /** E-mail que vira administrador automaticamente no primeiro acesso. */
  ADMIN_EMAIL?: string;
}
