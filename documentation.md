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
| [index.html](index.html) + [src/home/main.ts](src/home/main.ts) | Homepage; game grid **one column on mobile** (≤28rem), two columns from ~40rem. `#toast-root` on both home and Zíper. |
| [jogos/ziper/index.html](jogos/ziper/index.html) + [src/games/ziper/main.ts](src/games/ziper/main.ts) | Zíper lobby, play, modals, calendar, hash routing boot, partial DOM updates for motion. |
| [src/games/ziper/route.ts](src/games/ziper/route.ts) | Parse/write play deep-links in `location.hash` (daily date, arcade, menu). |
| [src/games/ziper/config.ts](src/games/ziper/config.ts) | `VITE_SUPABASE_*` helpers, `randomCode()` for room codes. |
| [src/games/ziper/supabase.ts](src/games/ziper/supabase.ts) | Supabase `rooms` CRUD + Realtime (presence, draft + **celebrate** broadcast, `found_words` sync). |
| [src/games/ziper/adapter.ts](src/games/ziper/adapter.ts) | `SyncAdapter`: `notifyFound`, `notifyDraft`, `notifyCelebrate`, `disconnect`; `localAdapter()` when solo. |
| [src/games/ziper/coop-players.ts](src/games/ziper/coop-players.ts) | Co-op identities **diego** / **anne** (UI: nenê, mozin); Vite-imported win image URLs. |
| [src/ui/player-win.ts](src/ui/player-win.ts) | Bottom “bubble” win image (~1.7s) when a 5+ letter word is zipped (or partner celebrates). |
| [win-images/](win-images/) + [public/win-images/](public/win-images/) | Per-player win assets (`diego-win.jpg`, `anne-win.webp`; `.gif` ok if imported in `coop-players.ts`). |
| [src/games/ziper/tutorial.ts](src/games/ziper/tutorial.ts) | Interactive **Como jogar** carousel (fixed CASA demo). |
| [src/home/ziper-preview.ts](src/home/ziper-preview.ts) | Homepage card mini-board autoplay loop. |
| [supabase/rooms.sql](supabase/rooms.sql) | `rooms` table, RLS policy, **GRANT**s for `anon` / `authenticated` (required for create/join). |
| [src/games/ziper/engine.ts](src/games/ziper/engine.ts) | Pure logic: fold, pools, `prepareDictionary` / bitmask scan, `createPuzzle`, `tryZip`, `buildWordStats`. |
| [src/games/ziper/puzzle.worker.ts](src/games/ziper/puzzle.worker.ts) + [puzzle-client.ts](src/games/ziper/puzzle-client.ts) | Worker builds puzzles off main thread; in-memory cache by `seed`; fallback to `createPuzzle` on main thread. |
| [src/games/ziper/history.ts](src/games/ziper/history.ts) | Daily progress in `localStorage` (`ziper-history-v1`): score, stars, found words. |
| [src/ui/toast.ts](src/ui/toast.ts) | Toast host API; mounts to `#toast-root`, not inside `#app`. |
| [src/ui/motion.ts](src/ui/motion.ts) | `replayClass`, `shuffleFrom` (Motion springs), `snapshotTiles`. |
| [src/ui/kit-demo.ts](src/ui/kit-demo.ts) | Interactive demos on [ui-kit.html](ui-kit.html). |
| [ui-kit.css](ui-kit.css) + [ui-kit.html](ui-kit.html) | **Design + motion** reference (tokens, WG components, `motion-*`, toast keyframes). |
| [public/data/pt-BR/words.json](public/data/pt-BR/words.json) | Shipped dictionary (size set by `ICF_MAX` in build script; see below). **Do not load `samples/pt-br-master` in the browser.** |
| [public/data/pt-BR/secrets.json](public/data/pt-BR/secrets.json) | Ten-letter secrets passing the same ICF bands. |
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

**Inputs (local only):** `samples/pt-br-master/lexico`, `icf`, `listas/negativas`, `listas/nomes` (given names to exclude).

**Outputs:** `words.json` (3–10 letters), `secrets.json` (exactly 10 graphemes). No per-secret `can_spell` at build time.

