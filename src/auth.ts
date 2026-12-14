// Temporary sign-in for the in-store demo. It only keeps casual hands off the
// iPad: it is checked in the browser, so it is not real security. It will be
// replaced by Firebase Authentication. Passwords are never stored here, only a
// SHA-256 of "username:password".
import { create } from 'zustand';

const USERS: { name: string; hash: string }[] = [
  { name: 'Manik', hash: 'e8b7e29f049e85c0df31d92ab5173a36888afa7508f8465a74ec07ccab726cc8' },
];

const KEY = 'eos-session';
const SHIFT_MS = 12 * 60 * 60 * 1000; // stay signed in for one working day

/** Plain SHA-256, so sign-in also works over http on the shop Wi-Fi (no crypto.subtle there). */
export function sha256(text: string): string {
  const k = new Uint32Array(64), h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  for (let i = 0, n = 2, found = 0; found < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) { k[i++] = (Math.cbrt(n) % 1) * 2 ** 32; found++; }
  }
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / 2 ** (i * 8)) & 255);
  const w = new Uint32Array(64);
  const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

type Session = { user: string; until: number } | null;

function load(): Session {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session;
    return s && s.until > Date.now() ? s : null;
  } catch { return null; }
}

export const useAuth = create<{ session: Session; signIn: (user: string, password: string) => boolean; signOut: () => void }>((set) => ({
  session: load(),
  signIn: (user, password) => {
    const name = user.trim();
    const match = USERS.find((u) => u.name.toLowerCase() === name.toLowerCase() && u.hash === sha256(`${u.name.toLowerCase()}:${password}`));
    if (!match) return false;
    const session = { user: match.name, until: Date.now() + SHIFT_MS };
    try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* private mode: session lasts this visit */ }
    set({ session });
    return true;
  },
  signOut: () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } set({ session: null }); },
}));
