/** Play deep-links: `.../jogos/ziper/#/10-10-2026` (daily) or `#/arcade` (livre). */

export type ZiperRoute =
  | { kind: "menu" }
  | { kind: "daily"; date: string }
  | { kind: "arcade" };

function isoFromBr(d: string, m: string, y: string): string | null {
  const di = Number(d);
  const mi = Number(m);
  const yi = Number(y);
  if (!di || !mi || !yi) return null;
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const check = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!check) return null;
  const dt = new Date(Date.UTC(yi, mi - 1, di));
  if (dt.getUTCFullYear() !== yi || dt.getUTCMonth() !== mi - 1 || dt.getUTCDate() !== di) return null;
  return iso;
}

export function formatDailyHash(dateIso: string): string {
  const [y, m, d] = dateIso.split("-");
  return `#/${d}-${m}-${y}`;
}

export function hashForRoute(route: ZiperRoute): string {
  if (route.kind === "menu") return "";
  if (route.kind === "arcade") return "#/arcade";
  return formatDailyHash(route.date);
}

export function parseHash(hash: string): ZiperRoute {
  const raw = hash.replace(/^#\/?/, "").trim().toLowerCase();
  if (!raw || raw === "menu" || raw === "lobby") return { kind: "menu" };
  if (raw === "arcade" || raw === "livre") return { kind: "arcade" };

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { kind: "daily", date: raw };

  const brDash = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (brDash) {
    const iso = isoFromBr(brDash[1]!, brDash[2]!, brDash[3]!);
    if (iso) return { kind: "daily", date: iso };
  }

  const brSlash = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brSlash) {
    const iso = isoFromBr(brSlash[1]!, brSlash[2]!, brSlash[3]!);
    if (iso) return { kind: "daily", date: iso };
  }

  return { kind: "menu" };
}

export function readRoute(): ZiperRoute {
  return parseHash(location.hash);
}

export function writeRoute(route: ZiperRoute, replace = false) {
  const next = hashForRoute(route);
  const base = location.pathname + location.search;
  const target = next ? `${base}${next}` : base;
  if (`${location.pathname}${location.search}${location.hash}` === target || (next === "" && location.hash === "")) {
    return;
  }
  if (replace) history.replaceState(null, "", target);
  else history.pushState(null, "", target);
}