**Ship rule:** Only `public/data/pt-BR/*.json` in the site. Commit regenerated JSON when the script or corpus changes.

**ICF filter (everyday words only):** Inverse Corpus Frequency from `samples/pt-br-master/icf`. **Lower ICF = more common** (`de` ≈ 3.02). A word **must** have an ICF score. Also drop `listas/negativas` and confident given names in `listas/nomes` (skip homographs like `clara`, `marina`).

**Tuning knob** in [scripts/build_dictionary.py](scripts/build_dictionary.py): `ICF_MAX` (default **14.0**). **Smaller → stricter / simpler vocabulary.** Length bands are offsets from that value (3–4 = `ICF_MAX`, …, 10 = `ICF_MAX - 3`). Re-run `npm run build-dictionary` and commit `public/data/pt-BR/*` after changes.

**Sanity:** script prints `lama: True`, word/secret counts, and `ICF_MAX`. Regenerated sizes depend on the knob (e.g. **~6.8k** words at `ICF_MAX = 14` at time of writing — not the old ~14.5k corpus).

---

## UI kit and motion

**Source of truth:** [ui-kit.html](ui-kit.html) + [ui-kit.css](ui-kit.css).

- WG tokens and components (BEM `WG__*`).
- Motion tokens: `--WG__motion-fast|med|slow`, `--WG__motion-ease`.
- CSS classes: `motion-press`, `motion-pop`, `motion-tap`, `motion-bump`, `motion-shake`, `motion-enter`, `motion-stagger`, `motion-modal-in`, `motion-overlay-in`, `motion-float`, `motion-shuffle-tile`.
- Toasts: `WG__toast` + `is-in` → `is-held` (visible resting state) → `is-out` (slide down, **never snap off**). Implementation: [src/ui/toast.ts](src/ui/toast.ts) queues replacements so the previous toast exits before the next shows. Success visible duration **1700ms** before out. Host: `WG__toast-host` / `#toast-root`. Stagger uses CSS `translate`/`opacity`, **not** `transform`, so shuffle FLIP can own `transform`.
- **Do not** use global `*{ animation: none }` or blanket `animation:none` on all `motion-*` in `prefers-reduced-motion` — that made Chrome/Edge look like an old build while Cursor’s browser still animated. Shuffle FLIP uses inline `transition` + always runs; reduced OS motion only shortens duration. Dev server: `127.0.0.1:5173` (`strictPort`); kill stray `vite` on 5174+.

**In Zíper:**

- **Tile pick:** append draft tile with `motion-pop`; source tile `motion-tap` — **no full re-render** (`clickTile` patches DOM).
- **Embaralhar:** reorder rack DOM by `poolAIds` / `poolBIds`; `shuffleFrom` CSS FLIP (invert `transform`, then `motion-shuffle-tile` transition). `motion-stagger` is first-paint only, not shuffle. Reduced motion → `motion-tap`.
- **Zip:** success toast for every valid word; fail `motion-shake` on draft; score `motion-bump` on `.WG__score__value`; **5+ letters** → [`playPlayerWin()`](src/ui/player-win.ts) + co-op `celebrate` broadcast.
- **Win:** [`burstConfetti()`](src/ui/confetti.ts) + win modal.
- **Modals:** `motion-modal-in` + overlay `motion-overlay-in`.
- **Play actions:** inline SVG icons on Limpar / Embaralhar (`WG__btn__icon`).
- **Como jogar:** interactive carousel tutorial ([tutorial.ts](src/games/ziper/tutorial.ts)) with fixed pools `c l s r m` / `a o e i u`, target word **casa**. Does not touch the daily puzzle.
- **Homepage:** looping mini-board preview under the Zíper card meta ([ziper-preview.ts](src/home/ziper-preview.ts)); `pointer-events: none`. Zíper card **Jogar** is full width on mobile.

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

