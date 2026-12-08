import { t } from "../../i18n/pt-BR";
import { replayClass } from "../../ui/motion";

export const TUT_LEFT = ["c", "l", "s", "r", "m"] as const;
export const TUT_RIGHT = ["a", "o", "e", "i", "u"] as const;

const TARGET: { pool: 0 | 1; index: number }[] = [
  { pool: 0, index: 0 },
  { pool: 1, index: 0 },
  { pool: 0, index: 2 },
  { pool: 1, index: 0 },
];

const COPY = [t.tut0, t.tut1, t.tut2, t.tut3, t.tut4, t.tut5, t.tut6] as const;
const LAST = COPY.length - 1;

let step = 0;
let draft: { letter: string; pool: 0 | 1; index: number }[] = [];
let closeFn: () => void = () => {};

export function resetTutorial() {
  step = 0;
  draft = [];
}

export function tutorialShellHtml() {
  return `
    <div class="ziper__overlay motion-overlay-in" data-act="close-overlay">
      <div class="WG__modal motion-modal-in ziper__tutorial" data-stop data-tutorial style="max-width:26rem;width:100%">
      </div>
    </div>`;
}

function emptySlots() {
  const n = Math.max(3 - draft.length, 0);
  return Array.from({ length: n }, () => `<span class="WG__tile WG__tile--empty">·</span>`).join("");
}

function draftHtml() {
  const letters = draft
    .map((d) => `<span class="WG__tile WG__tile--selected motion-pop">${d.letter}</span>`)
    .join("");
  return letters + emptySlots();
}

function hintForStep() {
  if (step >= 1 && step <= 4) return TARGET[step - 1]!;
  return null;
}

function tileClass(pool: 0 | 1, index: number) {
  const hint = hintForStep();
  const glow = hint && hint.pool === pool && hint.index === index ? " ziper__tutorial-hint" : "";
  return `WG__tile WG__tile--interactive motion-press${glow}`;
}

function bodyHtml() {
  const dots = COPY.map((_, i) => `<i class="ziper__tut-dot${i === step ? " is-on" : ""}"></i>`).join("");
  const showBoard = step >= 1 && step <= 5;
  const showZip = step === 5;
  const footer =
    step === 0
      ? `<button type="button" class="WG__btn WG__btn--primary" data-tut="start">${t.tutStart}</button>`
      : step === LAST
        ? `<button type="button" class="WG__btn WG__btn--primary" data-tut="done">${t.tutPlay}</button>`
        : `<button type="button" class="WG__btn WG__btn--ghost" data-tut="back">${t.tutBack}</button>`;
  return `
    <div class="WG__modal__header ziper__tut-head">
      <h4 class="WG__h4">${t.rules}</h4>
      <button type="button" class="WG__btn WG__btn--ghost WG__btn--sm" data-tut="skip">${t.tutSkip}</button>
    </div>
    <div class="WG__modal__body">
      <p class="WG__text ziper__tut-copy">${COPY[step]}</p>
      <div class="ziper__tut-dots" aria-hidden="true">${dots}</div>
      ${
        showBoard
          ? `<div class="ziper__draft">${draftHtml()}</div>
        <div class="ziper__pools ziper__tut-pools">
          <div class="ziper__pool">
            <div class="WG__rack WG__rack--trio">${TUT_LEFT.map((ch, i) => `<button type="button" class="${tileClass(0, i)}" data-tut-pool="0" data-tut-index="${i}">${ch}</button>`).join("")}</div>
          </div>
          <div class="ziper__pool">
            <div class="WG__rack WG__rack--trio">${TUT_RIGHT.map((ch, i) => `<button type="button" class="${tileClass(1, i)}" data-tut-pool="1" data-tut-index="${i}">${ch}</button>`).join("")}</div>
          </div>
        </div>
        ${showZip ? `<div class="ziper__tut-zip"><button type="button" class="WG__btn WG__btn--success motion-press" data-tut="zip">${t.zip}</button></div>` : ""}`
          : ""
      }
      ${step === LAST ? `<p class="WG__text-muted WG__mt-3">${t.tutZipHint}</p>` : ""}
    </div>
    <div class="WG__modal__footer">${footer}</div>`;
}

function bind(host: HTMLElement) {
  host.querySelector("[data-tut=start]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    step = 1;
    draft = [];
    paintTutorial(host);
  });
  host.querySelector("[data-tut=back]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (step <= 1) {
      step = 0;
      draft = [];
    } else if (step <= 5) {
      step -= 1;
      draft = draft.slice(0, Math.max(0, step - 1));
    }
    paintTutorial(host);
  });
  host.querySelector("[data-tut=skip]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeFn();
  });
  host.querySelector("[data-tut=done]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeFn();
  });
  host.querySelector("[data-tut=zip]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (step !== 5) return;
    step = 6;
    paintTutorial(host);
  });
  host.querySelectorAll<HTMLElement>("[data-tut-pool]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const pool = Number(el.dataset.tutPool) as 0 | 1;
      const index = Number(el.dataset.tutIndex);
      const want = hintForStep();
      if (!want) return;
      if (want.pool !== pool || want.index !== index) {
        replayClass(el, "motion-shake");
        return;
      }
      const letter = pool === 0 ? TUT_LEFT[index]! : TUT_RIGHT[index]!;
      draft.push({ letter, pool, index });
      replayClass(el, "motion-tap");
      step += 1;
      paintTutorial(host);
    });
  });
}

export function paintTutorial(host: HTMLElement) {
  host.innerHTML = bodyHtml();
  bind(host);
}

export function mountTutorial(overlayRoot: ParentNode, onClose: () => void) {
  closeFn = onClose;
  const host = overlayRoot.querySelector<HTMLElement>("[data-tutorial]");
  if (!host) return;
  paintTutorial(host);
}
