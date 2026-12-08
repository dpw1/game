import type { CoopIdentity } from "../games/ziper/coop-players";
import { winMediaUrl } from "../games/ziper/coop-players";
import { prefersReducedMotion } from "./motion";
import { showToast } from "./toast";
import { t } from "../i18n/pt-BR";

const SHOW_MS = 1700;
const FALLBACK_EXT = [".gif", ".webp", ".jpg", ".jpeg", ".png"] as const;

function fallbackWinUrls(player: CoopIdentity): string[] {
  const base = new URL("../../win-images/", window.location.href);
  const stem = `${player}-win`;
  return FALLBACK_EXT.map((ext) => new URL(`${stem}${ext}`, base).href);
}

export function playPlayerWin(player: CoopIdentity, opts?: { force?: boolean; points?: number }) {
  if (!opts?.force && prefersReducedMotion()) return;
  if (opts?.points !== undefined) {
    showToast(t.wordAdded.replace("{n}", String(opts.points)), "success");
  }

  const layer = document.createElement("div");
  layer.className = "ziper__player-win";
  layer.setAttribute("aria-hidden", "true");
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";

  const candidates = [winMediaUrl(player), ...fallbackWinUrls(player).filter((u) => u !== winMediaUrl(player))];
  let i = 0;
  const tryNext = () => {
    if (i >= candidates.length) {
      layer.remove();
      return;
    }
    img.src = candidates[i]!;
    i += 1;
  };
  img.addEventListener("error", tryNext);
  tryNext();

  layer.append(img);
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), SHOW_MS);
}