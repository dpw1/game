import type { CoopIdentity } from "../games/ziper/coop-players";
import { winMediaUrl } from "../games/ziper/coop-players";

const SHOW_MS = 1700;

export function playPlayerWin(player: CoopIdentity) {
  const src = winMediaUrl(player);
  if (!src) return;

  const layer = document.createElement("div");
  layer.className = "ziper__player-win";
  layer.setAttribute("aria-hidden", "true");
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";
  img.src = src;
  layer.append(img);
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), SHOW_MS);
}