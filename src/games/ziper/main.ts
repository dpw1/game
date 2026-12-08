import "../../styles/app.css";
import { t } from "../../i18n/pt-BR";
import { localAdapter, type PresencePlayer, type SyncAdapter } from "./adapter";
import { hasSupabaseConfig, randomCode } from "./config";
import {
  COOP_PLAYERS,
  isCoopIdentity,
  presenceName,
  otherCoopIdentity,
  readStoredPlayer,
  writeStoredPlayer,
  type CoopIdentity,
} from "./coop-players";
import { connectRoom } from "./supabase";
import {
  GOAL,
  MAX_LEN,
  MIN_LEN,
  buildWordStats,
  createPuzzle,
  dailySeed,
  fold,
  lettersOf,
  nfc,
  saoPauloDate,
  scoreWord,
  shuffle,
  tryZip,
  type Puzzle,
} from "./engine";
import { getEntry, getHistory, saveProgress } from "./history";
import { buildPuzzle } from "./puzzle-client";
import { prefersReducedMotion, replayClass, snapshotTiles, shuffleFrom } from "../../ui/motion";
import { burstConfetti } from "../../ui/confetti";
import { playPlayerWin } from "../../ui/player-win";
import { showToast } from "../../ui/toast";
import { mountTutorial, resetTutorial, tutorialShellHtml } from "./tutorial";
import { readRoute, writeRoute, type ZiperRoute } from "./route";

type Screen = "menu" | "play";

const app = document.querySelector("#app")!;
document.body.classList.add("WG__theme-dark");

const WIN_ZIP_MIN_LEN = 5;

function storePlayer(id: CoopIdentity) {
  coopPlayer = id;
  writeStoredPlayer(id);
}

let screen: Screen = "menu";
let puzzle: Puzzle | null = null;
let found = new Set<string>();
let draft: { letter: string; pool: 0 | 1; index: number }[] = [];
let adapter: SyncAdapter = localAdapter();
let overlay: "rules" | "win" | "history" | "stats" | "loading" | "coop" | null = null;
let roomCode: string | null = null;
/** Daily date key for co-op progress in local history when playDate is unset (arcade). */
let roomPuzzleDate: string | null = null;
let coopPlayer: CoopIdentity = readStoredPlayer();
let coopTab: "join" | "create" = "join";
let joinCodeDraft = "";
let presence: PresencePlayer[] = [];
let partnerDraft: string[] = [];
let partnerName = "";
let revealWords = false;
let won = false;
let continued = false;
let winConfettiPlayed = false;
let dict: { words: string[]; secrets: string[] } | null = null;
let playDate: string | null = null;
let calCursor = monthFrom(saoPauloDate());
let staggerRacks = true;
let routeBoot = true;

