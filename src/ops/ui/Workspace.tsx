// The signed-in shell for everyone except the sales studio: a quiet header with
// the screens this person may use, and the screen itself.
import { LogOut, Menu, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { create } from 'zustand';
import { useAuth } from '../../auth';
import { DEPTS, ROLE_NAME, type Dept, type Role } from '../model';
import { useFactory } from '../live';
import { cx } from './kit';

const Overview = lazy(() => import('./Overview'));
const Orders = lazy(() => import('./Orders'));
const Planning = lazy(() => import('./Planning'));
const Inventory = lazy(() => import('./Inventory'));
const Station = lazy(() => import('./Station'));
const People = lazy(() => import('./People'));

export type Tab = 'overview' | 'orders' | 'planning' | 'floor' | 'inventory' | 'people' | 'studio';

export const TAB_NAME: Record<Tab, string> = {
  overview: 'Dashboard', orders: 'Orders', planning: 'Planning', floor: 'Production', inventory: 'Inventory', people: 'People', studio: 'Studio',
};

/** What each role can open. The database rules enforce the same on the server. */
export const ROLE_TABS: Record<Role, Tab[]> = {
  admin: ['overview', 'orders', 'planning', 'floor', 'inventory', 'people', 'studio'],
  founder: ['overview', 'orders', 'planning', 'floor', 'inventory', 'studio'],
  merch: ['orders', 'overview'],
  planning: ['planning', 'orders', 'floor'],
  stores: ['inventory', 'orders'],
  sales: ['studio'],
  pattern: ['floor'], cutting: ['floor'], sewing: ['floor'], finishing: ['floor'], qc: ['floor'],
};

/** What a role may change (not just see). */
export const can = {
  editStock: (r: Role) => r === 'admin' || r === 'stores',
  plan: (r: Role) => r === 'admin' || r === 'planning',
  updateCustomers: (r: Role) => r === 'admin' || r === 'merch' || r === 'founder',
  work: (r: Role, d: Dept) => r === 'admin' || r === d,
  manageStaff: (r: Role) => r === 'admin',
};

export const useNav = create<{ tab: Tab | null; openOrder: string | null; go: (t: Tab, order?: string | null) => void }>((set) => ({
  tab: null,
  openOrder: null,
  go: (tab, openOrder = null) => set({ tab, openOrder }),
}));

export function Workspace({ studio }: { studio: React.ReactNode }) {
  const user = useAuth((s) => s.user)!;
  const signOut = useAuth((s) => s.signOut);
  const loaded = useFactory((s) => s.loaded);
  const tabs = ROLE_TABS[user.role];
  const { tab: picked, go } = useNav();
  const tab = picked && tabs.includes(picked) ? picked : tabs[0];
  const [menu, setMenu] = useState(false);

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  if (tab === 'studio') return <>{studio}</>;
  const isDept = (DEPTS as string[]).includes(user.role);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white" data-testid="workspace">
      <header className="sticky top-0 z-30 border-b border-rule bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[64px] max-w-[1400px] items-center gap-4 px-4 md:px-8">
          <button type="button" className="grid h-11 w-11 place-items-center -ml-2 lg:hidden" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu} data-testid="ws-menu">
            {menu ? <X className="h-5 w-5" strokeWidth={1.3} /> : <Menu className="h-5 w-5" strokeWidth={1.3} />}
          </button>
          <div className="select-none text-[17px] font-medium leading-none tracking-[0.16em] text-ink">
            EUDAEMON<span className="ml-2 text-[11px] tracking-[0.4em] text-ink/55">EOS</span>
          </div>
          <nav className={cx('lg:ml-6 lg:flex lg:items-center lg:gap-1', menu ? 'absolute inset-x-0 top-[64px] flex flex-col border-b border-rule bg-white px-4 py-2' : 'hidden')} aria-label="Screens">
            {tabs.length > 1 && tabs.map((t) => (
              <button key={t} type="button" onClick={() => { go(t); setMenu(false); }} aria-current={t === tab ? 'page' : undefined} data-testid={`tab-${t}`}
                className={cx('h-11 px-3 text-left text-[14px] text-ink/70 hover:text-ink', t === tab && 'text-ink underline decoration-brand decoration-2 underline-offset-[10px]')}>
                {t === 'floor' && isDept ? ROLE_NAME[user.role] : TAB_NAME[t]}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-[13px]">
            <span className="hidden text-ink/60 sm:inline" data-testid="ws-user">{user.name} · {ROLE_NAME[user.role]}</span>
            <button type="button" onClick={signOut} className="inline-flex h-11 items-center gap-1.5 text-ink/70 hover:text-ink" data-testid="sign-out">
              <LogOut className="h-4 w-4" strokeWidth={1.5} />Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-16 pt-8 md:px-8">
        {!loaded ? <Loading /> : (
          <Suspense fallback={<Loading />}>
            {tab === 'overview' && <Overview />}
            {tab === 'orders' && <Orders />}
            {tab === 'planning' && <Planning />}
            {tab === 'floor' && <Station />}
            {tab === 'inventory' && <Inventory />}
            {tab === 'people' && <People />}
          </Suspense>
        )}
      </main>
    </div>
  );
}

function Loading() {
  return <div className="py-24 text-center text-[14px] text-ink/55" role="status">Loading…</div>;
}
