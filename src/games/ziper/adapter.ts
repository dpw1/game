export type PresencePlayer = { id: string; name: string };

export type SyncAdapter = {
  notifyFound(word: string, all: string[]): void;
  notifyDraft(letters: string[]): void;
  disconnect(): void;
};

export function localAdapter(): SyncAdapter {
  return {
    notifyFound() {},
    notifyDraft() {},
    disconnect() {},
  };
}

export type RemoteHandlers = {
  onFound: (words: string[]) => void;
  onDraft: (letters: string[], from: string) => void;
  onPresence: (players: PresencePlayer[]) => void;
  onError: (message: string) => void;
};
