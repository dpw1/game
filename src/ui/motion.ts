export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Shuffle FLIP always runs; shorter/simpler when the OS asks for reduced motion. */
export function shuffleMotionMs(): number {
  return prefersReducedMotion() ? 200 : 380;
}

export function replayClass(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

export type TileBox = { id: string; x: number; y: number };

export function snapshotTiles(root: ParentNode): TileBox[] {
  return [...root.querySelectorAll<HTMLElement>("[data-id]")].map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.dataset.id ?? "", x: r.left, y: r.top };
  });
}

function clearAnims(el: HTMLElement) {
  el.getAnimations().forEach((a) => a.cancel());
  el.style.animation = "none";
}

export function shuffleFrom(previous: TileBox[], root: ParentNode) {
  const tiles = [...root.querySelectorAll<HTMLElement>("[data-id]")];
  if (tiles.length === 0) return;
  const reduced = prefersReducedMotion();
  const durationMs = shuffleMotionMs();
  const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
  const prevById = new Map(previous.map((b) => [b.id, b]));
  root.querySelectorAll(".motion-stagger").forEach((el) => el.classList.remove("motion-stagger"));
  tiles.forEach((el, i) => {
    clearAnims(el);
    el.classList.remove("motion-shuffle-tile");
    const prev = prevById.get(el.dataset.id ?? "");
    const now = el.getBoundingClientRect();
    const dx = prev ? prev.x - now.left : 0;
    const dy = prev ? prev.y - now.top : 0;
    const spin = reduced ? 0 : i % 2 === 0 ? -18 : 18;
    const scale = reduced ? 1.04 : 1.14;
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px, ${dy}px) rotate(${spin}deg) scale(${scale})`;
  });
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      tiles.forEach((el) => {
        el.classList.add("motion-shuffle-tile");
        el.style.setProperty("transition", `transform ${durationMs}ms ${ease}`, "important");
        el.style.transform = "none";
        const done = (ev: TransitionEvent) => {
          if (ev.propertyName !== "transform") return;
          el.classList.remove("motion-shuffle-tile");
          el.style.animation = "none";
          el.style.removeProperty("transform");
          el.style.removeProperty("transition");
          el.removeEventListener("transitionend", done);
        };
        el.addEventListener("transitionend", done);
      });
    });
  });
}