function monthFrom(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  return { y, m };
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function weekdaySun0(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function formatPt(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function weekOf(today: string): string[] {
  const sun = addDays(today, -weekdaySun0(today));
  return Array.from({ length: 7 }, (_, i) => addDays(sun, i));
}

function monthLabel(y: number, m: number): string {
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function dictUrls() {
  const dataBase = new URL("../../data/pt-BR/", window.location.href);
  return {
    wordsUrl: new URL("words.json", dataBase).href,
    secretsUrl: new URL("secrets.json", dataBase).href,
  };
}

async function loadDict() {
  if (dict) return dict;
  const { wordsUrl, secretsUrl } = dictUrls();
  const [words, secrets] = await Promise.all([
    fetch(wordsUrl).then((r) => r.json()) as Promise<string[]>,
    fetch(secretsUrl).then((r) => r.json()) as Promise<string[]>,
  ]);
  dict = { words: words.map(nfc), secrets: secrets.map(nfc) };
  return dict;
}

function scoreTotal(): number {
  if (!puzzle) return 0;
  let s = 0;
  for (const w of found) {
    const n = lettersOf(w).length;
    s += Math.max(1, n - 2);
    if (nfc(w) === nfc(puzzle.secret) || fold(w) === fold(puzzle.secret)) s += 10;
  }
  return s;
}

function historyDateKey(): string | null {
  return playDate ?? roomPuzzleDate;
}

function persist() {
  const date = historyDateKey();
  if (!date || !puzzle) return;
  saveProgress(date, [...found], scoreTotal(), puzzle.secret);
}

function paint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

async function beginPuzzle(seed: number, date: string | null) {
  overlay = "loading";
  render();
  await paint();
  try {
    const { wordsUrl, secretsUrl } = dictUrls();
    try {
      puzzle = await buildPuzzle(seed, wordsUrl, secretsUrl);
    } catch {
      const data = await loadDict();
      puzzle = createPuzzle(seed, data.secrets, data.words);
    }
  } catch {
    overlay = null;
    render();
    showToast(t.roomError, "danger");
    return;
  }
  playDate = date;
  found = new Set(date ? (getEntry(date)?.found.map(nfc) ?? []) : []);
  draft = [];
  won = scoreTotal() >= GOAL;
  continued = won;
  overlay = null;
  screen = "play";
  staggerRacks = true;
  syncPlayRoute();
  render();
}

function syncPlayRoute() {
  if (screen !== "play") return;
  const route: ZiperRoute = playDate ? { kind: "daily", date: playDate } : { kind: "arcade" };
  writeRoute(route, routeBoot);
}

function syncMenuRoute() {
  writeRoute({ kind: "menu" }, routeBoot);
}

async function applyRoute(route: ZiperRoute) {
  if (route.kind === "menu") {
    if (screen === "play") dropRoom();
    screen = "menu";
    overlay = null;
    render();
    return;
  }
  if (route.kind === "arcade") {
    if (screen === "play" && !playDate && puzzle) {
      render();
      return;
    }
    await startArcade();
    return;
  }
  const today = saoPauloDate();
  if (route.date > today) {
    showToast(t.futureDay, "danger");
    syncMenuRoute();
    screen = "menu";
    overlay = null;
    render();
    return;
  }
  if (screen === "play" && playDate === route.date && puzzle) {
    render();
    return;
  }
  await startDaily(route.date);
}

async function startDaily(date: string) {
  const today = saoPauloDate();
  if (date > today) return;
  await beginPuzzle(dailySeed(date), date);
}

async function startArcade() {
  await beginPuzzle(crypto.getRandomValues(new Uint32Array(1))[0]!, null);
}

function unifyFound(words: string[]) {
  const incoming = words.map(nfc);
  let changed = false;
  for (const w of incoming) {
    if (!found.has(w)) {
      found.add(w);
      changed = true;
    }
  }
  return { changed, extras: [...found].filter((w) => !incoming.includes(w)) };
}

function remoteHandlers() {
  return {
    onFound(words: string[]) {
      const before = new Set(found);
      const { changed, extras } = unifyFound(words);
      if (changed) {
        const added = [...found].filter((w) => !before.has(w));
        if (roomCode && puzzle) {
          for (const w of added) {
            showToast(t.wordAdded.replace("{n}", String(scoreWord(w, puzzle.secret))), "success");
          }
        }
        checkWin();
        if (screen === "play") render();
      }
      if (changed || extras.length) persist();
      if (extras.length) adapter.notifyFound("", [...found]);
    },
    onDraft(letters: string[], from: string) {
      partnerDraft = letters;
      partnerName = from;
      paintPartnerDraft();
    },
    onCelebrate(player: CoopIdentity, _points: number) {
      playPlayerWin(player);
    },
    onPresence(players: PresencePlayer[]) {
      const prevIds = new Set(presence.map((p) => p.id));
      const hadPeers = presence.length > 0;
      presence = players;
      paintPresence();
      if (overlay === "coop" && roomCode && coopTab === "create") paintCoopTabs();
      if (!roomCode || !hadPeers) return;
      const myId = sessionStorage.getItem("ziper-id");
      const newcomers = players.filter((p) => p.id !== myId && !prevIds.has(p.id));
      if (!newcomers.length) return;
      const name = newcomers[0]?.name || t.partner;
      showToast(t.partnerJoined.replace("{name}", name), "success");
      if (overlay === "coop") {
        overlay = null;
        render();
      }
    },
    onError(message: string) {
      showToast(coopError(message), "danger");
    },
  };
}

function coopError(key: string) {
  if (key === "missingConfig") return t.missingConfig;
  if (key === "roomNotFound") return t.roomNotFound;
  if (key === "roomTableMissing") return t.roomTableMissing;
  if (key === "roomPermissionDenied") return t.roomPermissionMissing;
  return t.roomError;
}

function dropRoom() {
  adapter.disconnect();
  adapter = localAdapter();
  roomCode = null;
  roomPuzzleDate = null;
  app.querySelector("[data-partner-draft]")?.remove();
  presence = [];
  partnerDraft = [];
  partnerName = "";
}

function ghostEmptyTile() {
  return `<span class="WG__tile WG__tile--empty ziper__ghost-tile">·</span>`;
}

function partnerDraftMarkup() {
  const active = partnerDraft.length > 0;
  const tiles = active
    ? partnerDraft
        .map((ch, i) => {
          const pop = i === partnerDraft.length - 1 ? " motion-pop" : "";
          return `<span class="WG__tile WG__tile--interactive motion-press ziper__ghost-tile${pop}">${escapeHtml(ch)}</span>`;
        })
        .join("") + Array.from({ length: minWordPadCount(partnerDraft.length) }, ghostEmptyTile).join("")
    : Array.from({ length: MIN_LEN }, ghostEmptyTile).join("");
  const who = partnerName || otherPlayerName() || t.partner;
  const label = escapeHtml(who);
  return `<p class="ziper__partner-draft__label${active ? "" : " is-idle"}">${label}</p>
    <div class="ziper__partner-draft__row">${tiles}</div>`;
}

function paintPartnerDraft() {
  const el = app.querySelector("[data-partner-draft]");
  if (!el || !roomCode) return;
  el.innerHTML = partnerDraftMarkup();
}

function hasCoopPartner(): boolean {
  const myId = sessionStorage.getItem("ziper-id");
  return presence.some((p) => p.id !== myId);
}

function otherPlayerName(): string {
  const myId = sessionStorage.getItem("ziper-id");
  const other = presence.find((p) => p.id !== myId);
  return other?.name ?? "";
}

function paintPresence() {
  const names = app.querySelector("[data-presence]");
  if (names) names.textContent = presence.map((p) => p.name).join(" · ") || "—";
  paintPartnerDraft();
}

function foundStripHtml() {
  const byLength = new Map<number, string[]>();
  for (const w of found) {
    const len = lettersOf(w).length;
    const row = byLength.get(len) ?? [];
    row.push(w);
    byLength.set(len, row);
  }
  const lengths = [...byLength.keys()].sort((a, b) => b - a);
  const chips = lengths.length
    ? lengths
        .map((len) => {
          const title = len === MAX_LEN ? t.secretWord : t.wordsByLength.replace("{n}", String(len));
          const words = byLength.get(len)!.sort((a, b) => a.localeCompare(b, "pt-BR"));
          return `<section class="ziper__found-group">
        <h4 class="ziper__found-group-title">${escapeHtml(title)}</h4>
        <ul class="ziper__found-list">${words.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
      </section>`;
        })
        .join("")
    : `<p class="ziper__found-empty">${t.foundEmpty}</p>`;
  const stats = puzzle ? buildWordStats(puzzle.legal, found, puzzle.legalSet) : { zipped: found.size, total: 0 };
  return `<section class="ziper__found" aria-label="${t.foundTitle}">
    <div class="ziper__found-head">
      <h3 class="ziper__found-title">${t.foundTitle}</h3>
      <button type="button" class="ziper__found-count motion-press" data-act="stats" aria-label="${t.wordList}">${stats.zipped} / ${stats.total}</button>
    </div>
    ${chips}
  </section>`;
}

async function createCoop() {
  const name = presenceName(coopPlayer);
  if (!hasSupabaseConfig()) {
    showToast(t.missingConfig, "danger");
    return;
  }
  const date = playDate ?? saoPauloDate();
  roomPuzzleDate = date;
  overlay = "loading";
  render();
  try {
    adapter.disconnect();
    const joined = await connectRoom(
      { code: randomCode(), create: true, puzzleDate: date, name, foundWords: [...found] },
      remoteHandlers(),
    );
    adapter = joined.adapter;
    roomCode = joined.code;
    roomPuzzleDate = joined.puzzleDate;
    persist();
    coopTab = "create";
    overlay = "coop";
    render();
  } catch (err) {
    roomPuzzleDate = null;
    overlay = "coop";
    render();
    showToast(coopError((err as Error).message), "danger");
  }
}

async function joinCoop(codeRaw: string) {
  const name = presenceName(coopPlayer);
  const code = codeRaw.trim().toUpperCase();
  if (!code) return;
  if (!hasSupabaseConfig()) {
    showToast(t.missingConfig, "danger");
    return;
  }
  const date = playDate ?? saoPauloDate();
  roomPuzzleDate = date;
  overlay = "loading";
  render();
  try {
    adapter.disconnect();
    const joined = await connectRoom({ code, create: false, puzzleDate: date, name }, remoteHandlers());
    adapter = joined.adapter;
    roomCode = joined.code;
    roomPuzzleDate = joined.puzzleDate;
    joinCodeDraft = "";
    const roomDate = joined.puzzleDate;
    const sameBoard = Boolean(roomDate) && playDate === roomDate;
    const localWords = sameBoard ? [...found] : [];
    if (roomDate && !sameBoard) {
      await beginPuzzle(dailySeed(roomDate), roomDate);
    }
    unifyFound([...localWords, ...joined.foundWords, ...found]);
    adapter.notifyFound("", [...found]);
    persist();
    overlay = null;
    render();
    showToast(t.youJoined, "success");
  } catch (err) {
    roomPuzzleDate = null;
    overlay = "coop";
    coopTab = "join";
    render();
    showToast(coopError((err as Error).message), "danger");
  }
}

function coopCreatePane() {
  if (roomCode) {
    const waiting = !hasCoopPartner();
    const partnerLabel = escapeHtml(presenceName(otherCoopIdentity(coopPlayer)));
    const waitHtml = waiting
      ? `<div class="ziper__coop-wait ziper__loading WG__mt-4">
          <div class="WG__spinner" aria-hidden="true"></div>
          <p class="WG__text-muted">${t.waitingForPartner.replace("{name}", partnerLabel)}</p>
        </div>`
      : `<p class="WG__text-muted WG__mt-3">${t.inRoom}: <span data-presence>${presence.map((p) => escapeHtml(p.name)).join(" · ") || "—"}</span></p>`;
    return `<p class="WG__text-muted">${t.yourCode}</p>
      <p class="ziper__room-code">${escapeHtml(roomCode)}</p>
      <div class="WG__cluster WG__mt-4" style="justify-content:center">
        <button type="button" class="WG__btn WG__btn--primary" data-act="copy-code">${t.copyCode}</button>
      </div>
      ${waitHtml}`;
  }
  return `<p class="WG__text-muted">${t.coopHint}</p>
    <div class="WG__cluster WG__mt-4" style="justify-content:center">
      <button type="button" class="WG__btn WG__btn--primary" data-act="coop-create">${t.createRoom}</button>
    </div>`;
}

function coopJoinPane() {
  return `<p class="WG__text-muted">${t.joinHint}</p>
    <label class="WG__text-muted" style="display:block;margin-top:1rem">${t.roomCode}</label>
    <input class="WG__input" data-join-code maxlength="8" value="${escapeHtml(joinCodeDraft)}" autocomplete="off" style="text-transform:uppercase" />
    <div class="WG__cluster WG__mt-4" style="justify-content:center">
      <button type="button" class="WG__btn WG__btn--primary" data-act="coop-join">${t.joinRoom}</button>
    </div>`;
}

function coopPaneHtml() {
  return coopTab === "join" ? coopJoinPane() : coopCreatePane();
}

function coopModal() {
  const joinOn = coopTab === "join";
  return `
    <div class="ziper__overlay motion-overlay-in" data-act="close-overlay">
      <div class="WG__modal motion-modal-in ziper__coop-modal" data-stop>
        <div class="WG__modal__header ziper__modal-head">
          <h4 class="WG__h4">${t.inviteLove}</h4>
          <button type="button" class="WG__btn WG__btn--ghost WG__btn--icon WG__btn--sm motion-press" data-act="close-overlay" aria-label="${t.close}">${iconModalClose()}</button>
        </div>
        <div class="WG__modal__body">
          <label class="WG__text-muted">${t.pickPlayer}</label>
          <select class="WG__select" data-player>
            ${COOP_PLAYERS.map(
              (p) =>
                `<option value="${p.id}"${p.id === coopPlayer ? " selected" : ""}>${escapeHtml(p.label)}</option>`,
            ).join("")}
          </select>
          <div class="WG__tabs ziper__invite-tabs" role="tablist">
            <button type="button" role="tab" class="WG__tabs__item${joinOn ? " WG__tabs__item--active" : ""}" data-act="coop-tab-join" aria-selected="${joinOn}">${t.joinRoomTab}</button>
            <button type="button" role="tab" class="WG__tabs__item${!joinOn ? " WG__tabs__item--active" : ""}" data-act="coop-tab-create" aria-selected="${!joinOn}">${t.inviteLove}</button>
          </div>
          <div class="ziper__invite-pane" data-coop-pane>${coopPaneHtml()}</div>
        </div>
      </div>
    </div>`;
}

function paintCoopTabs() {
  const pane = app.querySelector("[data-coop-pane]");
  if (!pane) {
    render();
    return;
  }
  const joinOn = coopTab === "join";
  app.querySelectorAll("[data-act='coop-tab-join'], [data-act='coop-tab-create']").forEach((el) => {
    const on = (el as HTMLElement).dataset.act === (joinOn ? "coop-tab-join" : "coop-tab-create");
    el.classList.toggle("WG__tabs__item--active", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
  });
  pane.innerHTML = coopPaneHtml();
  bindCoop();
  bindCoopPaneActs();
}

function bindCoop() {
  const playerEl = app.querySelector<HTMLSelectElement>("[data-player]");
  playerEl?.addEventListener("change", () => {
    const next = playerEl.value;
    if (isCoopIdentity(next)) storePlayer(next);
  });
  const codeEl = app.querySelector<HTMLInputElement>("[data-join-code]");
  codeEl?.addEventListener("input", () => {
    joinCodeDraft = codeEl.value;
  });
  codeEl?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      void joinCoop(codeEl.value);
    }
  });
}

function bindCoopPaneActs() {
  const pane = app.querySelector("[data-coop-pane]");
  if (!pane) return;
  pane.querySelectorAll("[data-act]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const act = (el as HTMLElement).dataset.act;
      if (act === "coop-create") void createCoop();
      if (act === "coop-join") {
        const code = app.querySelector<HTMLInputElement>("[data-join-code]")?.value ?? "";
        void joinCoop(code);
      }
      if (act === "copy-code" && roomCode) {
        void navigator.clipboard.writeText(roomCode);
        showToast(t.copied, "success");
      }
    });
  });
}