- **Goal HUD** (`.ziper__goal`): unified score + meta + progress bar; fill **glows and sheens** more as score approaches `GOAL` (`--ziper-goal` 0–1). Stars badge removed from play UI (`stars()` still used in [history.ts](src/games/ziper/history.ts)).
- **Menu** clears the room adapter and resets hash to lobby (no `#`).
- **Convidar** (`data-act="invite"`) — co-op modal from play only (not lobby).
- **Zipadas** panel ([`foundStripHtml`](src/games/ziper/main.ts)): **`x / y`** count (top right) opens stats modal; found words grouped **only for lengths actually zipped**, longest sections first (`3 letras` … `Especial (10 letras)`), words alphabetical within a group.
- **Draft row** — empty slots only pad up to **`MIN_LEN` (3)** while building a word (no trailing slot after 3+ letters). Click **last** draft tile to undo. **Limpar** / **Zip** disabled when draft empty. Pool selection is draft-only (no `WG__tile--selected` on racks).
- **Co-op partner draft** (only when `roomCode` set): ghost `WG__tile` row under your draft; label shows **other player’s presence name** (not generic “Parceiro”).
- **Bar:** title **Zíper** centered via 3-column `ziper__bar` grid.
- **Embaralhar** reorders racks without re-running first-paint `motion-stagger`. Mobile pools ~**15px** wider rack width.
- Keyboard: Esc clear, Backspace, Space shuffle, Enter zip.

**Stats modal:**

- Progress header; sections by length + **Especial (10 letras)**.
- Lists **found** (strikethrough); **remaining** counts only unless **Mostrar palavras** / **Ocultar palavras** (`revealWords` debug flag).

**Persistence:** `saveProgress` when `playDate` is set (solo daily). Arcade solo does not write history. In a room, `persist()` uses `playDate ?? roomPuzzleDate` so co-op progress lands in the same `ziper-history-v1` bucket as the room’s puzzle date.

---

## Routing and deep links (refresh-safe)

Without a URL, play state lived only in memory (`screen = "menu"` on every load), so **F5 on the board returned to the lobby**.

**Implementation:** [route.ts](src/games/ziper/route.ts) + `boot()` in [main.ts](src/games/ziper/main.ts):

- Starting daily or arcade calls `writeRoute()` (usually `history.pushState`).
- **`hashchange`** re-applies route (browser back/forward between lobby and play).
- First load from a shared link uses `replaceState` once (`routeBoot`) so history is not polluted.

**Why hash, not `ziper/08-12-2025` in the path?** GitHub Pages has no SPA rewrite for arbitrary paths under `jogos/ziper/` — a path segment 404s on refresh. Hash routes work with `base: "./"` and static hosting. (Optional future: root `404.html` redirect trick for pretty paths.)

| Screen | URL (after `jogos/ziper/index.html`) |
|--------|--------------------------------------|
| Lobby | no hash (or `#/menu`) |
| Jogo do dia | `#/DD-MM-YYYY` e.g. `#/08-12-2025` (written in pt-BR order) |
| Um jogador (arcade) | `#/arcade` (alias `#/livre`) |

**Also accepted when parsing:** `#/YYYY-MM-DD`, `#/DD/MM/YYYY`.

Invalid or **future** daily dates (São Paulo “today”) show toast `futureDay` and return to lobby.

---

## Co-op (Supabase)

Solo **Jogo do dia** and **Um jogador** do not call Supabase unless the user opens **Convidar** and creates/joins a room.

### Co-op UI ([`coopModal`](src/games/ziper/main.ts))

- Header **Convidar** + **X** close (no footer back button). Fixed-height body; tab switches patch **pane only** (no modal re-enter animation).
- **Quem é você?** — `<select>` only: **nenê (diego)** / **mozin (anne)**. Stored in `localStorage` key `ziper-player` (`CoopIdentity`).
- Tabs: **Entrar em sala** | **Convidar** (`WG__tabs`). Join: room code + **Entrar na sala**. Create: **Criar sala** then share code; **Sair da sala** / copy code while connected.
- **Join** closes modal, merges room `found_words` with local progress, may `beginPuzzle` if room `puzzle_date` ≠ current board; toast **Você entrou no jogo**. Host gets **{name} entrou no jogo** on presence join and modal auto-closes.

### Environment

