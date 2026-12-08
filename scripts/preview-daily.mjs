import { readFileSync } from "node:fs";

const SALT = "joguinhos-ziper-v1";

function nfc(s) {
  return s.normalize("NFC").toLocaleLowerCase("pt-BR");
}
function lettersOf(word) {
  return [...nfc(word)];
}
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(items, rng) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const secrets = JSON.parse(readFileSync("public/data/pt-BR/secrets.json", "utf8"));
const date = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const seed = hashString(`${SALT}:${date}`);
const rng = mulberry32(seed);
const ten = secrets.filter((w) => lettersOf(w).length === 10);
const secret = nfc(ten[Math.floor(rng() * ten.length)]);
const chars = lettersOf(secret);
const poolA = shuffle(
  chars.filter((_, i) => i % 2 === 0),
  rng,
);
const poolB = shuffle(
  chars.filter((_, i) => i % 2 === 1),
  rng,
);
console.log({ date, seed, secret, poolA: poolA.join(" "), poolB: poolB.join(" ") });
