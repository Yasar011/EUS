// Who is signed in. Backed by Firebase Authentication when it is configured,
// otherwise by the demo accounts in the local store (see src/ops/db.ts).
import { create } from 'zustand';
import { auth, connect } from './ops/db';
import type { StaffUser } from './ops/model';
import { localSeed } from './ops/seed';

interface SessionState {
  /** false until the database and sign-in state are known. */
  ready: boolean;
  /** A brand-new Firebase project with no admin yet. */
  setup: boolean;
  user: StaffUser | null;
  /** Kept for the studio screens, which show the signed-in name. */
  session: { user: string } | null;
  signIn: (username: string, password: string) => Promise<string | null>;
  signOut: () => void;
  finishSetup: (input: { username: string; password: string; name: string }) => Promise<string | null>;
}

export const useAuth = create<SessionState>((set) => ({
  ready: false,
  setup: false,
  user: null,
  session: null,
  signIn: async (username, password) => {
    try { await auth().signIn(username, password); return null; } catch (e) { return (e as Error).message; }
  },
  signOut: () => { void auth().signOut(); },
  finishSetup: async (input) => {
    try { await auth().setupAdmin(input); set({ setup: false }); return null; } catch (e) { return (e as Error).message; }
  },
}));

let started = false;
export async function startSession() {
  if (started) return;
  started = true;
  const { auth: a } = await connect(() => localSeed());
  useAuth.setState({ setup: await a.needsSetup() });
  a.onUser((user) => useAuth.setState({ ready: true, user, session: user ? { user: user.name } : null }));
}
