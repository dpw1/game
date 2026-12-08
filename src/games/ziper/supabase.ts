import type { PresencePlayer, RemoteHandlers, SyncAdapter } from "./adapter";
import { isCoopIdentity } from "./coop-players";
import { hasSupabaseConfig, supabaseAnonKey, supabaseUrl } from "./config";

function roomFailure(error: { code?: string; message?: string } | null): Error {
  const code = error?.code ?? "";
  const msg = error?.message ?? "";
  if (code === "PGRST205" || msg.includes("Could not find the table")) {
    return new Error("roomTableMissing");
  }
  if (code === "42501" || msg.includes("permission denied")) {
    return new Error("roomPermissionDenied");
  }
  if (import.meta.env.DEV && msg) {
    console.warn("[ziper co-op]", code, msg);
  }
  return new Error("roomError");
}

export async function connectRoom(
  opts: {
    code: string;
    create: boolean;
    puzzleDate: string;
    name: string;
    foundWords?: string[];
  },
  handlers: RemoteHandlers,
): Promise<{ adapter: SyncAdapter; code: string; puzzleDate: string; foundWords: string[] }> {
  if (!hasSupabaseConfig()) {
    throw new Error("missingConfig");
  }
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const code = opts.code.toUpperCase();
  let puzzleDate = opts.puzzleDate;
  let foundWords: string[] = [];
  if (opts.create) {
    const { error } = await client.from("rooms").insert({
      code,
      puzzle_date: opts.puzzleDate,
      found_words: opts.foundWords ?? [],
    });
    if (error) throw roomFailure(error);
    foundWords = opts.foundWords ?? [];
  } else {
    const { data, error } = await client.from("rooms").select("*").eq("code", code).maybeSingle();
    if (error) throw roomFailure(error);
    if (!data) throw new Error("roomNotFound");
    puzzleDate = (data.puzzle_date as string) || opts.puzzleDate;
    foundWords = Array.isArray(data.found_words) ? (data.found_words as string[]) : [];
  }

  const playerId = sessionStorage.getItem("ziper-id") ?? crypto.randomUUID();
  sessionStorage.setItem("ziper-id", playerId);

  const channel = client.channel(`room:${code}`, {
    config: { presence: { key: playerId }, broadcast: { self: false } },
  });

  channel.on(
    "postgres_changes",
    { event: "UPDATE", schema: "public", table: "rooms", filter: `code=eq.${code}` },
    (payload) => {
      const words = (payload.new as { found_words?: string[] }).found_words;
      if (Array.isArray(words)) handlers.onFound(words);
    },
  );

  channel.on("broadcast", { event: "draft" }, ({ payload }) => {
    const letters = payload?.letters;
    const from = payload?.from;
    if (Array.isArray(letters) && typeof from === "string") handlers.onDraft(letters, from);
  });

  channel.on("broadcast", { event: "celebrate" }, ({ payload }) => {
    const player = payload?.player;
    const points = payload?.points;
    if (typeof player === "string" && isCoopIdentity(player)) {
      handlers.onCelebrate(player, typeof points === "number" ? points : 0);
    }
  });

  channel.on("presence", { event: "sync" }, () => {
    const state = channel.presenceState() as Record<string, { name?: string }[]>;
    const players: PresencePlayer[] = Object.entries(state).map(([id, metas]) => ({
      id,
      name: metas[0]?.name ?? "?",
    }));
    handlers.onPresence(players);
  });

  await new Promise<void>((resolve, reject) => {
    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({ name: opts.name });
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(new Error("roomError"));
      }
    });
  });

  let draftTimer: number | undefined;
  let pendingDraft: string[] = [];

  const adapter: SyncAdapter = {
    notifyFound(_word, all) {
      void (async () => {
        const { data } = await client.from("rooms").select("found_words").eq("code", code).maybeSingle();
        const merged = [...new Set([...((data?.found_words as string[]) ?? []), ...all])];
        await client
          .from("rooms")
          .update({ found_words: merged, updated_at: new Date().toISOString() })
          .eq("code", code);
      })();
    },
    notifyDraft(letters) {
      pendingDraft = letters;
      if (draftTimer) return;
      draftTimer = window.setTimeout(() => {
        draftTimer = undefined;
        void channel.send({
          type: "broadcast",
          event: "draft",
          payload: { letters: pendingDraft, from: opts.name },
        });
      }, 120);
    },
    notifyCelebrate(player, points) {
      void channel.send({
        type: "broadcast",
        event: "celebrate",
        payload: { player, points },
      });
    },
    disconnect() {
      if (draftTimer) window.clearTimeout(draftTimer);
      void client.removeChannel(channel);
    },
  };

  return { adapter, code, puzzleDate, foundWords };
}
