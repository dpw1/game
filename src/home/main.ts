import "../styles/app.css";
import { t } from "../i18n/pt-BR";
import { startZiperPreview } from "./ziper-preview";

document.body.classList.add("WG__theme-dark");

document.querySelector("#app")!.innerHTML = `
  <main class="home WG__container">
    <header class="home__hero motion-enter">
      <h1 class="WG__display WG__text-gradient">${t.siteName}</h1>
      <p class="WG__lead WG__mt-3">${t.siteTag}</p>
    </header>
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
  </main>
`;

const preview = document.querySelector<HTMLElement>("[data-ziper-preview]");
if (preview) startZiperPreview(preview);
