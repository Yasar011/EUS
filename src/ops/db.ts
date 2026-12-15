// One small database API for the whole app. With VITE_FIREBASE_* set it is
// Firebase Realtime Database + Authentication; without, a local copy kept in
// this browser (the demo on the artifact link, and the tests) that behaves the
// same: live listeners, multi-path updates, push ids and transactions.
import { sha256 } from './sha256';
import type { Role, StaffUser } from './model';

export type Unsub = () => void;

export interface Db {
  mode: 'local' | 'firebase';
  watch<T>(path: string, cb: (v: T | null) => void): Unsub;
  get<T>(path: string): Promise<T | null>;
  set(path: string, v: unknown): Promise<void>;
  /** Multi-path update: keys are paths under `path` (use '' for the root). */
  update(path: string, patch: Record<string, unknown>): Promise<void>;
  push(path: string, v: unknown): Promise<string>;
  /** Atomically read-modify-write one value; return undefined to leave it as is. Returns the value after. */
  transaction<T>(path: string, fn: (cur: T | null) => T | undefined): Promise<T | null>;
  newKey(): string;
}

export interface Auth {
  signIn(username: string, password: string): Promise<StaffUser>;
  signOut(): Promise<void>;
  onUser(cb: (u: StaffUser | null) => void): Unsub;
  createStaff(input: { username: string; password: string; name: string; role: Role }): Promise<StaffUser>;
  /** True on a brand-new Firebase project with no admin yet. */
  needsSetup(): Promise<boolean>;
  setupAdmin(input: { username: string; password: string; name: string }): Promise<StaffUser>;
}

export class AuthError extends Error {}

export const cleanUsername = (u: string) => u.trim().toLowerCase().replace(/\s+/g, '.');

// ---------- push ids (time-ordered, like Firebase) ----------
const CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
let lastTime = 0;
let lastRand: number[] = [];
export function pushId(): string {
  let now = Date.now();
  const dup = now === lastTime;
  lastTime = now;
  let head = '';
  for (let i = 0; i < 8; i++) { head = CHARS.charAt(now % 64) + head; now = Math.floor(now / 64); }
  if (!dup) lastRand = Array.from({ length: 12 }, () => Math.floor(Math.random() * 64));
  else {
    let i = 11;
    while (i >= 0 && lastRand[i] === 63) { lastRand[i] = 0; i--; }
    if (i >= 0) lastRand[i]++;
  }
  return head + lastRand.map((r) => CHARS.charAt(r)).join('');
}

// ---------- local backend ----------
type Tree = Record<string, unknown>;
const DB_KEY = 'eos-db';
const SESSION_KEY = 'eos-session';
const SHIFT_MS = 12 * 60 * 60 * 1000;

const parts = (p: string) => p.split('/').filter(Boolean);
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function readAt(tree: Tree, path: string): unknown {
  let cur: unknown = tree;
  for (const k of parts(path)) {
    if (cur == null || typeof cur !== 'object') return null;
    cur = (cur as Tree)[k];
  }
  return cur === undefined ? null : cur;
}

function prune(o: unknown): unknown {
  if (o == null || typeof o !== 'object' || Array.isArray(o)) return o;
  const out: Tree = {};
  for (const [k, v] of Object.entries(o as Tree)) {
    const p = prune(v);
    if (p !== null && p !== undefined && !(typeof p === 'object' && !Array.isArray(p) && Object.keys(p as Tree).length === 0)) out[k] = p;
  }
  return out;
}

function writeAt(tree: Tree, path: string, v: unknown) {
  const ks = parts(path);
  if (!ks.length) throw new Error('Cannot replace the root');
  let cur = tree;
  for (const k of ks.slice(0, -1)) {
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k] as Tree;
  }
  const last = ks[ks.length - 1];
  if (v === null || v === undefined) delete cur[last];
  else cur[last] = clone(v);
}

export class LocalDb implements Db {
  mode = 'local' as const;
  private tree: Tree;
  private subs = new Set<{ path: string; cb: (v: unknown) => void }>();

  constructor(seed: () => Tree, private storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.tree = this.load() ?? seed();
    this.save();
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key !== DB_KEY) return;
        this.tree = this.load() ?? this.tree;
        this.subs.forEach((s) => s.cb(clone(readAt(this.tree, s.path))));
      });
    }
  }

  private load(): Tree | null {
    try { return JSON.parse(this.storage?.getItem(DB_KEY) ?? 'null'); } catch { return null; }
  }
  private save() {
    try { this.storage?.setItem(DB_KEY, JSON.stringify(this.tree)); } catch { /* storage full: keep in memory */ }
  }
  private changed(paths: string[]) {
    this.tree = prune(this.tree) as Tree;
    this.save();
    const norm = paths.map((p) => parts(p).join('/'));
    this.subs.forEach((s) => {
      const sp = parts(s.path).join('/');
      if (norm.some((p) => p === sp || p.startsWith(sp + '/') || sp.startsWith(p + '/') || sp === '' || p === '')) {
        s.cb(clone(readAt(this.tree, s.path)));
      }
    });
  }

  reset(tree: Tree) { this.tree = tree; this.changed(['']); }
  snapshot(): Tree { return clone(this.tree); }

  watch<T>(path: string, cb: (v: T | null) => void): Unsub {
    const s = { path, cb: cb as (v: unknown) => void };
    this.subs.add(s);
    cb(clone(readAt(this.tree, path)) as T | null);
    return () => { this.subs.delete(s); };
  }
  async get<T>(path: string) { return clone(readAt(this.tree, path)) as T | null; }
  async set(path: string, v: unknown) { writeAt(this.tree, path, v); this.changed([path]); }
  async update(path: string, patch: Record<string, unknown>) {
    const full = Object.keys(patch).map((k) => [path, k].filter(Boolean).join('/'));
    Object.entries(patch).forEach(([, v], i) => writeAt(this.tree, full[i], v));
    this.changed(full);
  }
  newKey() { return pushId(); }
  async push(path: string, v: unknown) { const k = pushId(); await this.set(`${path}/${k}`, v); return k; }
  async transaction<T>(path: string, fn: (cur: T | null) => T | undefined) {
    // Another tab may have written since we last read it.
    this.tree = this.load() ?? this.tree;
    const cur = clone(readAt(this.tree, path)) as T | null;
    const next = fn(cur);
    if (next === undefined) return cur;
    await this.set(path, next);
    return next;
  }
}

