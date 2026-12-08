import { GOAL, stars } from "./engine";

const KEY = "ziper-history-v1";

export type HistoryEntry = {
  score: number;
  stars: number;
  found: string[];
  updatedAt: number;
};

export type HistoryMap = Record<string, HistoryEntry>;

function read(): HistoryMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as HistoryMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function write(map: HistoryMap) {
  localStorage.setItem(KEY, JSON.stringify(map));
}

export function getHistory(): HistoryMap {
  return read();
}

export function getEntry(date: string): HistoryEntry | undefined {
  return read()[date];
}

export function saveProgress(date: string, found: string[], score: number, secret: string) {
  const map = read();
  map[date] = {
    score,
    stars: stars(score, found.includes(secret)),
    found: [...found],
    updatedAt: Date.now(),
  };
  write(map);
}

export function playedDates(): string[] {
  return Object.keys(read()).sort();
}

export function reachedGoal(date: string): boolean {
  return (read()[date]?.score ?? 0) >= GOAL;
}