function checkWin() {
  if (!won && scoreTotal() >= GOAL) {
    won = true;
    overlay = "win";
    winConfettiPlayed = false;
  }
}

function scheduleWinConfetti() {
  if (overlay !== "win" || continued || winConfettiPlayed) return;
  const modal = app.querySelector<HTMLElement>("[data-win-celebration] .WG__modal.motion-modal-in");
  if (!modal) return;

  const run = () => {
    if (winConfettiPlayed) return;
    winConfettiPlayed = true;
    burstConfetti();
  };

  modal.addEventListener(
    "animationend",
    (ev) => {
      if (ev.target === modal) run();
    },
    { once: true },
  );
  window.setTimeout(run, 450);
}

function disabledPool(): 0 | 1 | null {
  if (!draft.length) return null;
  return draft[draft.length - 1].pool;
}

function refreshPoolChrome() {
  const locked = disabledPool();
  app.querySelectorAll(".ziper__pool").forEach((el, i) => {
    el.classList.toggle("ziper__pool--disabled", locked === i);
  });
}

function minWordPadCount(len: number) {
  return len >= MIN_LEN ? 0 : MIN_LEN - len;
}

function emptyCount() {
  return minWordPadCount(draft.length);
}

function draftMarkup(popLast: boolean) {
  const letters = draft
    .map((d, i) => {
      const last = i === draft.length - 1;
      const pop = last && popLast ? " motion-pop" : "";
      if (last) {
        return `<button type="button" class="WG__tile WG__tile--selected${pop}" data-act="draft-undo">${d.letter}</button>`;
      }
      return `<span class="WG__tile WG__tile--selected">${d.letter}</span>`;
    })
    .join("");
  const empties = Array.from({ length: emptyCount() }, () => `<span class="WG__tile WG__tile--empty">·</span>`).join("");
  return letters + empties;
}

