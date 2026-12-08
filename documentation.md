# Joguinhos — agent onboarding

This file captures **project intent, architecture, and decisions** from implementation work (especially **Zíper** and the **fserb/pt-BR dictionary**). Read this before changing game logic, dictionary builds, UI, or deployment.

Human-facing quick start: [README.md](README.md).

---

## What this repo is

- **Joguinhos**: a small **GitHub Pages** collection of Portuguese word games.
- **First shipped game**: **Zíper** — Word Zip–style gameplay in **pt-BR**: two letter pools (left/right), alternate picks, form words **3–10 letters**, score with **Zip**.
- **Locale**: UI strings in [src/i18n/pt-BR.ts](src/i18n/pt-BR.ts). All copy is Brazilian Portuguese.
- **Theme**: **permanent dark mode** via `WG__theme-dark` on `body`. Visual + motion **source of truth**: [ui-kit.css](ui-kit.css) + [ui-kit.html](ui-kit.html). App imports via [src/styles/wg.css](src/styles/wg.css) → [src/styles/app.css](src/styles/app.css) (game-specific layout only).
- **Hosting**: Vite multi-page build, `base: "./"` for relative paths on Pages ([vite.config.ts](vite.config.ts)). Entries: `index.html`, `jogos/ziper/index.html`, `ui-kit.html`.

