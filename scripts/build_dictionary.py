#!/usr/bin/env python3
"""
Build public/data/pt-BR/words.json and secrets.json from local fserb/pt-br (MIT).

Source: samples/pt-br-master/ (lexico + icf, filtro por ICF)
secrets.json = todas as palavras de 10 letras que passam o filtro (sem varredura legal).

Usage: python scripts/build_dictionary.py
"""
from __future__ import annotations

import json
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_SRC = ROOT / "samples" / "pt-br-master"
OUT_DIR = ROOT / "public" / "data" / "pt-BR"

MIN_LEN = 3
MAX_LEN = 10

# Lower ICF = more common (`de` ≈ 3.02). Everyday vocabulary only (must have an ICF score).
# Tune this one knob: smaller → simpler words. Length bands are offsets from ICF_MAX.
ICF_MAX = 14.0
ICF_MAX_BY_LEN: list[tuple[int, int, float]] = [
    (3, 4, ICF_MAX),
    (5, 6, ICF_MAX - 1.0),
    (7, 8, ICF_MAX - 2.0),
    (9, 9, ICF_MAX - 2.5),
    (10, 10, ICF_MAX - 3.0),
]


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s.casefold())


def graphemes(s: str) -> list[str]:
    return list(nfc(s))


def is_word(w: str) -> bool:
    return bool(w) and all(ch.isalpha() for ch in w)


def icf_limit(length: int) -> float:
    for lo, hi, lim in ICF_MAX_BY_LEN:
        if lo <= length <= hi:
            return lim
    return 40.0


def accept_word(word: str, icf: dict[str, float], blocked: set[str]) -> bool:
    w = nfc(word)
    if w in blocked:
        return False
    ln = len(graphemes(w))
    if ln < MIN_LEN or ln > MAX_LEN:
        return False
    if not is_word(w):
        return False
    score = icf.get(w)
    if score is None:
        return False
    return score <= icf_limit(ln)


def load_icf(path: Path) -> dict[str, float]:
    out: dict[str, float] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if "," not in line:
            continue
        word, _, score = line.rpartition(",")
        try:
            out[nfc(word)] = float(score)
        except ValueError:
            continue
    return out


def load_blocked(path: Path) -> set[str]:
    if not path.is_file():
        return set()
    out: set[str] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        out.add(nfc(line))
    return out


def main() -> int:
    lexico_path = DATA_SRC / "lexico"
    icf_path = DATA_SRC / "icf"
    blocked_paths = (
        DATA_SRC / "listas" / "negativas",
        DATA_SRC / "listas" / "nomes",
    )

    if not lexico_path.is_file() or not icf_path.is_file():
        print(f"Missing {DATA_SRC}/lexico or icf", file=sys.stderr)
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    icf = load_icf(icf_path)
    blocked: set[str] = set()
    for blocked_path in blocked_paths:
        blocked |= load_blocked(blocked_path)

    words_set: set[str] = set()
    for line in lexico_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and accept_word(line, icf, blocked):
            words_set.add(nfc(line))

    words = sorted(words_set)
    secrets = sorted(w for w in words if len(graphemes(w)) == MAX_LEN)

    print(
        {
            "ICF_MAX": ICF_MAX,
            "words": len(words),
            "secrets": len(secrets),
            "lama": "lama" in words_set,
            "blocked": len(blocked),
            "sample_secrets": secrets[:5],
        },
        flush=True,
    )

    words_path = OUT_DIR / "words.json"
    secrets_path = OUT_DIR / "secrets.json"
    words_path.write_text(json.dumps(words, ensure_ascii=False) + "\n", encoding="utf-8")
    secrets_path.write_text(json.dumps(secrets, ensure_ascii=False) + "\n", encoding="utf-8")
    mb = words_path.stat().st_size / 1_000_000
    print(f"wrote {words_path} ({mb:.2f} MB), {secrets_path}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())