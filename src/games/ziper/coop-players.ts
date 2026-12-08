export type CoopIdentity = "diego" | "anne";

export const COOP_PLAYERS: { id: CoopIdentity; label: string; presence: string; winFile: string }[] = [
  { id: "diego", label: "nenê (diego)", presence: "nenê", winFile: "diego-win.jpg" },
  { id: "anne", label: "mozin (anne)", presence: "mozin", winFile: "anne-win.webp" },
];

const FALLBACK_EXT = [".gif", ".webp", ".jpg", ".jpeg", ".png"] as const;

export function isCoopIdentity(value: string): value is CoopIdentity {
  return value === "diego" || value === "anne";
}

export function presenceName(id: CoopIdentity): string {
  return COOP_PLAYERS.find((p) => p.id === id)?.presence ?? id;
}

export function winMediaUrl(id: CoopIdentity): string {
  const file = COOP_PLAYERS.find((p) => p.id === id)?.winFile ?? `${id}-win.jpg`;
  return new URL(`../../win-images/${file}`, window.location.href).href;
}

/** Resolve `stem-win` with any supported image/gif extension (first match in public). */
export async function resolveWinMediaUrl(id: CoopIdentity): Promise<string | null> {
  const known = winMediaUrl(id);
  try {
    const head = await fetch(known, { method: "HEAD" });
    if (head.ok) return known;
  } catch {
    /* try fallbacks */
  }
  const base = new URL("../../win-images/", window.location.href);
  const stem = id === "diego" ? "diego-win" : "anne-win";
  for (const ext of FALLBACK_EXT) {
    const url = new URL(`${stem}${ext}`, base).href;
    try {
      const head = await fetch(url, { method: "HEAD" });
      if (head.ok) return url;
    } catch {
      continue;
    }
  }
  return null;
}