Local: copy [`.env.example`](.env.example) → `.env` (gitignored). Required vars:

| Variable | Notes |
|----------|--------|
| `VITE_SUPABASE_URL` | Project URL from Supabase dashboard. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Preferred name in CI/README. |
| `VITE_SUPABASE_ANON_KEY` | Alias accepted in [config.ts](src/games/ziper/config.ts). |

Typo trap: names must be `VITE_…` (not e.g. `VITA_…`). Wrong or missing vars → toast `missingConfig`; generic failure → `roomError`.

**GitHub Pages:** [.github/workflows/pages.yml](.github/workflows/pages.yml) injects `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` at build time — set both as **repository secrets** or co-op bundles ship without config.

### Database setup (mandatory for “Criar sala”)

1. Supabase → **SQL Editor** → run entire [supabase/rooms.sql](supabase/rooms.sql).

Table `rooms`: `code` (PK), `puzzle_date`, `found_words` (text array), `updated_at`.

2. **RLS** policy `"anon all rooms"` allows all operations for `anon` and `authenticated` (demo-friendly; tighten before any production launch).

3. **GRANTs** on `public.rooms` for `anon` and `authenticated` — **required**. RLS alone is not enough; without GRANTs, PostgREST returns **42501 permission denied** even when the table exists.

```sql
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.rooms to anon, authenticated;
```

4. **Realtime:** enable replication on `public.rooms` (Dashboard **Database → Publications** / Realtime, or):

```sql
alter publication supabase_realtime add table rooms;
```

Needed for live `found_words` updates, presence, and draft broadcast. Subscribe failure (`CHANNEL_ERROR` / `TIMED_OUT`) surfaces as generic `roomError`.

### Runtime behavior

- **Create room:** `randomCode()` (6 chars); insert with `puzzle_date` = `playDate` ?? São Paulo today; seeds `found_words` from local `found` when creating.
- **Join:** load room row; merge local + remote `found_words` (union), write merged list back via `notifyFound`; align board to room `puzzle_date` when needed.
- **Player id:** `sessionStorage` `ziper-id` (presence key); display name from [`presenceName`](src/games/ziper/coop-players.ts).
- **Sync:** `notifyFound` merges into DB; `postgres_changes` updates partner `found` + **toast** per new word; `notifyDraft` ~120 ms broadcast; **`celebrate`** broadcast on 5+ letter zip (partner shows win image; zipper already saw image locally).
- **Local history in co-op:** `persist()` uses `playDate ?? roomPuzzleDate` so daily cache (`ziper-history-v1`) updates whenever `found` changes from zip or Realtime (not only solo daily).
- **Leave room / Menu:** `dropRoom()` → `adapter.disconnect()`, clear `roomCode` / `roomPuzzleDate`, remove partner-draft DOM.

### Win celebrations (5+ letter zips only)

- Constant `WIN_ZIP_MIN_LEN = 5` in [main.ts](src/games/ziper/main.ts).
- Images **must** be Vite-imported in [coop-players.ts](src/games/ziper/coop-players.ts) (do not rely on `../../win-images/` URL from the page path — breaks under `jogos/ziper/`).
- Success **Zip!** toast always runs on valid zip; win image is additive for 5+ letters (not gated on `prefers-reduced-motion` for toast).

### User-visible errors ([main.ts](src/games/ziper/main.ts) `coopError`)

| Error key | Cause | pt-BR toast |
|-----------|--------|-------------|
| `missingConfig` | No URL/key in env | `missingConfig` |
| `roomTableMissing` | `PGRST205` / table missing | Run `rooms.sql` |
| `roomPermissionDenied` | `42501` / permission denied | Run GRANT section of `rooms.sql` |
| `roomNotFound` | Join with bad code | `roomNotFound` |
| `roomError` | Realtime, network, other | Generic create/join failure |

