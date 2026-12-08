import PuzzleWorker from "./puzzle.worker.ts?worker";
import { puzzleFromDTO, type Puzzle, type PuzzleDTO } from "./engine";

type WorkerOut =
  | { type: "ready" }
  | { type: "done"; id: number; puzzle: PuzzleDTO }
  | { type: "error"; id: number; message: string };

const cache = new Map<number, Puzzle>();
let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (p: Puzzle) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new PuzzleWorker();
    worker.onmessage = (ev: MessageEvent<WorkerOut>) => {
      const msg = ev.data;
      if (msg.type === "done") {
        const wait = pending.get(msg.id);
        if (!wait) return;
        pending.delete(msg.id);
        const puzzle = puzzleFromDTO(msg.puzzle);
        cache.set(puzzle.seed, puzzle);
        wait.resolve(puzzle);
      } else if (msg.type === "error") {
        const wait = pending.get(msg.id);
        if (!wait) return;
        pending.delete(msg.id);
        wait.reject(new Error(msg.message));
      }
    };
    worker.onerror = () => {
      for (const [, wait] of pending) wait.reject(new Error("roomError"));
      pending.clear();
      ready = null;
      worker = null;
    };
  }
  return worker;
}

export async function initPuzzleWorker(wordsUrl: string, secretsUrl: string): Promise<void> {
  if (ready) return ready;
  const w = getWorker();
  ready = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), 15000);
    const onReady = (ev: MessageEvent<WorkerOut>) => {
      if (ev.data.type !== "ready") return;
      window.clearTimeout(timer);
      w.removeEventListener("message", onReady);
      resolve();
    };
    w.addEventListener("message", onReady);
    w.addEventListener(
      "error",
      () => {
        window.clearTimeout(timer);
        reject(new Error("roomError"));
      },
      { once: true },
    );
    w.postMessage({ type: "init", wordsUrl, secretsUrl });
  });
  return ready.catch((err) => {
    ready = null;
    worker = null;
    throw err;
  });
}

export async function buildPuzzle(seed: number, wordsUrl: string, secretsUrl: string): Promise<Puzzle> {
  const hit = cache.get(seed);
  if (hit) return hit;
  await initPuzzleWorker(wordsUrl, secretsUrl);
  const w = getWorker();
  const id = nextId++;
  return new Promise<Puzzle>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error("timeout"));
    }, 20000);
    pending.set(id, {
      resolve: (p) => {
        window.clearTimeout(timer);
        resolve(p);
      },
      reject: (e) => {
        window.clearTimeout(timer);
        reject(e);
      },
    });
    w.postMessage({ type: "create", id, seed });
  });
}
