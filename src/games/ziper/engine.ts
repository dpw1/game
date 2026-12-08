export const GOAL = 20;
export const SECRET_BONUS = 10;
export const MIN_LEN = 3;
export const MAX_LEN = 10;
export const SALT = "joguinhos-ziper-v1";

export function nfc(s: string): string {
  return s.normalize("NFC").toLocaleLowerCase("pt-BR");
}

/** Strip diacritics and map ç→c for tiles and matching. */
export function fold(s: string): string {
  return nfc(s)
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/ç/g, "c");
}

export function lettersOf(word: string): string[] {
  return [...fold(word)];
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function saoPauloDate(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function dailySeed(date = saoPauloDate()): number {
  return hashString(`${SALT}:${date}`);
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function letterSet(pool: string[]): Set<string> {
  return new Set(pool.map(fold));
}

function markScore(word: string): number {
  const nfd = nfc(word).normalize("NFD");
  let n = 0;
  for (const ch of nfd) {
    if (/\p{M}/u.test(ch)) n += 1;
    if (ch === "ç" || ch === "Ç") n += 1;
  }
  return n;
}

function preferCanonical(a: string, b: string): string {
  const da = markScore(a);
  const db = markScore(b);
  if (da !== db) return da > db ? a : b;
  return a.localeCompare(b, "pt-BR") <= 0 ? a : b;
}

export function canSpell(word: string, poolA: string[], poolB: string[]): boolean {
  const chars = lettersOf(word);
  if (chars.length < MIN_LEN || chars.length > MAX_LEN) return false;
  const sets = [letterSet(poolA), letterSet(poolB)];
  const tryStart = (start: number) => {
    for (let i = 0; i < chars.length; i++) {
      const p = (start + i) % 2;
      if (!sets[p].has(chars[i])) return false;
    }
    return true;
  };
  return tryStart(0) || tryStart(1);
}

export function scoreWord(word: string, secret: string): number {
  const n = lettersOf(word).length;
  const base = Math.max(1, n - 2);
  return nfc(word) === nfc(secret) ? base + SECRET_BONUS : base;
}

export function stars(score: number, foundSecret: boolean): number {
  let s = 0;
  if (score >= GOAL) s += 1;
  if (foundSecret) s += 1;
  if (score >= GOAL + 12) s += 1;
  return s;
}

export const MIN_LEGAL_WORDS = 12;

export type Puzzle = {
  seed: number;
  secret: string;
  poolA: string[];
  poolB: string[];
  poolAIds: string[];
  poolBIds: string[];
  legal: string[];
  legalSet: Set<string>;
  legalFold: Map<string, string>;
};

export type PuzzleDTO = {
  seed: number;
  secret: string;
  poolA: string[];
  poolB: string[];
  poolAIds: string[];
  poolBIds: string[];
  legal: string[];
};

function withTileIds(pool: string[], prefix: string, existing?: string[]): string[] {
  if (existing && existing.length === pool.length) return existing;
  return pool.map((_, i) => `${prefix}-${i}`);
}

export function puzzleToDTO(p: Puzzle): PuzzleDTO {
  return {
    seed: p.seed,
    secret: p.secret,
    poolA: p.poolA,
    poolB: p.poolB,
    poolAIds: p.poolAIds,
    poolBIds: p.poolBIds,
    legal: p.legal,
  };
}

export function puzzleFromDTO(dto: PuzzleDTO): Puzzle {
  const legalFold = new Map<string, string>();
  for (const w of dto.legal) legalFold.set(fold(w), w);
  return {
    seed: dto.seed,
    secret: dto.secret,
    poolA: dto.poolA,
    poolB: dto.poolB,
    poolAIds: withTileIds(dto.poolA, "a", dto.poolAIds),
    poolBIds: withTileIds(dto.poolB, "b", dto.poolBIds),
    legal: dto.legal,
    legalSet: new Set(dto.legal),
    legalFold,
  };
}

function splitPoolsFromSecret(secret: string) {
  const chars = lettersOf(secret);
  return {
    rawA: chars.filter((_, i) => i % 2 === 0),
    rawB: chars.filter((_, i) => i % 2 === 1),
  };
}

function mightFit(word: string, rawA: string[], rawB: string[]): boolean {
  const pool = letterSet([...rawA, ...rawB]);
  for (const ch of lettersOf(word)) {
    if (!pool.has(ch)) return false;
  }
  return true;
}

function uniquifyLegal(words: string[], secret: string): string[] {
  const byFold = new Map<string, string>();
  const secretNfc = nfc(secret);
  const secretFold = fold(secretNfc);
  for (const w of words) {
    const x = nfc(w);
    const key = fold(x);
    if (key === secretFold) {
      byFold.set(key, secretNfc);
      continue;
    }
    const prev = byFold.get(key);
    byFold.set(key, prev ? preferCanonical(prev, x) : x);
  }
  if (!byFold.has(secretFold)) byFold.set(secretFold, secretNfc);
  return [...byFold.values()];
}

export type PreparedWord = {
  word: string;
  letters: string;
  mask: number;
};

function letterBit(ch: string): number {
  const c = ch.charCodeAt(0) - 97;
  if (c < 0 || c > 25) return 0;
  return 1 << c;
}

export function maskOfLetters(chars: string[] | string): number {
  let m = 0;
  for (const ch of chars) m |= letterBit(ch);
  return m;
}

export function prepareDictionary(words: string[]): PreparedWord[] {
  const out: PreparedWord[] = [];
  for (const w of words) {
    const word = nfc(w);
    const letters = lettersOf(word).join("");
    const n = letters.length;
    if (n < MIN_LEN || n > MAX_LEN) continue;
    out.push({ word, letters, mask: maskOfLetters(letters) });
  }
  return out;
}

function canSpellLetters(letters: string, maskA: number, maskB: number): boolean {
  const n = letters.length;
  const tryStart = (start: number) => {
    for (let i = 0; i < n; i++) {
      const pool = (start + i) % 2 === 0 ? maskA : maskB;
      if ((pool & letterBit(letters[i]!)) === 0) return false;
    }
    return true;
  };
  return tryStart(0) || tryStart(1);
}

export function legalWordsPrepared(prepared: PreparedWord[], rawA: string[], rawB: string[]): string[] {
  const maskA = maskOfLetters(rawA);
  const maskB = maskOfLetters(rawB);
  const union = maskA | maskB;
  const out: string[] = [];
  for (const p of prepared) {
    if ((p.mask & ~union) !== 0) continue;
    if (canSpellLetters(p.letters, maskA, maskB)) out.push(p.word);
  }
  return out;
}

export function legalWordsForPools(
  dictionary: string[],
  rawA: string[],
  rawB: string[],
): string[] {
  return legalWordsPrepared(prepareDictionary(dictionary), rawA, rawB);
}

function finishPuzzle(
  seed: number,
  secret: string,
  poolA: string[],
  poolB: string[],
  legal: string[],
): Puzzle {
  const unique = uniquifyLegal(legal, secret);
  unique.sort((a, b) => a.localeCompare(b, "pt-BR"));
  const legalFold = new Map<string, string>();
  for (const w of unique) legalFold.set(fold(w), w);
  return {
    seed,
    secret: nfc(secret),
    poolA,
    poolB,
    poolAIds: withTileIds(poolA, "a"),
    poolBIds: withTileIds(poolB, "b"),
    legal: unique,
    legalSet: new Set(unique),
    legalFold,
  };
}

export type WordStatsByLength = {
  length: number;
  total: number;
  found: number;
  remaining: number;
  wordsRemaining: string[];
  wordsFound: string[];
};

export function buildWordStats(
  legal: string[],
  found: Set<string>,
  legalSet?: Set<string>,
): {
  zipped: number;
  total: number;
  byLength: WordStatsByLength[];
} {
  const set = legalSet ?? new Set(legal);
  const foundFold = new Set([...found].map(fold));
  const zipped = [...found].filter((w) => set.has(w) || legal.some((x) => fold(x) === fold(w))).length;
  const byLen = new Map<number, string[]>();
  for (const w of legal) {
    const n = lettersOf(w).length;
    if (!byLen.has(n)) byLen.set(n, []);
    byLen.get(n)!.push(w);
  }
  const byLength: WordStatsByLength[] = [];
  for (const length of [...byLen.keys()].sort((a, b) => a - b)) {
    const words = byLen.get(length)!;
    const wordsFound = words.filter((w) => found.has(w) || foundFold.has(fold(w)));
    const wordsRemaining = words.filter((w) => !found.has(w) && !foundFold.has(fold(w)));
    byLength.push({
      length,
      total: words.length,
      found: wordsFound.length,
      remaining: wordsRemaining.length,
      wordsRemaining,
      wordsFound,
    });
  }
  return { zipped, total: legal.length, byLength };
}

export function createPuzzleFromPrepared(
  seed: number,
  secrets: string[],
  prepared: PreparedWord[],
): Puzzle {
  const rng = mulberry32(seed);
  const ten = secrets.filter((w) => lettersOf(w).length === MAX_LEN).map(nfc);
  if (ten.length === 0) {
    throw new Error("No viable 10-letter secrets");
  }
  const trySecret = (secret: string) => {
    const { rawA, rawB } = splitPoolsFromSecret(secret);
    const legal = legalWordsPrepared(prepared, rawA, rawB);
    if (legal.length < MIN_LEGAL_WORDS) return null;
    const unique = uniquifyLegal(legal, secret);
    if (unique.length < MIN_LEGAL_WORDS) return null;
    if (!unique.some((w) => lettersOf(w).length === MAX_LEN)) return null;
    return finishPuzzle(seed, secret, shuffle(rawA, rng), shuffle(rawB, rng), unique);
  };
  for (let attempt = 0; attempt < 80; attempt++) {
    const hit = trySecret(ten[Math.floor(rng() * ten.length)]!);
    if (hit) return hit;
  }
  for (const secret of ten) {
    const hit = trySecret(secret);
    if (hit) return hit;
  }
  const secret = ten[0]!;
  const { rawA, rawB } = splitPoolsFromSecret(secret);
  return finishPuzzle(
    seed,
    secret,
    shuffle(rawA, rng),
    shuffle(rawB, rng),
    legalWordsPrepared(prepared, rawA, rawB),
  );
}

export function createPuzzle(
  seed: number,
  secrets: string[],
  dictionary: string[],
): Puzzle {
  return createPuzzleFromPrepared(seed, secrets, prepareDictionary(dictionary));
}

export type ZipResult =
  | { ok: true; word: string; points: number; already: false }
  | { ok: false; reason: "tooShort" | "needAlternate" | "notAWord" | "already" };

export function tryZip(
  draft: string[],
  puzzle: Puzzle,
  found: Set<string>,
): ZipResult {
  const folded = fold(draft.join(""));
  if (lettersOf(folded).length < MIN_LEN) return { ok: false, reason: "tooShort" };
  if (!canSpell(folded, puzzle.poolA, puzzle.poolB)) {
    return { ok: false, reason: "needAlternate" };
  }
  const word = puzzle.legalFold.get(folded);
  if (!word) return { ok: false, reason: "notAWord" };
  if ([...found].some((w) => fold(w) === folded)) return { ok: false, reason: "already" };
  return { ok: true, word, points: scoreWord(word, puzzle.secret), already: false };
}

export function nextPool(draft: string[], poolA: string[], poolB: string[]): 0 | 1 | null {
  if (draft.length === 0) return null;
  const startA = canPrefix(draft, poolA, poolB, 0);
  const startB = canPrefix(draft, poolA, poolB, 1);
  if (startA && !startB) return (draft.length % 2 === 0 ? 0 : 1) as 0 | 1;
  if (startB && !startA) return (draft.length % 2 === 0 ? 1 : 0) as 0 | 1;
  return null;
}

function canPrefix(draft: string[], poolA: string[], poolB: string[], start: number): boolean {
  const sets = [letterSet(poolA), letterSet(poolB)];
  for (let i = 0; i < draft.length; i++) {
    const p = (start + i) % 2;
    if (!sets[p].has(fold(draft[i]))) return false;
  }
  return true;
}

export function poolHasLetter(pool: string[], letter: string): boolean {
  return letterSet(pool).has(fold(letter));
}
