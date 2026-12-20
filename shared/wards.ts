import type { Ward, WardId } from "./types";

export const STAKE_NAME = "Estaca Pirituba";

export const WARDS: Ward[] = [
  { id: "freguesia-do-o", name: "Freguesia do Ó" },
  { id: "jaragua", name: "Jaraguá" },
  { id: "pirituba", name: "Pirituba" },
  { id: "sao-domingos", name: "São Domingos" },
  { id: "vista-verde", name: "Vista Verde" },
];

export const WARD_IDS: WardId[] = WARDS.map((w) => w.id);

export const WARD_COLORS: Record<WardId, string> = {
  jaragua: "#0f6b6b",
  "sao-domingos": "#1e3a8a",
  "vista-verde": "#16a34a",
  "freguesia-do-o": "#d97706",
  pirituba: "#9333ea",
};

export function wardName(id: string | null | undefined): string {
  return WARDS.find((w) => w.id === id)?.name ?? "Estaca (todas as alas)";
}

export function isWardId(v: unknown): v is WardId {
  return typeof v === "string" && (WARD_IDS as string[]).includes(v);
}
