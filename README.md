# Joguinhos

Coleção de jogos de palavras. Primeiro jogo: **Zíper**.

## Local

```bash
cp .env.example .env
# preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npm run build-dictionary   # fserb/pt-br + ICF → public/data/pt-BR/*.json
npm run dev   # http://127.0.0.1:5173 — one server only (strictPort). Kill old `vite` if port busy.
```

**Dev vs browser:** Use the same URL (`http://127.0.0.1:5173`, not another port). Hard-refresh (Ctrl+Shift+R) if motion looks stale. Windows **Settings → Accessibility → Visual effects → Animation effects** affects CSS motion; shuffle FLIP still runs, shorter when reduced.

Dicionário: cópia local em `samples/pt-br-master` ([fserb/pt-br](https://github.com/fserb/pt-br), MIT). Rode `python scripts/build_dictionary.py` — usa `lexico` + **ICF** (só palavras comuns: ICF baixo; 10 letras ≤ 12) e `listas/negativas`, gera `public/data/pt-BR/words.json` (~14.5k) e `secrets.json` (~500).

Arcade e Puzzle do dia **não** falam com o Supabase.

## Co-op

**Obrigatório antes de “Criar sala”:** no Supabase → **SQL Editor**, cole e execute todo o conteúdo de [`supabase/rooms.sql`](supabase/rooms.sql). Sem isso o insert falha (`Could not find the table 'public.rooms'`).

Depois: **Database → Replication** (ou Publications) → ative **Realtime** na tabela `rooms` (para sincronizar palavras e rascunho).

Chaves em **Project Settings → API**: `VITE_SUPABASE_URL` e a chave **anon / public** (JWT `eyJ…` ou publishable, conforme o painel).

Criar sala / Entrar usa convidados (sem login) e o puzzle do dia (fuso de Brasília).

## GitHub Pages

Secrets do repositório: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Ative Pages com “GitHub Actions”.
