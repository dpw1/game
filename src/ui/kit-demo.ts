import { snapshotTiles, shuffleFrom } from "./motion";
import { showToast } from "./toast";

document.getElementById("demo-toast")?.addEventListener("click", () => {
  showToast("Zip! +2 pontos", "success");
});
document.getElementById("demo-toast-bad")?.addEventListener("click", () => {
  showToast("Isso não vale.", "danger");
});
document.getElementById("demo-shuffle")?.addEventListener("click", () => {
  const rack = document.getElementById("demo-rack");
  if (!rack) return;
  const previous = snapshotTiles(rack);
  const tiles = [...rack.querySelectorAll<HTMLElement>("[data-id]")];
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j]!, tiles[i]!];
  }
  tiles.forEach((el) => rack.appendChild(el));
  shuffleFrom(previous, rack);
});
document.querySelectorAll("#demo-rack [data-id]").forEach((el) => {
  el.addEventListener("click", () => {
    el.classList.remove("motion-tap");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("motion-tap");
  });
});