function paintDraft(popLast = false) {
  const row = app.querySelector(".ziper__draft");
  if (!row) return;
  row.innerHTML = draftMarkup(popLast);
  row.querySelector("[data-act=draft-undo]")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    undoLastDraft();
  });
}

function syncActions() {
  const clearBtn = app.querySelector<HTMLButtonElement>('[data-act="clear"]');
  const zipBtn = app.querySelector<HTMLButtonElement>('[data-act="zip"]');
  if (clearBtn) clearBtn.disabled = draft.length === 0;
  if (zipBtn) zipBtn.disabled = draft.length === 0;
}

function undoLastDraft() {
  if (!draft.length) return;
  draft.pop();
  adapter.notifyDraft(draft.map((d) => d.letter));
  paintDraft(false);
  refreshPoolChrome();
  syncActions();
}

function clickTile(pool: 0 | 1, index: number) {
  if (!puzzle || overlay) return;
  const locked = disabledPool();
  if (locked === pool) return;
  const letter = pool === 0 ? puzzle.poolA[index] : puzzle.poolB[index];
  draft.push({ letter, pool, index });
  adapter.notifyDraft(draft.map((d) => d.letter));
  const origin = app.querySelector<HTMLElement>(`[data-pool="${pool}"][data-index="${index}"]`);
  paintDraft(true);
  if (origin) replayClass(origin, "motion-tap");
  refreshPoolChrome();
  syncActions();
}

