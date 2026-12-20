import type { Role, User, WardId } from "./types";
import { WARD_IDS } from "./wards";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrador",
  stake: "Presidência da estaca",
  bishopric: "Bispado",
  clerk: "Secretaria da ala",
};

/** A estaca (administrador e presidência) vê todas as alas; os demais, somente a própria. */
export function visibleWards(user: User): WardId[] {
  if (user.role === "admin" || user.role === "stake") return [...WARD_IDS];
  return user.wardId ? [user.wardId] : [];
}

export function canView(user: User, wardId: WardId): boolean {
  return visibleWards(user).includes(wardId);
}

/**
 * Quem pode lançar e corrigir:
 * - Administrador: qualquer ala.
 * - Bispado e secretaria: somente a própria ala.
 * - Presidência da estaca: apenas consulta (não altera lançamentos das alas).
 */
export function canWrite(user: User, wardId: WardId): boolean {
  if (user.role === "admin") return true;
  if (user.role === "bishopric" || user.role === "clerk") return user.wardId === wardId;
  return false;
}

export function canManageUsers(user: User): boolean {
  return user.role === "admin";
}

export function isStakeLevel(user: User): boolean {
  return user.role === "admin" || user.role === "stake";
}

/**
 * Nomes e presença por nome: bispado e secretaria da PRÓPRIA ala e o administrador (todas as alas).
 * Decisões do Lucas em 20/12/2026. A presidência da estaca vê apenas números.
 */
export function canSeeNames(user: User, wardId: WardId): boolean {
  if (user.role === "admin") return true;
  return (user.role === "bishopric" || user.role === "clerk") && user.wardId === wardId;
}

/**
 * Incluir nomes na lista da ala: quem pode ver os nomes dela.
 */
export function canAddNames(user: User, wardId: WardId): boolean {
  return user.role === "admin" || canSeeNames(user, wardId);
}
