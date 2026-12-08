import anneWin from "../../../win-images/anne-win.webp";
import diegoWin from "../../../win-images/diego-win.jpg";

export type CoopIdentity = "diego" | "anne";

export const COOP_PLAYERS: { id: CoopIdentity; label: string; presence: string; winSrc: string }[] = [
  { id: "diego", label: "nenê (diego)", presence: "nenê", winSrc: diegoWin },
  { id: "anne", label: "mozin (anne)", presence: "mozin", winSrc: anneWin },
];

export function isCoopIdentity(value: string): value is CoopIdentity {
  return value === "diego" || value === "anne";
}

export function presenceName(id: CoopIdentity): string {
  return COOP_PLAYERS.find((p) => p.id === id)?.label ?? id;
}

export function otherCoopIdentity(id: CoopIdentity): CoopIdentity {
  return id === "diego" ? "anne" : "diego";
}

export function winMediaUrl(id: CoopIdentity): string {
  return COOP_PLAYERS.find((p) => p.id === id)?.winSrc ?? diegoWin;
}

export const PLAYER_STORAGE_KEY = "ziper-player";

export function readStoredPlayer(): CoopIdentity {
  try {
    const saved = localStorage.getItem(PLAYER_STORAGE_KEY);
    if (saved && isCoopIdentity(saved)) return saved;
  } catch {
    /* ignore */
  }
  return "diego";
}

export function writeStoredPlayer(id: CoopIdentity) {
  try {
    localStorage.setItem(PLAYER_STORAGE_KEY, id);
  } catch {
    /* ignore */
  }
}