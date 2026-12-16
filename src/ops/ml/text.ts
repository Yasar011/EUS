// Text features for the chat model. Must match ml/common.py exactly:
// normalise, words, word pairs, letter 3- and 4-grams, lexicon concepts,
// FNV-1a hashing into hashDim slots, L2 normalised counts.

export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

export function normalise(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[0-9]/g, '0').replace(/[^a-z0 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function features(text: string, dim: number, lexicon: Record<string, string[]> = {}): Map<number, number> {
  const words = normalise(text).split(' ').filter(Boolean);
  const feats: string[] = [];
  for (const [c, prefixes] of Object.entries(lexicon)) {
    if (words.some((w) => prefixes.some((p) => w.startsWith(p)))) feats.push(`k:${c}`, `k:${c}`);
  }
  words.forEach((w, i) => {
    feats.push(`w:${w}`);
    if (i + 1 < words.length) feats.push(`b:${w}_${words[i + 1]}`);
    const p = ` ${w} `;
    for (const n of [3, 4]) for (let j = 0; j + n <= p.length; j++) feats.push(`c:${p.slice(j, j + n)}`);
  });
  const out = new Map<number, number>();
  feats.forEach((f) => { const k = fnv1a(f) % dim; out.set(k, (out.get(k) ?? 0) + 1); });
  const norm = Math.sqrt(Array.from(out.values()).reduce((s, v) => s + v * v, 0)) || 1;
  out.forEach((v, k) => out.set(k, v / norm));
  return out;
}
