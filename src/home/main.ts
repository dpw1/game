import "../styles/app.css";
import { t } from "../i18n/pt-BR";
import {
  COOP_PLAYERS,
  isCoopIdentity,
  presenceName,
  readStoredPlayer,
  writeStoredPlayer,
  type CoopIdentity,
} from "../games/ziper/coop-players";
import { startZiperPreview } from "./ziper-preview";

document.body.classList.add("WG__theme-dark");

const app = document.querySelector("#app")!;

let player: CoopIdentity = readStoredPlayer();
let profileOpen = false;

function profileModal() {
  return `
    <div class="ziper__overlay motion-overlay-in" data-act="close-profile">
      <div class="WG__modal motion-modal-in ziper__coop-modal" data-stop>
        <div class="WG__modal__header ziper__modal-head">
          <h4 class="WG__h4">${t.profile}</h4>
          <button type="button" class="WG__btn WG__btn--ghost WG__btn--sm motion-press" data-act="close-profile">${t.close}</button>
        </div>
        <div class="WG__modal__body">
          <label class="WG__text-muted" for="home-player">${t.pickPlayer}</label>
          <select class="WG__select" id="home-player" data-player>
            ${COOP_PLAYERS.map(
              (p) =>
                `<option value="${p.id}"${p.id === player ? " selected" : ""}>${escapeHtml(p.label)}</option>`,
            ).join("")}
          </select>
        </div>
      </div>
    </div>`;
}

function paintProfileButton() {
  const btn = app.querySelector<HTMLButtonElement>("[data-act='profile']");
  if (btn) btn.textContent = presenceName(player);
}

function paintOverlay() {
  const root = app.querySelector("[data-home-overlay]");
  if (!root) return;
  root.innerHTML = profileOpen ? profileModal() : "";
  root.querySelectorAll("[data-stop]").forEach((el) => {
    el.addEventListener("click", (ev) => ev.stopPropagation());
  });
  root.querySelector<HTMLSelectElement>("[data-player]")?.addEventListener("change", (ev) => {
    const next = (ev.target as HTMLSelectElement).value;
    if (isCoopIdentity(next)) {
      player = next;
      writeStoredPlayer(next);
      paintProfileButton();
    }
  });
}

app.innerHTML = `
  <main class="home WG__container">
    <header class="ziper__bar motion-enter">
      <span class="home__bar-spacer" aria-hidden="true"></span>
      <h1 class="WG__h2 WG__text-gradient">${t.siteName}</h1>
      <div class="ziper__bar-end">
        <button type="button" class="WG__btn WG__btn--soft WG__btn--sm motion-press" data-act="profile" aria-label="${t.profile}">
          ${escapeHtml(presenceName(player))}
        </button>
      </div>
    </header>
    <p class="WG__lead home__tag motion-enter">${t.siteTag}</p>
    <div class="home__games motion-stagger">
      <a class="WG__card WG__card--featured home__game motion-press" href="./jogos/ziper/index.html">
        <h2 class="WG__card__title">${t.ziperName}</h2>
        <p class="WG__card__meta">${t.ziperBlurb}</p>
        <div class="WG__card__preview" data-ziper-preview aria-hidden="true"></div>
        <p class="home__play WG__mt-3"><span class="WG__btn WG__btn--sunrise WG__btn--sm">${t.play}</span></p>
      </a>
      <div class="WG__card home__game motion-press">
        <h2 class="WG__card__title">${t.moreSoon}</h2>
        <p class="WG__card__meta WG__text-muted">Novos tabuleiros entram aqui.</p>
      </div>
    </div>
    <div data-home-overlay></div>
  </main>
`;

const preview = app.querySelector<HTMLElement>("[data-ziper-preview]");
if (preview) startZiperPreview(preview);

app.addEventListener("click", (ev) => {
  const target = (ev.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (!target) return;
  const act = target.dataset.act;
  if (act === "profile") {
    profileOpen = true;
    paintOverlay();
  }
  if (act === "close-profile") {
    profileOpen = false;
    paintOverlay();
  }
});

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}