function clearDraft() {
  if (!draft.length) return;
  draft = [];
  adapter.notifyDraft([]);
  paintDraft(false);
  refreshPoolChrome();
  syncActions();
}

function backspace() {
  undoLastDraft();
}

function shufflePool(letters: string[], ids: string[], rng: () => number) {
  const order = shuffle(
    letters.map((_, i) => i),
    rng,
  );
  return {
    letters: order.map((i) => letters[i]!),
    ids: order.map((i) => ids[i]!),
  };
}

function applyPoolOrder(pool: 0 | 1, ids: string[]) {
  const rack = app.querySelectorAll(".ziper__pool .WG__rack")[pool];
  if (!rack) return false;
  const map = new Map(
    [...rack.querySelectorAll<HTMLElement>("[data-id]")].map((el) => [el.dataset.id ?? "", el]),
  );
  ids.forEach((id, i) => {
    const el = map.get(id);
    if (!el) return;
    el.dataset.index = String(i);
    rack.appendChild(el);
  });
  return true;
}

function doShuffle() {
  if (!puzzle) return;
  const previous = snapshotTiles(app);
  const rng = () => Math.random();
  const a = shufflePool(puzzle.poolA, puzzle.poolAIds, rng);
  const b = shufflePool(puzzle.poolB, puzzle.poolBIds, rng);
  puzzle = { ...puzzle, poolA: a.letters, poolAIds: a.ids, poolB: b.letters, poolBIds: b.ids };
  draft = [];
  adapter.notifyDraft([]);
  paintDraft(false);
  syncActions();
  const ok = applyPoolOrder(0, puzzle.poolAIds) && applyPoolOrder(1, puzzle.poolBIds);
  if (!ok) {
    render();
    shuffleFrom(previous, app);
    return;
  }
  refreshPoolChrome();
  shuffleFrom(previous, app);
}

function zip() {
  if (!puzzle || !draft.length) return;
  const result = tryZip(
    draft.map((d) => d.letter),
    puzzle,
    found,
  );
  if (!result.ok) {
    showToast(t[result.reason], "danger");
    const row = app.querySelector(".ziper__draft");
    if (row) replayClass(row, "motion-shake");
    return;
  }
  found.add(result.word);
  draft = [];
  adapter.notifyDraft([]);
  adapter.notifyFound(result.word, [...found]);
  persist();
  showToast(t.wordAdded.replace("{n}", String(result.points)), "success");
  if (lettersOf(result.word).length >= WIN_ZIP_MIN_LEN) {
    playPlayerWin(coopPlayer);
    if (roomCode) adapter.notifyCelebrate(coopPlayer, result.points);
  }
  checkWin();
  render();
  app.querySelector(".WG__score__value")?.classList.add("motion-bump");
  app.querySelector(".ziper__found-count")?.classList.add("motion-pop");
}

function onKey(e: KeyboardEvent) {
  if (screen !== "play" || overlay) return;
  if (e.key === "Escape") {
    e.preventDefault();
    clearDraft();
  } else if (e.key === "Backspace") {
    e.preventDefault();
    backspace();
  } else if (e.key === " ") {
    e.preventDefault();
    doShuffle();
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (draft.length) zip();
  }
}

window.addEventListener("keydown", onKey);

function tileButton(letter: string, pool: 0 | 1, index: number, id: string) {
  return `<button type="button" class="WG__tile WG__tile--interactive motion-press" data-pool="${pool}" data-index="${index}" data-letter="${letter}" data-id="${id}">${letter}</button>`;
}

function iconClear() {
  return `<svg class="WG__btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>`;
}

function iconShuffle() {
  return `<svg class="WG__btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg>`;
}

