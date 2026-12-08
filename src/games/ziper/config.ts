const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomCode(len = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export function supabaseAnonKey(): string {
  return (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ""
  );
}

export function supabaseUrl(): string {
  return import.meta.env.VITE_SUPABASE_URL ?? "";
}

export function hasSupabaseConfig(): boolean {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}
