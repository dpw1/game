import { createPuzzleFromPrepared, prepareDictionary, puzzleToDTO, type PreparedWord } from "./engine";

type InitMsg = { type: "init"; wordsUrl: string; secretsUrl: string };
type CreateMsg = { type: "create"; id: number; seed: number };
type InMsg = InitMsg | CreateMsg;

let prepared: PreparedWord[] = [];
let secrets: string[] = [];
let loaded = false;

async function load(wordsUrl: string, secretsUrl: string) {
  if (loaded) return;
  const [w, s] = await Promise.all([
    fetch(wordsUrl).then((r) => r.json()) as Promise<string[]>,
    fetch(secretsUrl).then((r) => r.json()) as Promise<string[]>,
  ]);
  prepared = prepareDictionary(w);
  secrets = s;
  loaded = true;
}

addEventListener("message", (ev: MessageEvent<InMsg>) => {
  const msg = ev.data;
  if (msg.type === "init") {
    void load(msg.wordsUrl, msg.secretsUrl)
      .then(() => {
        self.postMessage({ type: "ready" });
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : "roomError";
        self.postMessage({ type: "error", id: 0, message });
      });
    return;
  }
  if (msg.type === "create") {
    try {
      const puzzle = createPuzzleFromPrepared(msg.seed, secrets, prepared);
      self.postMessage({ type: "done", id: msg.id, puzzle: puzzleToDTO(puzzle) });
    } catch (err) {
      const message = err instanceof Error ? err.message : "roomError";
      self.postMessage({ type: "error", id: msg.id, message });
    }
  }
});