**Dependency:** [`motion`](https://motion.dev/) (`motion` npm package) for shuffle FLIP and helpers in [src/ui/motion.ts](src/ui/motion.ts). Most feedback uses **CSS animations** in `ui-kit.css`.

---

## Repo layout (important paths)

| Path | Role |
|------|------|
| [index.html](index.html) + [src/home/main.ts](src/home/main.ts) | Homepage; game grid (2 columns on mobile). `#toast-root` on both home and Zíper. |
| [jogos/ziper/index.html](jogos/ziper/index.html) + [src/games/ziper/main.ts](src/games/ziper/main.ts) | Zíper lobby, play, modals, calendar, partial DOM updates for motion. |
| [src/games/ziper/engine.ts](src/games/ziper/engine.ts) | Pure logic: fold, pools, `prepareDictionary` / bitmask scan, `createPuzzle`, `tryZip`, `buildWordStats`. |
| [src/games/ziper/puzzle.worker.ts](src/games/ziper/puzzle.worker.ts) + [puzzle-client.ts](src/games/ziper/puzzle-client.ts) | Worker builds puzzles off main thread; in-memory cache by `seed`; fallback to `createPuzzle` on main thread. |
| [src/games/ziper/history.ts](src/games/ziper/history.ts) | Daily progress in `localStorage` (`ziper-history-v1`): score, stars, found words. |
| [src/ui/toast.ts](src/ui/toast.ts) | Toast host API; mounts to `#toast-root`, not inside `#app`. |
| [src/ui/motion.ts](src/ui/motion.ts) | `replayClass`, `shuffleFrom` (Motion springs), `snapshotTiles`. |
| [src/ui/kit-demo.ts](src/ui/kit-demo.ts) | Interactive demos on [ui-kit.html](ui-kit.html). |
| [ui-kit.css](ui-kit.css) + [ui-kit.html](ui-kit.html) | **Design + motion** reference (tokens, WG components, `motion-*`, toast keyframes). |
| [public/data/pt-BR/words.json](public/data/pt-BR/words.json) | Shipped dictionary (~101k words). **Do not load `samples/pt-br-master` in the browser.** |
| [public/data/pt-BR/secrets.json](public/data/pt-BR/secrets.json) | ~20k ten-letter secrets for daily/arcade board pick. |
| [samples/design-guide.html](samples/design-guide.html) | Historical WG sample; prefer **ui-kit** for new work. |
| [samples/detect-words.html](samples/detect-words.html) | Reference for stats list UX (N/M zipped, per-length remaining). |

**Legacy / ignore for dictionary build:** `scripts/lexica*.json`, `scripts/fserb-*.txt` are **not** used by the current Python pipeline.

---

## Zíper — game rules (code constants)

Defined in [src/games/ziper/engine.ts](src/games/ziper/engine.ts):

| Constant | Value | Meaning |
|----------|-------|---------|
| `GOAL` | 20 | Casual win threshold (points). Player can continue after win modal. |
| `MIN_LEN` / `MAX_LEN` | 3 / 10 | Word length bounds. |
| `SECRET_BONUS` | 10 | Extra points when zipped word equals the puzzle `secret`. |
| `SALT` | `joguinhos-ziper-v1` | Mixed into daily seed hash. |
| `MIN_LEGAL_WORDS` | 12 | Puzzle generator skips thin boards. |

**Scoring:** `scoreWord` → base `max(1, length - 2)`; if word matches secret (NFC or fold), add `SECRET_BONUS`.

**Stars:** `stars(score, foundSecret)` — up to 3 (goal, secret, goal+12).

**Alternate pools:** `canSpell` tries pool A or B as start; each letter must **exist** in the correct pool on each alternation step. **Letters are reusable** when returning to a pool (e.g. `arara` with `a` on A and `r` on B). UI: `disabledPool()` dims only the pool you picked from last — the other pool is active.

**Normalization:**

- `nfc()` — dictionary spellings (NFC + `pt-BR` lower).
- `fold()` — strip combining marks, `ç`→`c`. **Tiles show folded letters** (no accents on board).
- `tryZip` matches `legalFold`; success stores **canonical** spelling (`mae` → `mãe`).
- Duplicate folds → one legal word (secret wins; else more diacritics; else `localeCompare`).

---

## Puzzle generation (runtime)

1. **Daily:** `dailySeed(date)` with `date` = São Paulo calendar `YYYY-MM-DD` ([`saoPauloDate`](src/games/ziper/engine.ts)).
2. **Arcade:** random 32-bit seed.
3. Pick 10-letter secret from `secrets.json` via `mulberry32(seed)`.
4. Split secret into even/odd **folded** pools; shuffle with same RNG.
5. **`prepareDictionary`** once per worker init: per-word `{ word, letters, mask }` (26-bit letter bitmask).
6. **`legalWordsPrepared`:** union-mask reject + `canSpellLetters` (reusable letters).
7. `uniquifyLegal`, require ≥1 ten-letter word and `MIN_LEGAL_WORDS`.
8. Puzzle stores `legal`, `legalSet`, `legalFold`, `poolAIds` / `poolBIds` (stable tile ids for shuffle animation).

### Loading performance

| Step | Behavior |
|------|----------|
| Lobby open | `warmDaily()` prefetches **today’s** puzzle (`buildPuzzle(dailySeed())`) in background. |
| Start day / arcade | **Carregando…** overlay paints immediately (`overlay === "loading"`, `requestAnimationFrame` yield). |
| Build | Worker fetches `words.json` + `secrets.json` once, prepares bitmask list, runs `createPuzzleFromPrepared`. |
| Cache | `puzzle-client` `Map<seed, Puzzle>` — replay same day is instant. |
| Fallback | Worker timeout/error → main-thread `createPuzzle` after dict `loadDict()`. |

**Do not** rebuild secrets at runtime with full-dictionary × `can_spell` brute force.

---

## Dictionary build pipeline

**Command:** `npm run build-dictionary` or `python scripts/build_dictionary.py`

**Inputs (local only):** `samples/pt-br-master/lexico`, `icf`, `listas/negativas`.

**Outputs:** `words.json` (3–10 letters), `secrets.json` (exactly 10 graphemes). No per-secret `can_spell` at build time.

**Ship rule:** Only `public/data/pt-BR/*.json` in the site. Commit regenerated JSON when the script or corpus changes.

**ICF filter (everyday words only):** Inverse Corpus Frequency from `samples/pt-br-master/icf`. **Lower ICF = more common** (`de` ≈ 3.02). A word **must** have an ICF score (no lexico-only leftovers). Max ICF by length: 3–4 ≤ 16, 5–6 ≤ 15, 7–8 ≤ 14, 9 ≤ 13, 10 (secrets) ≤ 12. Also drop `listas/negativas`.

**Sanity:** script prints `lama: True`; ~**14.5k** words, ~**500** secrets, ~**0.15 MB** `words.json`.

---

## UI kit and motion

**Source of truth:** [ui-kit.html](ui-kit.html) + [ui-kit.css](ui-kit.css).

- WG tokens and components (BEM `WG__*`).
- Motion tokens: `--WG__motion-fast|med|slow`, `--WG__motion-ease`.
- CSS classes: `motion-press`, `motion-pop`, `motion-tap`, `motion-bump`, `motion-shake`, `motion-enter`, `motion-stagger`, `motion-modal-in`, `motion-overlay-in`, `motion-float`, `motion-shuffle-tile`.
- Toasts: `WG__toast` + `is-in` (slide up) then `is-out` (slide down); host `WG__toast-host` / `#toast-root`. Stagger uses CSS `translate`/`opacity`, **not** `transform`, so shuffle FLIP can own `transform`.
- **Do not** use global `*{ animation: none }` or blanket `animation:none` on all `motion-*` in `prefers-reduced-motion` — that made Chrome/Edge look like an old build while Cursor’s browser still animated. Shuffle FLIP uses inline `transition` + always runs; reduced OS motion only shortens duration. Dev server: `127.0.0.1:5173` (`strictPort`); kill stray `vite` on 5174+.

**In Zíper:**

- **Tile pick:** append draft tile with `motion-pop`; source tile `motion-tap` — **no full re-render** (`clickTile` patches DOM).
- **Embaralhar:** reorder rack DOM by `poolAIds` / `poolBIds`; `shuffleFrom` CSS FLIP (invert `transform`, then `motion-shuffle-tile` transition). `motion-stagger` is first-paint only, not shuffle. Reduced motion → `motion-tap`.
- **Zip:** toast slide; fail also `motion-shake` on draft; score `motion-bump`, progress badge `motion-pop`.
- **Win:** [`burstConfetti()`](src/ui/confetti.ts) + win modal.
- **Modals:** `motion-modal-in` + overlay `motion-overlay-in`.
- **Play actions:** inline SVG icons on Limpar / Embaralhar (`WG__btn__icon`).
- **Como jogar:** interactive carousel tutorial ([tutorial.ts](src/games/ziper/tutorial.ts)) with fixed pools `c l s r m` / `a o e i u`, target word **casa**. Does not touch the daily puzzle.
- **Homepage:** looping mini-board preview under the Zíper card meta ([ziper-preview.ts](src/home/ziper-preview.ts)); `pointer-events: none`.

**Rack layout** ([src/styles/app.css](src/styles/app.css)):

- `WG__rack--trio`: width = 3 tiles + gaps → **3 on top, 2 below** (5 letters).
- Mobile (≤28rem): width = 2 tiles → **2, 2, 1**.
- `.ziper__pools`: `display: flex; justify-content: space-between` — racks at left/right edges (not 50/50 grid columns).

---

## Zíper UI behavior

**Lobby:**

- **Jogo do dia** + week strip (same day-status colors as calendar).
- **Jogos anteriores** — month calendar (always shown when opened, with legend).
- **Um jogador** — arcade (no `playDate`, no history save).

### Calendar / week day status

[`dayStatus`](src/games/ziper/main.ts)(iso, today, history) in lobby week strip and `historyModal`:

| Status | CSS | Meaning |
|--------|-----|---------|
| `open` | blue (`lobby__cal-cell--open` / `lobby__day--open`) | Past or today, **not played** — clickable |
| `started` | yellow | Saved progress, **score &lt; GOAL** |
| `done` | green | **score ≥ GOAL** |
| `future` | gray, disabled | `iso > today` (São Paulo) |

Today also gets `lobby__day--today` (outline). Legend strings: `calOpen`, `calStarted`, `calDone`, `calFuture` in i18n.

**Play screen:**

- Score, animated goal bar, stars.
- Badge **`{z}/{total} palavras zipadas`** → opens stats (`data-act="stats"`).
- **Lista de palavras** header button — same modal.
- Keyboard: Esc clear, Backspace, Space shuffle, Enter zip.

**Stats modal:**

- Progress header; sections by length + **Especial (10 letras)**.
- Lists **found** (strikethrough); **remaining** counts only unless **Mostrar palavras** / **Ocultar palavras** (`revealWords` debug flag).

**Persistence:** `saveProgress` when `playDate` is set (daily). Arcade does not write history.

**Co-op:** Play screen **Convidar amorzinho** opens create/join modal ([supabase.ts](src/games/ziper/supabase.ts)). Badge `{z}/{total} palavras zipadas` opens the word list. Found words also list under Zip.

---

## Co-op (future / partial)

- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (`.env`, gitignored `.env.temp`).
- Daily/arcade solo paths do not call Supabase.
- RLS in `rooms.sql` is permissive — tighten before production multiplayer.

---

## Tooling and verification

```bash
npm install
npm run build-dictionary   # after corpus/filter changes
npm run dev                # e.g. http://localhost:5173/ — also /ui-kit.html
npm run build              # tsc --noEmit && vite build
npx tsc --noEmit
npm run preview-daily      # CLI daily puzzle preview
```

**Manual checks:**

1. Dictionary build finishes in seconds; `lama: True`.
2. Open `/jogos/ziper/` — today prefetches; **Jogar** shows loading then board; tiles are **unaccented**.
3. Zip `mae`/`casa` when legal → canonical spelling in stats; toast success.
4. Badge + **Lista de palavras** open stats; **Mostrar palavras** reveals remaining (debug).
5. **Embaralhar** — tiles move/wiggle; pick letter — pop + tap animation.
6. **Jogos anteriores** — blue/yellow/green/gray days; past unplayed days open.
7. Same daily board for same São Paulo date.
8. `/ui-kit.html` — demo toast / shuffle match product motion.

---

## Deployment (GitHub Pages)

- [.github/workflows/pages.yml](.github/workflows/pages.yml) on `main`/`master`.
- Supabase secrets optional for future co-op bundles.
- `base: "./"` — relative asset paths.

---

## Design and samples

| Asset | Use |
|-------|-----|
| [ui-kit.html](ui-kit.html) + [ui-kit.css](ui-kit.css) | **Primary** design + motion reference |
| [samples/design-guide.html](samples/design-guide.html) | Legacy WG doc page |
| [samples/detect-words.html](samples/detect-words.html) | Stats list pattern |
| [samples/alternate-pool-instructions.html](samples/alternate-pool-instructions.html) | Alternate-pool mechanics |

---

## Pitfalls (learned the hard way)

1. **Do not** run build-time `can_spell` for every 10-letter × full dictionary pair.
2. **Do not** load `samples/pt-br-master` in the client.
3. **Do not** use `.includes` on full `legal` in hot paths — use `legalFold` / `legalSet`.
4. **Do not** put accented letters on tiles — fold first; canonical spelling only after Zip.
5. **Do not** put toasts inside `app.innerHTML` — use `#toast-root` + [toast.ts](src/ui/toast.ts).
6. **Avoid** full `innerHTML` re-render on every tile click if you want motion — patch draft/pools (see `clickTile`, `doShuffle`).
7. **Do not** use kit-wide `* { animation: none !important }` for reduced motion — breaks all game feel.
8. **Commit** regenerated `public/data/pt-BR/*` when dictionary build changes.
9. **Do not edit** `.cursor/plans/` unless the user asks.

---

## Extension ideas (not implemented)

- `sessionStorage` / IndexedDB cache for `words.json` after first fetch.
- Co-op lobby UI + presence.
- Hints (`t.hintSoon`).
- More games on homepage placeholder card.

---

## Quick file dependency graph

```mermaid
flowchart TB
  subgraph build [Build time]
    src_ptbr["samples/pt-br-master"]
    py["build_dictionary.py"]
    words["words.json"]
    secrets["secrets.json"]
    src_ptbr --> py --> words
    py --> secrets
  end
  subgraph runtime [Browser]
    main["ziper/main.ts"]
    eng["engine.ts"]
    worker["puzzle.worker.ts"]
    client["puzzle-client.ts"]
    uikit["ui-kit.css"]
    main --> client --> worker
    worker --> eng
    client --> eng
    words --> worker
    secrets --> worker
    main --> eng
    uikit --> main
  end
```

---

## For agents: typical tasks

| Task | Where to work |
|------|----------------|
| Win goal / scoring | [engine.ts](src/games/ziper/engine.ts) + [pt-BR.ts](src/i18n/pt-BR.ts) |
| Accent / fold / legal | [engine.ts](src/games/ziper/engine.ts) |
| Puzzle perf | [engine.ts](src/games/ziper/engine.ts) `prepareDictionary`, [puzzle.worker.ts](src/games/ziper/puzzle.worker.ts), [puzzle-client.ts](src/games/ziper/puzzle-client.ts), prefetch in [main.ts](src/games/ziper/main.ts) |
| Regenerate dictionary | [build_dictionary.py](scripts/build_dictionary.py), commit `public/data/pt-BR/*` |
| Stats / spoiler | [main.ts](src/games/ziper/main.ts) `statsModal`, `revealWords` |
| Calendar colors | [main.ts](src/games/ziper/main.ts) `dayStatus`, [app.css](src/styles/app.css) `lobby__cal-*`, `lobby__day--*` |
| Motion / toast | [ui-kit.css](ui-kit.css), [motion.ts](src/ui/motion.ts), [toast.ts](src/ui/toast.ts), [confetti.ts](src/ui/confetti.ts), [main.ts](src/games/ziper/main.ts) DOM patch paths |
| Layout racks / pools | [app.css](src/styles/app.css) `.ziper__pools`, `.WG__rack--trio` in ui-kit |
| New game | `jogos/<name>/`, Vite input, [home/main.ts](src/home/main.ts) |
| Enable co-op | [main.ts](src/games/ziper/main.ts) + [supabase.ts](src/games/ziper/supabase.ts) |

When in doubt: minimal diffs, WG / ui-kit class names, `pt-BR` copy, `npx tsc --noEmit` after TS edits.