import type { CoopIdentity } from "./coop-players";

export type PresencePlayer = { id: string; name: string };

export type SyncAdapter = {
  notifyFound(word: string, all: string[]): void;
  notifyDraft(letters: string[]): void;
  notifyCelebrate(player: CoopIdentity, points: number): void;
  disconnect(): void;
};

export function localAdapter(): SyncAdapter {
  return {
    notifyFound() {},
    notifyDraft() {},
    notifyCelebrate() {},
    disconnect() {},
  };
}

export type RemoteHandlers = {
  onFound: (words: string[]) => void;
  onDraft: (letters: string[], from: string) => void;
  onCelebrate: (player: CoopIdentity, points: number) => void;
  onPresence: (players: PresencePlayer[]) => void;
  onError: (message: string) => void;
};
