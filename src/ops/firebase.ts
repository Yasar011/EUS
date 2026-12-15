// Firebase backend: Realtime Database for data, Authentication for sign-in.
// Loaded only when VITE_FIREBASE_* is set, so the demo stays small.
// Staff sign in with a username; Firebase needs an email, so the username is
// turned into a private address that is never mailed (see STAFF_DOMAIN).
import { deleteApp, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  createUserWithEmailAndPassword, getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  connectAuthEmulator, inMemoryPersistence, browserLocalPersistence, setPersistence,
} from 'firebase/auth';
import {
  get, getDatabase, onValue, push as fbPush, ref, runTransaction, set as fbSet, update as fbUpdate, connectDatabaseEmulator,
} from 'firebase/database';
import { AuthError, cleanUsername, type Auth, type Db } from './db';
import type { Role, StaffUser } from './model';
import { firstRunData } from './seed';

export const STAFF_DOMAIN = 'staff.eudaemon-eos.app';
const emailFor = (u: string) => `${cleanUsername(u)}@${STAFF_DOMAIN}`;

function friendly(e: unknown): AuthError {
  const code = (e as { code?: string })?.code ?? '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return new AuthError('That username and password do not match.');
  if (/too-many-requests/.test(code)) return new AuthError('Too many tries. Wait a minute and try again.');
  if (/network/.test(code)) return new AuthError('No internet connection. Check the Wi-Fi.');
  if (/email-already-in-use/.test(code)) return new AuthError('That username is taken.');
  if (/weak-password/.test(code)) return new AuthError('Password needs at least 6 characters.');
  if (/PERMISSION_DENIED|permission/i.test(String((e as Error)?.message ?? code))) return new AuthError('This account is not allowed to do that.');
  return new AuthError((e as Error)?.message || 'Something went wrong.');
}

export function firebaseBackend(config: FirebaseOptions): { db: Db; auth: Auth } {
  const app = initializeApp(config);
  const database = getDatabase(app);
  const fa = getAuth(app);
  // For the local test emulator only (never set in production).
  const emu = import.meta.env.VITE_FIREBASE_EMULATOR as string | undefined;
  if (emu) {
    connectDatabaseEmulator(database, emu, 9000);
    connectAuthEmulator(fa, `http://${emu}:9099`, { disableWarnings: true });
  }
  void setPersistence(fa, browserLocalPersistence);

  const db: Db = {
    mode: 'firebase',
    watch(path, cb) {
      return onValue(ref(database, path || undefined), (s) => cb(s.exists() ? s.val() : null), () => cb(null));
    },
    async get(path) { const s = await get(ref(database, path || undefined)); return s.exists() ? s.val() : null; },
    async set(path, v) { await fbSet(ref(database, path), v ?? null); },
    async update(path, patch) { await fbUpdate(ref(database, path || undefined), patch); },
    async push(path, v) { const r = fbPush(ref(database, path)); await fbSet(r, v); return r.key!; },
    newKey() { return fbPush(ref(database, 'keys')).key!; },
    async transaction(path, fn) {
      const r0 = ref(database, path);
      // Prime the cache, so the first attempt sees the real value, not null.
      await get(r0).catch(() => undefined);
      const r = await runTransaction(r0, (cur) => fn(cur ?? null));
      return r.snapshot.exists() ? r.snapshot.val() : null;
    },
  };

  async function profile(uid: string): Promise<StaffUser> {
    const u = await db.get<StaffUser>(`users/${uid}`);
    if (!u) throw new AuthError('This account has no Eos profile. Ask the admin.');
    if (!u.active) throw new AuthError('This account is turned off. Ask the admin.');
    return u;
  }

  const auth: Auth = {
    async signIn(username, password) {
      try {
        const c = await signInWithEmailAndPassword(fa, emailFor(username), password);
        return await profile(c.user.uid);
      } catch (e) {
        await signOut(fa).catch(() => undefined);
        throw e instanceof AuthError ? e : friendly(e);
      }
    },
    async signOut() { await signOut(fa); },
    onUser(cb) {
      let offProfile: (() => void) | null = null;
      const off = onAuthStateChanged(fa, (fu) => {
        offProfile?.();
        offProfile = null;
        if (!fu) { cb(null); return; }
        // Follow the profile, so turning an account off signs it out at once.
        offProfile = db.watch<StaffUser>(`users/${fu.uid}`, (u) => {
          if (u && u.active) cb(u);
          else { cb(null); void signOut(fa); }
        });
      });
      return () => { off(); offProfile?.(); };
    },
    async createStaff({ username, password, name, role }: { username: string; password: string; name: string; role: Role }) {
      const un = cleanUsername(username);
      if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw new AuthError('Username: 3 to 30 letters, numbers, dots or dashes.');
      // A second app instance creates the account, so the admin stays signed in.
      const maker = initializeApp(config, `staff-maker-${Date.now()}`);
      try {
        const ma = getAuth(maker);
        if (emu) connectAuthEmulator(ma, `http://${emu}:9099`, { disableWarnings: true });
        await setPersistence(ma, inMemoryPersistence);
        const c = await createUserWithEmailAndPassword(ma, emailFor(un), password);
        const user: StaffUser = { uid: c.user.uid, username: un, name: name.trim() || un, role, active: true, createdAt: new Date().toISOString() };
        await db.update('', { [`users/${user.uid}`]: user, [`usernames/${un}`]: user.uid });
        await signOut(ma);
        return user;
      } catch (e) {
        throw e instanceof AuthError ? e : friendly(e);
      } finally {
        await deleteApp(maker).catch(() => undefined);
      }
    },
    async needsSetup() {
      try { return !(await db.get<boolean>('meta/setupDone')); } catch { return false; }
    },
    async setupAdmin({ username, password, name }) {
      try {
        const un = cleanUsername(username);
        const c = await createUserWithEmailAndPassword(fa, emailFor(un), password);
        const user: StaffUser = { uid: c.user.uid, username: un, name: name.trim() || un, role: 'admin', active: true, createdAt: new Date().toISOString() };
        // One write: the rules allow it only while no admin exists.
        await db.update('', { 'meta/setupDone': true, 'meta/adminUid': user.uid, [`users/${user.uid}`]: user, [`usernames/${un}`]: user.uid });
        await db.update('', firstRunData(user.name));
        return user;
      } catch (e) {
        throw e instanceof AuthError ? e : friendly(e);
      }
    },
  };
  return { db, auth };
}
