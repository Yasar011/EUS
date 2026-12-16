// The signed-in shell: a dark sidebar with the screens this person may use,
// unread and urgent counts, and the screen itself on a light grey workspace.
import {
  BadgeIndianRupee, Boxes, Brain, Calculator, Wrench, CalendarRange, ClipboardList, Factory, LayoutDashboard, LogOut, Menu, MessageSquare, Shirt, Users, X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { QuickInbox } from './Inbox';
import { ChatPublisher } from './ChatHelper';
import { create } from 'zustand';
import { useAuth } from '../../auth';
import { DEPTS, ROLE_NAME, type Dept, type Role } from '../model';
import { useFactory } from '../live';
import { Avatar, cx } from './kit';

const Overview = lazy(() => import('./Overview'));
const SalesHome = lazy(() => import('./SalesHome'));
const Orders = lazy(() => import('./Orders'));
const Planning = lazy(() => import('./Planning'));
const Inventory = lazy(() => import('./Inventory'));
const Station = lazy(() => import('./Station'));
const People = lazy(() => import('./People'));
const Inbox = lazy(() => import('./Inbox'));
const Maintenance = lazy(() => import('./Maintenance'));
const Costing = lazy(() => import('./Costing'));
const Pay = lazy(() => import('./Pay'));
const Models = lazy(() => import('./Models'));

export type Tab = 'overview' | 'inbox' | 'orders' | 'planning' | 'floor' | 'inventory' | 'maintenance' | 'costing' | 'pay' | 'models' | 'people' | 'studio';

export const TAB_NAME: Record<Tab, string> = {
  overview: 'Dashboard', inbox: 'Messages', orders: 'Orders', planning: 'Planning', floor: 'Production', inventory: 'Inventory', maintenance: 'Maintenance', costing: 'Costing', pay: 'Pay', models: 'Models', people: 'People and rules', studio: 'Studio',
};
const TAB_ICON: Record<Tab, typeof Menu> = {
  overview: LayoutDashboard, inbox: MessageSquare, orders: ClipboardList, planning: CalendarRange, floor: Factory, inventory: Boxes, maintenance: Wrench, costing: Calculator, pay: BadgeIndianRupee, models: Brain, people: Users, studio: Shirt,
};

/** What each role can open. The database rules enforce the same on the server. */
export const ROLE_TABS: Record<Role, Tab[]> = {
  admin: ['overview', 'inbox', 'orders', 'planning', 'floor', 'inventory', 'maintenance', 'costing', 'pay', 'models', 'people', 'studio'],
  founder: ['overview', 'inbox', 'orders', 'planning', 'floor', 'inventory', 'maintenance', 'costing', 'pay', 'models', 'studio'],
  maintenance: ['maintenance', 'inbox'],
  merch: ['overview', 'inbox', 'orders'],
  planning: ['planning', 'inbox', 'orders', 'floor', 'models'],
  stores: ['inventory', 'inbox', 'orders'],
  sales: ['overview', 'studio', 'inbox'],
  pattern: ['floor', 'inbox'], cutting: ['floor', 'inbox'], sewing: ['floor', 'inbox'], finishing: ['floor', 'inbox'], qc: ['floor', 'inbox'],
};

/** What a role may change (not just see). */
export const can = {
  editStock: (r: Role) => r === 'admin' || r === 'stores',
  plan: (r: Role) => r === 'admin' || r === 'planning',
  updateCustomers: (r: Role) => r === 'admin' || r === 'merch' || r === 'founder',
  work: (r: Role, d: Dept) => r === 'admin' || r === d,
  manageStaff: (r: Role) => r === 'admin',
};

// The last screen is remembered per person, so a refreshed iPad comes back to it.
const tabKey = (uid: string) => `eos-tab:${uid}`;
const savedTab = (uid: string): Tab | null => { try { return (localStorage.getItem(tabKey(uid)) as Tab) || null; } catch { return null; } };

export const useNav = create<{ uid: string | null; tab: Tab | null; openOrder: string | null; go: (t: Tab, order?: string | null) => void }>((set, get) => ({
  uid: null,
  tab: null,
  openOrder: null,
  go: (tab, openOrder = null) => {
    const uid = get().uid;
    if (uid) try { localStorage.setItem(tabKey(uid), tab); } catch { /* ignore */ }
    set({ tab, openOrder });
  },
}));

/** Unread messages and open requests for me, for the badge. */
export function useInboxCount(): { unread: number; urgent: number } {
  const user = useAuth((s) => s.user);
  const { threads, reads, requests } = useFactory();
  if (!user) return { unread: 0, urgent: 0 };
  // Unread: addressed to me (or my role), or sent by me and answered since I last looked.
  const unreadT = Object.values(threads).filter((t) =>
    t.status === 'open' && (t.to.uid === user.uid || t.to.role === user.role || t.from.uid === user.uid) && (!reads[t.id] || reads[t.id] < t.lastAt));
  const reqs = Object.values(requests).filter((r) => r.status === 'open' && (r.to === user.role || user.role === 'admin'));
  return { unread: unreadT.length + reqs.length, urgent: unreadT.filter((t) => t.urgent).length + reqs.filter((r) => r.urgent).length };
}

export function Workspace({ studio }: { studio: React.ReactNode }) {
  const user = useAuth((s) => s.user)!;
  const signOut = useAuth((s) => s.signOut);
  const loaded = useFactory((s) => s.loaded);
  const tabs = ROLE_TABS[user.role];
  const { tab: navTab, go, uid: navUid } = useNav();
  const picked = navUid === user.uid ? navTab : savedTab(user.uid);
  useEffect(() => { if (navUid !== user.uid) useNav.setState({ uid: user.uid, tab: savedTab(user.uid), openOrder: null }); }, [navUid, user.uid]);
  const tab = picked && tabs.includes(picked) ? picked : tabs[0];
  const [menu, setMenu] = useState(false);
  const [drawer, setDrawer] = useState(false);
  // The sidebar folds to icons; remembered on this device.
  const [narrow, setNarrow] = useState(() => { try { return localStorage.getItem('eos-sidebar') === 'narrow'; } catch { return false; } });
  const toggleNarrow = () => setNarrow((n) => { try { localStorage.setItem('eos-sidebar', n ? 'wide' : 'narrow'); } catch { /* ignore */ } return !n; });
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const inbox = useInboxCount();

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  if (tab === 'studio') return <>{studio}</>;
  const isDept = (DEPTS as string[]).includes(user.role);
  const label = (t: Tab) => (t === 'floor' && isDept ? ROLE_NAME[user.role] : t === 'overview' && user.role === 'sales' ? 'My dashboard' : TAB_NAME[t]);

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Screens">
      {tabs.map((t) => {
        const Icon = TAB_ICON[t];
        const active = t === tab;
        return (
          <button key={t} type="button" onClick={() => { go(t); setMenu(false); }} aria-current={active ? 'page' : undefined} data-testid={`tab-${t}`}
            className={cx('flex h-11 items-center gap-3 rounded-lg px-3 text-left text-[14px] transition-colors',
              active ? 'bg-brand text-ink' : 'text-white/75 hover:bg-white/10 hover:text-white')}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
            <span className={cx('flex-1', narrow && 'lg:hidden')}>{label(t)}</span>
            {t === 'inbox' && inbox.unread > 0 && (
              <span className={cx('min-w-[22px] rounded-full px-1.5 text-center text-[11px] font-medium leading-[20px]', inbox.urgent ? 'bg-[#dc3c3d] text-white' : active ? 'bg-ink text-white' : 'bg-white/20 text-white')} data-testid="inbox-badge">
                {inbox.unread}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
  const me = (
    <div className="flex items-center gap-3 border-t border-white/10 pt-4">
      <Avatar name={user.name} color="#f9c405" size={34} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-white" data-testid="ws-user">{user.name}</div>
        <div className="truncate text-[11px] text-white/55">{ROLE_NAME[user.role]}</div>
      </div>
      <button type="button" onClick={signOut} className="grid h-10 w-10 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out" data-testid="sign-out">
        <LogOut className="h-[18px] w-[18px]" strokeWidth={1.7} />
      </button>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-[#f6f5f2]" data-testid="workspace">
      {/* Sidebar on wide screens */}
      <aside className={cx('fixed inset-y-0 left-0 z-30 hidden flex-col bg-[#262626] pb-5 pt-6 transition-[width] duration-300 lg:flex', narrow ? 'w-[76px] px-3' : 'w-[232px] px-4')} data-testid="sidebar" data-narrow={narrow || undefined}>
        <button type="button" onClick={toggleNarrow} className="absolute -right-3 top-7 z-40 grid h-7 w-7 place-items-center rounded-full bg-white text-ink shadow ring-1 ring-[#e4e2dc]" aria-label={narrow ? 'Open the menu' : 'Fold the menu'} data-testid="sidebar-toggle">
          {narrow ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        <div className={cx('mb-8 px-2 leading-none text-white', narrow && 'hidden')}>
          <div className="text-[17px] font-medium tracking-[0.16em]">EUDAEMON</div>
          <div className="mt-1.5 text-[10px] tracking-[0.5em] text-brand">EOS</div>
        </div>
        {narrow && <div className="mb-8 text-center text-[18px] font-medium tracking-[0.1em] text-white">E</div>}
        <div className="flex-1 overflow-y-auto">{nav}</div>
        {me}
      </aside>
      {/* Top bar on the iPad in portrait and phones */}
      <header className="sticky top-0 z-30 flex h-[60px] items-center gap-3 bg-[#262626] px-4 text-white lg:hidden">
        <button type="button" className="grid h-11 w-11 place-items-center -ml-2" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu} data-testid="ws-menu">
          {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        <div className="text-[16px] font-medium tracking-[0.16em]">EUDAEMON<span className="ml-2 text-[10px] tracking-[0.4em] text-brand">EOS</span></div>
        <div className="ml-auto text-[13px] text-white/70">{label(tab)}</div>
        <button type="button" onClick={() => setDrawer(true)} className="relative grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10" aria-label="Messages" data-testid="msg-button-sm">
          <MessageSquare className="h-5 w-5" />
          {inbox.unread > 0 && <span className={cx('absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full px-1 text-center text-[10px] leading-[18px]', inbox.urgent ? 'bg-[#dc3c3d]' : 'bg-brand text-ink')}>{inbox.unread}</span>}
        </button>
      </header>
      {menu && (
        <div className="fixed inset-x-0 top-[60px] z-30 bg-[#262626] px-4 pb-4 lg:hidden">{nav}<div className="mt-3">{me}</div></div>
      )}
      {/* Messages button, top right on every screen */}
      <button type="button" onClick={() => setDrawer(true)} data-testid="msg-button"
        className={cx('fixed right-6 top-5 z-30 hidden h-11 items-center gap-2 rounded-full px-4 text-[14px] shadow-md lg:inline-flex', inbox.urgent ? 'bg-[#dc3c3d] text-white' : 'bg-white text-ink ring-1 ring-[#e4e2dc]')}>
        <MessageSquare className="h-[18px] w-[18px]" />Messages
        {inbox.unread > 0 && <span className={cx('min-w-[20px] rounded-full px-1.5 text-center text-[11px] leading-[20px]', inbox.urgent ? 'bg-white text-[#c22f30]' : 'bg-[#dc3c3d] text-white')}>{inbox.unread}</span>}
      </button>
      {/* The side panel */}
      <div className={cx('fixed inset-0 z-40 bg-black/20 transition-opacity', drawer ? 'opacity-100' : 'pointer-events-none opacity-0')} onClick={() => setDrawer(false)} aria-hidden />
      <aside className={cx('fixed inset-y-0 right-0 z-50 w-full max-w-[440px] bg-white shadow-[-20px_0_60px_rgba(0,0,0,.12)] transition-transform duration-300', drawer ? 'translate-x-0' : 'translate-x-full')}
        aria-label="Messages" aria-hidden={!drawer} data-testid="msg-drawer" data-open={drawer || undefined}>
        {drawer && <QuickInbox onClose={() => setDrawer(false)} />}
        {(user.role === 'admin' || user.role === 'merch' || user.role === 'founder') && <ChatPublisher />}
      </aside>
      <main className={cx('w-full px-4 pb-16 pt-6 md:px-8 lg:pr-8 lg:pt-8 transition-[padding] duration-300', narrow ? 'lg:pl-[108px]' : 'lg:pl-[264px]')}>
        <div className="mx-auto max-w-[1320px]">
          {!loaded ? <Loading /> : (
            <Suspense fallback={<Loading />}>
              {tab === 'overview' && (user.role === 'sales' ? <SalesHome /> : <Overview />)}
              {tab === 'inbox' && <Inbox />}
              {tab === 'orders' && <Orders />}
              {tab === 'planning' && <Planning />}
              {tab === 'floor' && <Station />}
              {tab === 'inventory' && <Inventory />}
              {tab === 'maintenance' && <Maintenance />}
              {tab === 'costing' && <Costing />}
              {tab === 'pay' && <Pay />}
              {tab === 'models' && <Models />}
              {tab === 'people' && <People />}
            </Suspense>
          )}
        </div>
      </main>
    </div>
  );
}

function Loading() {
  return <div className="py-24 text-center text-[14px] text-ink/55" role="status">Loading…</div>;
}