DEV: Supabase errors also `console.warn("[ziper co-op]", code, msg)` in [supabase.ts](src/games/ziper/supabase.ts).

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
3. **Deep link / refresh:** start a daily game → URL shows `#/DD-MM-YYYY` → hard refresh stays on the board; **Menu** clears hash; browser **Back** returns to lobby.
4. Arcade → `#/arcade`; refresh stays in arcade mode.
5. Zip `mae`/`casa` when legal → canonical spelling in stats; toast success.
6. Zipadas **x / y** opens stats; **Mostrar palavras** reveals remaining (debug); grouped Zipadas under actions.
7. **Embaralhar** — tiles move/wiggle; pick letter — pop + tap; undo last draft by tapping last draft tile.
8. **Jogos anteriores** — blue/yellow/green/gray days; past unplayed days open.
9. Same daily board for same São Paulo date.
10. `/ui-kit.html` — demo toast / shuffle match product motion.
11. **Co-op** (two browsers, `.env` + `rooms.sql` + Realtime): **Convidar** → create/join; found words union sync + local history; partner ghost draft; 5+ letter zip → toast + win image on both clients.

---

## Deployment (GitHub Pages)

- Live site pattern: `https://<user>.github.io/<repo>/` (e.g. `dpw1.github.io/game/`).
- [.github/workflows/pages.yml](.github/workflows/pages.yml) on `main`/`master`: `npm ci` → `npm run build` → deploy `dist/`.
- Repository secrets: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (co-op in production builds).
- `base: "./"` — relative asset paths; game entry `jogos/ziper/index.html`.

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
9. **Supabase co-op:** after creating `rooms`, you still need **GRANT**s for `anon` — otherwise “Criar sala” fails with permission denied, not a missing-table message.
10. **Do not** commit `.env` (secrets); use `.env.example` + GitHub Actions secrets for Pages.
11. **Refresh on play** requires hash routing (or another static-hosting strategy) — in-memory `screen` alone always resets to lobby.
12. **Do not edit** `.cursor/plans/` unless the user asks.
13. **Toast exit:** keep `is-held` between `is-in` and `is-out`; never `replaceChildren` without `exitToast` ([toast.ts](src/ui/toast.ts)).
14. **Co-op win images:** import assets in `coop-players.ts`; copy sources to `win-images/` and `public/win-images/` for Pages.

---

## Extension ideas (not implemented)

- `sessionStorage` / IndexedDB cache for `words.json` after first fetch.
- Stricter Supabase RLS (per-room secrets, rate limits) instead of open `anon` policy.
- Pretty path URLs on Pages via `404.html` SPA fallback (`/jogos/ziper/08-12-2025` without hash).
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
    route["route.ts"]
    supa["supabase.ts"]
    eng["engine.ts"]
    worker["puzzle.worker.ts"]
    client["puzzle-client.ts"]
    uikit["ui-kit.css"]
    main --> client --> worker
    worker --> eng
    client --> eng
    words --> worker
    secrets --> worker
    main --> route
    main --> supa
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
| Play URL / refresh | [route.ts](src/games/ziper/route.ts), `boot()` / `applyRoute` in [main.ts](src/games/ziper/main.ts) |
| Co-op / Supabase | [supabase/rooms.sql](supabase/rooms.sql), [supabase.ts](src/games/ziper/supabase.ts), [config.ts](src/games/ziper/config.ts), env + Pages secrets |
| Co-op UI / players | [main.ts](src/games/ziper/main.ts) `coopModal`, `paintCoopTabs`, [coop-players.ts](src/games/ziper/coop-players.ts) |
| Win image / celebrate | [player-win.ts](src/ui/player-win.ts), `notifyCelebrate`, `WIN_ZIP_MIN_LEN` in [main.ts](src/games/ziper/main.ts) |
| Goal HUD | [main.ts](src/games/ziper/main.ts) `ziper__goal`, [app.css](src/styles/app.css) |
| Dictionary difficulty | `ICF_MAX` in [build_dictionary.py](scripts/build_dictionary.py) |
| Co-op copy / toasts | [pt-BR.ts](src/i18n/pt-BR.ts) `pickPlayer`, `partnerJoined`, `youJoined`, room errors, … |

When in doubt: minimal diffs, WG / ui-kit class names, `pt-BR` copy, `npx tsc --noEmit` after TS edits.