/** Demo sign-in against the local store: accounts live at /localAuth/{username}. */
export class LocalAuth implements Auth {
  private listeners = new Set<(u: StaffUser | null) => void>();
  constructor(private db: LocalDb) {}

  private session(): StaffUser | null {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as { uid: string; until: number } | null;
      if (!s || !s.uid || s.until < Date.now()) return null;
      const u = readAt(this.db.snapshot(), `users/${s.uid}`) as StaffUser | null;
      return u && u.active ? u : null;
    } catch { return null; }
  }
  private emit(u: StaffUser | null) { this.listeners.forEach((l) => l(u)); }

  async signIn(username: string, password: string) {
    const name = cleanUsername(username);
    const acct = await this.db.get<{ uid: string; hash: string }>(`localAuth/${name}`);
    if (!acct || acct.hash !== sha256(`${name}:${password}`)) throw new AuthError('That username and password do not match.');
    const u = await this.db.get<StaffUser>(`users/${acct.uid}`);
    if (!u || !u.active) throw new AuthError('This account is turned off. Ask the admin.');
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: u.uid, until: Date.now() + SHIFT_MS })); } catch { /* private mode */ }
    this.emit(u);
    return u;
  }
  async signOut() { try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } this.emit(null); }
  onUser(cb: (u: StaffUser | null) => void) {
    this.listeners.add(cb);
    cb(this.session());
    // Turning an account off signs it out on every device.
    const off = this.db.watch<Record<string, StaffUser>>('users', () => {
      const s = this.session();
      if (!s) try { if (localStorage.getItem(SESSION_KEY)) { localStorage.removeItem(SESSION_KEY); cb(null); } } catch { /* ignore */ }
    });
    return () => { this.listeners.delete(cb); off(); };
  }
  async createStaff({ username, password, name, role }: { username: string; password: string; name: string; role: Role }) {
    const un = cleanUsername(username);
    if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw new AuthError('Username: 3 to 30 letters, numbers, dots or dashes.');
    if (password.length < 6) throw new AuthError('Password needs at least 6 characters.');
    if (await this.db.get(`localAuth/${un}`)) throw new AuthError('That username is taken.');
    const uid = `u-${pushId().slice(-10)}`;
    const user: StaffUser = { uid, username: un, name: name.trim() || un, role, active: true, createdAt: new Date().toISOString() };
    await this.db.update('', { [`localAuth/${un}`]: { uid, hash: sha256(`${un}:${password}`) }, [`users/${uid}`]: user });
    return user;
  }
  async needsSetup() { return false; }
  async setupAdmin(): Promise<StaffUser> { throw new AuthError('Not needed in the demo.'); }
}

// ---------- choose the backend ----------
export const firebaseConfig = (() => {
  const e = import.meta.env;
  if (!e.VITE_FIREBASE_API_KEY || !e.VITE_FIREBASE_DATABASE_URL) return null;
  return {
    apiKey: e.VITE_FIREBASE_API_KEY as string,
    authDomain: e.VITE_FIREBASE_AUTH_DOMAIN as string,
    databaseURL: e.VITE_FIREBASE_DATABASE_URL as string,
    projectId: e.VITE_FIREBASE_PROJECT_ID as string,
    storageBucket: e.VITE_FIREBASE_STORAGE_BUCKET as string,
    messagingSenderId: e.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
    appId: e.VITE_FIREBASE_APP_ID as string,
  };
})();

let backend: { db: Db; auth: Auth } | null = null;

export async function connect(seed: () => Tree): Promise<{ db: Db; auth: Auth }> {
  if (backend) return backend;
  if (firebaseConfig) {
    const { firebaseBackend } = await import('./firebase');
    backend = firebaseBackend(firebaseConfig);
  } else {
    const db = new LocalDb(seed);
    backend = { db, auth: new LocalAuth(db) };
  }
  return backend;
}

/** The connected database. Screens only render after connect() has finished. */
export function db(): Db {
  if (!backend) throw new Error('Database not connected yet');
  return backend.db;
}
export function auth(): Auth {
  if (!backend) throw new Error('Database not connected yet');
  return backend.auth;
}
