import { prefersReducedMotion, replayClass } from "../ui/motion";

const LEFT = ["c", "l", "s", "r", "m"] as const;
const RIGHT = ["a", "o", "e", "i", "u"] as const;
const SEQUENCE: { pool: 0 | 1; index: number }[] = [
  { pool: 0, index: 0 },
  { pool: 1, index: 0 },
  { pool: 0, index: 2 },
  { pool: 1, index: 0 },
];

function tile(letter: string, pool: 0 | 1, index: number) {
  return `<span class="WG__tile WG__tile--sm" data-pool="${pool}" data-index="${index}">${letter}</span>`;
}

function empties(n: number) {
  return Array.from({ length: n }, () => `<span class="WG__tile WG__tile--sm WG__tile--empty">·</span>`).join("");
}

function boardHtml() {
  return `
    <div class="ziper-preview__draft">${empties(3)}</div>
    <div class="ziper-preview__pools">
      <div class="WG__rack WG__rack--trio ziper-preview__rack">${LEFT.map((ch, i) => tile(ch, 0, i)).join("")}</div>
      <div class="WG__rack WG__rack--trio ziper-preview__rack">${RIGHT.map((ch, i) => tile(ch, 1, i)).join("")}</div>
    </div>
    <div class="ziper-preview__zip">Zip</div>
  `;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

export function startZiperPreview(root: HTMLElement) {
  root.innerHTML = boardHtml();
  if (prefersReducedMotion()) return;

  let stopped = false;
  const run = async () => {
    while (!stopped) {
      if (document.hidden) {
        await wait(400);
        continue;
      }
      const draft = root.querySelector(".ziper-preview__draft");
      const zipBtn = root.querySelector(".ziper-preview__zip");
      if (!draft) return;
      draft.innerHTML = empties(3);
      zipBtn?.classList.remove("is-on");
      await wait(500);
      for (const step of SEQUENCE) {
        if (stopped) return;
        const origin = root.querySelector<HTMLElement>(
          `[data-pool="${step.pool}"][data-index="${step.index}"]`,
        );
        if (origin) replayClass(origin, "motion-tap");
        const empty = draft.querySelector(".WG__tile--empty");
        const letter = (step.pool === 0 ? LEFT : RIGHT)[step.index]!;
        const span = document.createElement("span");
        span.className = "WG__tile WG__tile--sm WG__tile--selected motion-pop";
        span.textContent = letter;
        if (empty) empty.replaceWith(span);
        else draft.appendChild(span);
        await wait(520);
      }
      zipBtn?.classList.add("is-on", "motion-pop");
      await wait(900);
      zipBtn?.classList.remove("is-on", "motion-pop");
      await wait(700);
    }
  };
  void run();
  return () => {
    stopped = true;
  };
}