function iconModalClose() {
  return `<svg class="WG__btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
}

function renderMenu() {
  const today = saoPauloDate();
  const week = weekOf(today);
  const hist = getHistory();
  app.innerHTML = `
    <main class="ziper WG__container">
      <div class="ziper__bar">
        <a class="WG__btn WG__btn--ghost WG__btn--sm" href="../../index.html">${t.back}</a>
        <h1 class="WG__h2 WG__text-gradient">${t.ziperName}</h1>
        <button type="button" class="WG__btn WG__btn--link" data-act="rules">${t.rules}</button>
      </div>
      <div class="lobby">
        <div class="WG__card">
          <div class="lobby__daily-head">
            <div>
              <h2 class="WG__card__title">${t.dailyGame}</h2>
              <p class="WG__card__meta">${formatPt(today)}</p>
            </div>
            <button type="button" class="WG__btn WG__btn--primary motion-press" data-act="daily">${t.play}</button>
          </div>
          <div class="lobby__week">
            ${week
              .map((iso, i) => {
                const status = dayStatus(iso, today, hist);
                const isToday = iso === today;
                const dayNum = iso.slice(8);
                const cls = `lobby__day lobby__day--${status}${isToday ? " lobby__day--today" : ""}`;
                return `<button type="button" class="${cls}" data-act="day" data-date="${iso}" ${status === "future" ? "disabled" : ""}>
                  <span>${t.weekdays[i]}</span><b>${Number(dayNum)}</b>
                </button>`;
              })
              .join("")}
          </div>
          <button type="button" class="WG__btn WG__btn--primary WG__btn--block motion-press" data-act="history">${t.previousGames}</button>
        </div>
        <div class="WG__card">
          <div class="lobby__daily-head">
            <div>
              <h2 class="WG__card__title">${t.singlePlayer}</h2>
              <p class="WG__card__meta">${t.singlePlayerHint}</p>
            </div>
            <button type="button" class="WG__btn WG__btn--soft motion-press" data-act="arcade">${t.play}</button>
          </div>
        </div>
      </div>
      ${overlay === "rules" ? rulesModal() : ""}
      ${overlay === "history" ? historyModal() : ""}
      ${overlay === "loading" ? loadingModal() : ""}
    </main>
  `;
  bindActs();
  bindTutorial();
}

function dayStatus(iso: string, today: string, hist: ReturnType<typeof getHistory>): "future" | "open" | "started" | "done" {
  if (iso > today) return "future";
  const entry = hist[iso];
  if (!entry) return "open";
  if (entry.score >= GOAL) return "done";
  return "started";
}

function calendarCellsHtml() {
  const hist = getHistory();
  const today = saoPauloDate();
  const { y, m } = calCursor;
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: string[] = t.weekdays.map((w) => `<span class="lobby__cal-dow">${w}</span>`);
  for (let i = 0; i < firstDow; i++) cells.push(`<span class="lobby__cal-cell lobby__cal-cell--empty"></span>`);
  for (let d = 1; d <= daysIn; d++) {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const status = dayStatus(iso, today, hist);
    const cls = `lobby__cal-cell lobby__cal-cell--${status}`;
    cells.push(
      status === "future"
        ? `<span class="${cls}">${d}</span>`
        : `<button type="button" class="${cls}" data-act="day" data-date="${iso}">${d}</button>`,
    );
  }
  return cells.join("");
}

function bindCalendarDays(root: ParentNode = app) {
  root.querySelectorAll<HTMLElement>("[data-act=day]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const date = el.dataset.date;
      if (!date) return;
      overlay = null;
      void startDaily(date);
    });
  });
}

function refreshCalendarMonth() {
  const label = app.querySelector(".lobby__cal-nav strong");
  const grid = app.querySelector(".lobby__cal-grid");
  if (!label || !grid) {
    overlay = "history";
    render();
    return;
  }
  label.textContent = monthLabel(calCursor.y, calCursor.m);
  grid.innerHTML = calendarCellsHtml();
  bindCalendarDays(grid);
}

function historyModal() {
  const { y, m } = calCursor;
  return `
    <div class="ziper__overlay motion-overlay-in" data-act="close-overlay">
      <div class="WG__modal motion-modal-in" data-stop style="max-width:22rem;width:100%">
        <div class="WG__modal__header"><h4 class="WG__h4">${t.previousGames}</h4></div>
        <div class="WG__modal__body">
          <div class="lobby__cal-nav">
            <button type="button" class="WG__btn WG__btn--ghost WG__btn--sm" data-act="cal-prev">‹</button>
            <strong>${monthLabel(y, m)}</strong>
            <button type="button" class="WG__btn WG__btn--ghost WG__btn--sm" data-act="cal-next">›</button>
          </div>
          <div class="lobby__cal-grid">
            ${calendarCellsHtml()}
          </div>
          <ul class="lobby__cal-legend">
            <li><i class="lobby__cal-cell--open"></i>${t.calOpen}</li>
            <li><i class="lobby__cal-cell--started"></i>${t.calStarted}</li>
            <li><i class="lobby__cal-cell--done"></i>${t.calDone}</li>
            <li><i class="lobby__cal-cell--future"></i>${t.calFuture}</li>
          </ul>
        </div>
        <div class="WG__modal__footer">
          <button type="button" class="WG__btn WG__btn--ghost" data-act="close-overlay">${t.back}</button>
        </div>
      </div>
    </div>`;
}

function dismissOverlay() {
  const wrap = app.querySelector<HTMLElement>(".ziper__overlay");
  if (!wrap) {
    overlay = null;
    render();
    return;
  }
  if (wrap.classList.contains("is-leaving")) return;
  wrap.classList.add("is-leaving");
  const onEnd = (ev: AnimationEvent) => {
    if (ev.target !== wrap) return;
    wrap.removeEventListener("animationend", onEnd);
    overlay = null;
    render();
  };
  wrap.addEventListener("animationend", onEnd);
}

function loadingModal() {
  return `
    <div class="ziper__overlay motion-overlay-in">
      <div class="WG__modal motion-modal-in">
        <div class="ziper__loading">
          <div class="WG__spinner" aria-hidden="true"></div>
          <p class="WG__text">${t.loading}</p>
        </div>
      </div>
    </div>`;
}

function rulesModal() {
  return tutorialShellHtml();
}

function bindTutorial() {
  if (overlay !== "rules") return;
  mountTutorial(app, dismissOverlay);
}

function renderPlay() {
  if (!puzzle) return;
  const board = puzzle;
  const total = scoreTotal();
  const pct = Math.min(100, (total / GOAL) * 100);
  const locked = disabledPool();
  const wordStats = buildWordStats(board.legal, found, board.legalSet);
  const rackMotion = staggerRacks ? " motion-stagger" : "";
  const noDraft = draft.length === 0;
  app.innerHTML = `
    <main class="ziper WG__container${staggerRacks ? " motion-enter" : ""}">
      <div class="ziper__bar">
        <button type="button" class="WG__btn WG__btn--ghost WG__btn--sm motion-press" data-act="leave">${t.menu}</button>
        <h1 class="WG__h3 WG__text-gradient">${t.ziperName}</h1>
        <div class="ziper__bar-end">
          <button type="button" class="WG__btn WG__btn--soft WG__btn--sm motion-press" data-act="invite">${t.inviteLove}</button>
        </div>
      </div>
      <div class="ziper__board">
        <div class="ziper__goal" style="--WG__value:${pct}%;--ziper-goal:${Math.min(1, total / GOAL)}">
          <div class="ziper__goal-meta">
            <span class="ziper__goal-score"><span class="WG__score__value">${total}</span> ${t.score}</span>
            <span class="ziper__goal-cap">${t.goal} ${GOAL}</span>
          </div>
          <div class="ziper__goal-track" role="progressbar" aria-valuemin="0" aria-valuemax="${GOAL}" aria-valuenow="${total}">
            <div class="ziper__goal-fill"></div>
            <div class="ziper__goal-sheen" aria-hidden="true"></div>
          </div>
        </div>
        <div class="ziper__draft">${draftMarkup(false)}</div>
        ${
          roomCode
            ? `<div class="ziper__partner-draft" data-partner-draft aria-live="polite">${partnerDraftMarkup()}</div>`
            : ""
        }
        <div class="ziper__pools">
          <div class="ziper__pool${locked === 0 ? " ziper__pool--disabled" : ""}">
            <div class="WG__rack WG__rack--trio${rackMotion}">${board.poolA.map((ch, i) => tileButton(ch, 0, i, board.poolAIds[i]!)).join("")}</div>
          </div>
          <div class="ziper__pool${locked === 1 ? " ziper__pool--disabled" : ""}">
            <div class="WG__rack WG__rack--trio${rackMotion}">${board.poolB.map((ch, i) => tileButton(ch, 1, i, board.poolBIds[i]!)).join("")}</div>
          </div>
        </div>
        <div class="ziper__actions">
          <button type="button" class="WG__btn motion-press" data-act="clear"${noDraft ? " disabled" : ""}>${iconClear()}${t.clear}</button>
          <button type="button" class="WG__btn motion-press" data-act="shuffle">${iconShuffle()}${t.shuffle}</button>
          <button type="button" class="WG__btn WG__btn--success motion-press" data-act="zip"${noDraft ? " disabled" : ""}>${t.zip}</button>
        </div>
        ${foundStripHtml()}
      </div>
      ${overlay === "win" && !continued ? winModal(total) : ""}
      ${overlay === "loading" ? loadingModal() : ""}
      ${overlay === "rules" ? rulesModal() : ""}
      ${overlay === "stats" ? statsModal(wordStats) : ""}
      ${overlay === "coop" ? coopModal() : ""}
    </main>
  `;
  app.querySelectorAll("[data-pool]").forEach((el) => {
    el.addEventListener("click", () => {
      clickTile(Number((el as HTMLElement).dataset.pool) as 0 | 1, Number((el as HTMLElement).dataset.index));
    });
  });
  bindActs();
  bindTutorial();
  bindCoop();
  bindCoopPaneActs();
  staggerRacks = false;
  scheduleWinConfetti();
}

function statsModal(stats: ReturnType<typeof buildWordStats>) {
  const head = t.wordsProgress
    .replace("{z}", String(stats.zipped))
    .replace("{total}", String(stats.total));
  const sections = stats.byLength
    .filter((row) => row.remaining > 0 || row.found > 0)
    .map((row) => {
      const title =
        row.length === 10
          ? t.secretWord
          : t.wordsByLength.replace("{n}", String(row.length));
      const meta = t.wordsRemaining.replace("{n}", String(row.remaining));
      const foundList =
        row.wordsFound.length > 0
          ? `<ul class="stats-panel__list">${row.wordsFound.map((w) => `<li class="is-found">${escapeHtml(w)}</li>`).join("")}</ul>`
          : "";
      const remainingList =
        revealWords && row.wordsRemaining.length > 0
          ? `<ul class="stats-panel__list">${row.wordsRemaining.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>`
          : "";
      return `<section class="stats-panel__section">
        <h5>${escapeHtml(title)}</h5>
        <p class="stats-panel__meta">${meta}</p>
        ${foundList}
        ${remainingList}
      </section>`;
    })
    .join("");
  return `
    <div class="ziper__overlay motion-overlay-in" data-act="close-overlay">
      <div class="WG__modal motion-modal-in" data-stop style="max-width:24rem;width:100%">
        <div class="WG__modal__header"><h4 class="WG__h4">${escapeHtml(head)}</h4></div>
        <div class="WG__modal__body stats-panel">${sections}</div>
        <div class="WG__modal__footer">
          <button type="button" class="WG__btn WG__btn--ghost" data-act="reveal-words">${revealWords ? t.hideWords : t.showWords}</button>
          <button type="button" class="WG__btn WG__btn--primary" data-act="close-overlay">Ok</button>
        </div>
      </div>
    </div>`;
}

function winModal(total: number) {
  persist();
  return `
    <div class="ziper__overlay motion-overlay-in" data-win-celebration>
      <div class="WG__modal motion-modal-in">
        <div class="WG__modal__header"><h4 class="WG__h4">${t.winTitle}</h4></div>
        <div class="WG__modal__body WG__text-muted">${t.winBody.replace("{n}", String(total))}</div>
        <div class="WG__modal__footer">
          <button type="button" class="WG__btn WG__btn--ghost" data-act="leave">${t.menu}</button>
          <button type="button" class="WG__btn WG__btn--primary" data-act="continue">${t.continue}</button>
        </div>
      </div>
    </div>`;
}

function bindActs() {
  app.querySelectorAll("[data-stop]").forEach((el) => {
    el.addEventListener("click", (ev) => ev.stopPropagation());
  });
  app.querySelectorAll("[data-act]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      const node = el as HTMLElement;
      const act = node.dataset.act;
      const date = node.dataset.date;
      if (act === "close-overlay") {
        dismissOverlay();
        return;
      }
      if (act === "rules") {
        resetTutorial();
        overlay = "rules";
      }
      if (act === "history") overlay = "history";
      if (act === "stats") overlay = "stats";
      if (act === "invite") {
        overlay = "coop";
        if (roomCode) coopTab = "create";
      }
      if (act === "coop-tab-join") {
        coopTab = "join";
        paintCoopTabs();
        return;
      }
      if (act === "coop-tab-create") {
        coopTab = "create";
        paintCoopTabs();
        return;
      }
      if (act === "coop-create") {
        void createCoop();
        return;
      }
      if (act === "coop-join") {
        const code = app.querySelector<HTMLInputElement>("[data-join-code]")?.value ?? "";
        void joinCoop(code);
        return;
      }
      if (act === "copy-code" && roomCode) {
        void navigator.clipboard.writeText(roomCode);
        showToast(t.copied, "success");
        return;
      }
      if (act === "reveal-words") {
        revealWords = !revealWords;
        overlay = "stats";
      }
      if (act === "cal-prev") {
        calCursor = calCursor.m === 1 ? { y: calCursor.y - 1, m: 12 } : { y: calCursor.y, m: calCursor.m - 1 };
        refreshCalendarMonth();
        return;
      }
      if (act === "cal-next") {
        calCursor = calCursor.m === 12 ? { y: calCursor.y + 1, m: 1 } : { y: calCursor.y, m: calCursor.m + 1 };
        refreshCalendarMonth();
        return;
      }
      if (act === "daily") {
        void startDaily(saoPauloDate());
        return;
      }
      if (act === "day" && date) {
        overlay = null;
        void startDaily(date);
        return;
      }
      if (act === "arcade") {
        void startArcade();
        return;
      }
      if (act === "clear") {
        clearDraft();
        return;
      }
      if (act === "draft-undo") {
        undoLastDraft();
        return;
      }
      if (act === "shuffle") {
        doShuffle();
        return;
      }
      if (act === "zip") {
        zip();
        return;
      }
      if (act === "hint") showToast(t.hintSoon);
      if (act === "continue") {
        continued = true;
        dismissOverlay();
        return;
      }
      if (act === "leave") {
        dropRoom();
        screen = "menu";
        overlay = null;
        syncMenuRoute();
      }
      render();
    });
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function render() {
  if (screen === "menu") renderMenu();
  else renderPlay();
}

async function boot() {
  const route = readRoute();
  if (route.kind === "menu") {
    render();
  } else {
    await applyRoute(route);
  }
  routeBoot = false;
  window.addEventListener("hashchange", () => {
    void applyRoute(readRoute());
  });
}

void boot();

if (import.meta.env.DEV) {
  console.info("[joguinhos ziper]", {
    motion: prefersReducedMotion() ? "reduced (OS setting)" : "full",
    url: location.href,
  });
}

void warmDaily();

function warmDaily() {
  const { wordsUrl, secretsUrl } = dictUrls();
  void buildPuzzle(dailySeed(), wordsUrl, secretsUrl);
}
