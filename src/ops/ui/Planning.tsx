// Planning, modelled on FastReact's planning board:
// - a plan board: one row per sewing line, a date scale with weekly offs and
//   holidays shaded, orders as strips whose length is their standard minutes
//   divided by the line's capacity at that line's efficiency for the garment;
// - learning curve: the first garment after a change of garment type runs
//   slower, and its order number turns red (as in FastReact);
// - a material traffic light on each strip, a promised-date marker, today line,
//   line load under each line, zoom from weeks to hours, colour by status,
//   garment or customer, drag and drop, and an order book of unplanned orders;
// - a critical path board for every open order;
// - the working calendar (shift 9:30 to 6:30 with lunch, weekly off, holidays),
//   line profiles and standard minutes.
import {
  BarChart3, Binoculars, CalendarCheck, CalendarDays, FileBarChart, FlaskConical, ChevronsLeft, ChevronsRight, Clock, GripVertical, LocateFixed, Lock, LockOpen, Maximize2, PanelBottom, Palette, Plus,
  Printer, Redo2, Save, Search, Sparkles, Trash2, Undo2, Users, X, Zap, ZoomIn, ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../auth';
import { deleteScenario, newScenario, releaseScenario, saveAssign, saveCalendar, saveLine, saveSam, saveScenario } from '../actions';
import { catalogue } from '../../data/catalogue';
import { needsReason } from '../late';
import { LateAnalysis, LateCodesEditor, ReasonCell } from './LateReasons';
import { useForecasts } from './forecast';
import { fmtMinutes } from '../flow';
import {
  DEFAULT_CALENDAR, DEPTS, DEPT_COLOUR, DEPT_NAME, garmentLabel, shiftMinutes, type Assignment, type Dept, type Job, type JobEvent, type Line, type PickLine, type SamTable, type Scenario, type WorkCalendar, STAGE_NAME,
} from '../model';
import { useFactory } from '../live';
import {
  applyScenario, autoPlan, buildPlan, calendarDays, comparePlans, earliestReady, isTestJob, type Comparison, criticalPath, deptCapacity, lineCapacity, moveJob, offsetToTime, remaining, workdayOffset, ymd, type Bar, type Milestone,
} from '../schedule';
import { Btn, Field, PageHead, PrintPortal, Section, Sheet, cx, day, inputAuto, inputCls } from './kit';
import { useDashMotion } from './motion';
import { can, useNav } from './Workspace';

type View = 'board' | 'critical' | 'calendar';
type ColourBy = 'status' | 'material' | 'garment' | 'customer';
const ZOOM = { weeks: 46, days: 110, hours: 260 } as const;
// FastReact's board colours: grey on time, pale blue up to 5 days late, blue
// beyond, yellow when a pre-production event (here: material) is late, and a
// red border for a problem in production (rework).
const FR = { onTime: '#9b9b9b', lateLight: '#8fc1f0', late: '#2a6fc9', preprod: '#f5d000', wip: '#dc3c3d' };
// FastReact's material (MRP) view: the whole strip shows whether material is there.
const MRP = { issued: '#22a722', waiting: '#f5d000', missing: '#e02424', production: '#1f4fd6' };
const TODAY = '#7b2fbe'; // FastReact's purple "now" line
const YELLOW = '#fff36b';
const HATCH = 'repeating-linear-gradient(45deg, rgba(64,160,160,.55) 0 1px, transparent 1px 7px), repeating-linear-gradient(-45deg, rgba(64,160,160,.55) 0 1px, #ffffff 1px 7px)';
const GARMENT_FILL: Record<Job['garment'], string> = { shirt: '#257de0', trouser: '#00b894', jacket: '#f47230' };
const CUSTOMER_FILL = ['#257de0', '#f47230', '#00b894', '#6a4ce2', '#ee7fac', '#008a17', '#f2a600', '#8a5a3c'];
const textOn = (hex: string) => (['#fbb315', '#f2a600', '#ee7fac', '#8fc1f0', '#9b9b9b', '#f5d000', '#22a722', '#ffffff'].includes(hex) ? '#111111' : '#ffffff');

type Material = 'issued' | 'waiting' | 'missing';
function material(picks: Record<string, PickLine> | undefined): Material {
  const lines = Object.values(picks ?? {});
  if (lines.some((l) => l.missing)) return 'missing';
  return lines.length && lines.every((l) => l.taken >= l.qty - 1e-9) ? 'issued' : 'waiting';
}
const MAT: Record<Material, { c: string; t: string }> = {
  issued: { c: '#0aac23', t: 'Material issued' }, waiting: { c: '#fbb315', t: 'In stock, not yet issued' }, missing: { c: '#dc3c3d', t: 'Material missing' },
};

export default function Planning() {
  const user = useAuth((s) => s.user)!;
  const editable = can.plan(user.role);
  const [view, setView] = useState<View>('board');
  const [fr, setFr] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root, view);
  return (
    <div data-testid="planning" ref={root}>
      <PageHead title="Planning" sub="Plan board, critical path and the working calendar."
        actions={<>
          <Btn variant="solid" onClick={() => setFr(true)} testId="open-fr"><Maximize2 className="h-4 w-4" />Open FastReact view</Btn>
          <div className="flex rounded-full bg-white p-1 ring-1 ring-[#e4e2dc]" role="tablist">
            {(['board', 'critical', 'calendar'] as View[]).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={`plan-view-${v}`}
                className={cx('h-9 rounded-full px-4 text-[13px]', view === v ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink')}>
                {{ board: 'Plan board', critical: 'Critical path', calendar: 'Calendar and lines' }[v]}
              </button>
            ))}
          </div>
        </>} />
      {view === 'board' && !fr && <Board editable={editable} />}
      {view === 'critical' && <CriticalBoard />}
      {view === 'calendar' && <CalendarSettings editable={editable} />}
      {fr && <FastReactView editable={editable} onClose={() => setFr(false)} />}
    </div>
  );
}

/**
 * The plan board alone, full screen, like opening the FastReact planning
 * window: a title bar, the toolbar and the board, nothing else.
 */
function FastReactView({ editable, onClose }: { editable: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'board' | 'critical'>('board');
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    // Use the whole screen where the browser allows it.
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = '';
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#eef0f3]" data-testid="fr-view" role="dialog" aria-label="FastReact planning board">
      <div className="flex h-9 shrink-0 items-center gap-3 bg-gradient-to-b from-[#3d6fb6] to-[#2c5797] px-3 text-[13px] text-white">
        <span className="font-semibold tracking-[0.04em]">EOS PLAN</span>
        <span className="text-white/80">1. Eudaemon · Sewing</span>
        <div className="ml-4 flex gap-1">
          {(['board', 'critical'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`fr-tab-${t}`}
              className={cx('h-7 rounded px-3 text-[12px]', tab === t ? 'bg-white text-[#2c5797]' : 'text-white/85 hover:bg-white/15')}>
              {t === 'board' ? 'Planning board' : 'Pre-production plan'}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="ml-auto grid h-7 w-9 place-items-center rounded hover:bg-[#d93a3a]" aria-label="Close FastReact view" data-testid="fr-close"><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {tab === 'board' ? <Board editable={editable} boardOnly onClose={onClose} /> : <CriticalBoard />}
      </div>
    </div>,
    document.body,
  );
}

function Board({ editable: canEdit, boardOnly, onClose }: { editable: boolean; boardOnly?: boolean; onClose?: () => void }) {
  const { jobs: liveJobs, lines: liveLines, sam, assign: liveAssign, picks, calendar, scenarios, events } = useFactory();
  const user = useAuth((s) => s.user);
  const go = useNav((s) => s.go);
  // What-if: the board can show a copy of the plan instead of the live one.
  const [wfId, setWfId] = useState<string | null>(null);
  const wf = wfId ? scenarios[wfId] ?? null : null;
  const applied = useMemo(() => (wf ? applyScenario(liveJobs, Object.values(liveLines), wf) : null), [wf, liveJobs, liveLines]);
  const jobs = applied?.jobs ?? liveJobs;
  const assign = applied?.assign ?? liveAssign;
  const [sheet, setSheet] = useState<null | 'whatif' | 'compare' | 'promise' | 'dpr' | 'release'>(null);
  const forecasts = useForecasts();
  const persist = (next: Record<string, Assignment>) => (wf ? saveScenario({ ...wf, assign: next }) : saveAssign(next));
  const cal = calendar ?? DEFAULT_CALENDAR;
  const [horizon, setHorizon] = useState(15);
  const [zoom, setZoom] = useState<keyof typeof ZOOM>('days');
  const [colourBy, setColourBy] = useState<ColourBy>('status');
  const [drag, setDrag] = useState<{ jobId: string; x: number; y: number } | null>(null);
  const [tip, setTip] = useState<{ jobId: string; x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ jobId: string; x: number; y: number } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  // FastReact-style tools: lock the plan, undo and redo, load graph, order panel.
  const [locked, setLocked] = useState(false);
  const editable = canEdit && !locked;
  const [undo, setUndo] = useState<Record<string, Assignment>[]>([]);
  const [redo, setRedo] = useState<Record<string, Assignment>[]>([]);
  const [showGraph, setShowGraph] = useState(false);
  const [showPanel, setShowPanel] = useState(true);
  const [menuBar, setMenuBar] = useState<string | null>(null);
  const [goDate, setGoDate] = useState('');
  const [note, setNote] = useState('');
  const tools = useRef<Record<string, () => void>>({});
  useEffect(() => {
    if (!boardOnly) return;
    // FastReact keys: Ctrl+Z undo, Ctrl+Y redo, Ctrl+F find, Ctrl+P print, + and - zoom.
    const k = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.tagName === 'INPUT';
      const c = e.ctrlKey || e.metaKey;
      const run = (name: string) => { e.preventDefault(); tools.current[name]?.(); };
      if (c && e.key.toLowerCase() === 'z') run(e.shiftKey ? 'redo' : 'undo');
      else if (c && e.key.toLowerCase() === 'y') run('redo');
      else if (c && e.key.toLowerCase() === 'f') run('find');
      else if (c && e.key.toLowerCase() === 'p') run('print');
      else if (!typing && (e.key === '+' || e.key === '=')) run('zoomIn');
      else if (!typing && e.key === '-') run('zoomOut');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [boardOnly]);
  useEffect(() => { setUndo([]); setRedo([]); }, [wfId]);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(''), 2500); return () => window.clearTimeout(t); }, [note]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('scroll', close, true); };
  }, [menu]);
  const today = useMemo(() => new Date(), []);
  const lineList = applied?.lines ?? Object.values(liveLines);
  const sewing = lineList.filter((l) => l.dept === 'sewing');
  const jobList = Object.values(jobs);
  const plan = useMemo(() => (sam ? buildPlan(jobList, lineList, sam, assign, today, horizon, cal) : null), [jobList, lineList, sam, assign, today, horizon, cal]);
  const livePlan = useMemo(() => (wf && sam ? buildPlan(Object.values(liveJobs), Object.values(liveLines), sam, liveAssign, today, horizon, cal) : null), [wf, liveJobs, liveLines, sam, liveAssign, today, horizon, cal]);
  const DAY_W = ZOOM[zoom];
  const OFF = Math.round(DAY_W * 0.5);
  /** Every change to the plan goes through here, so it can be undone. */
  const commit = (next: Record<string, Assignment>) => {
    setUndo((u) => [...u.slice(-29), assign]);
    setRedo([]);
    return persist(JSON.parse(JSON.stringify(next)));
  };

  // Every calendar day; days off are hatched and half width, as on FastReact's board.
  const cols = useMemo(() => {
    if (!plan) return [];
    const last = new Date(plan.days[plan.days.length - 1]);
    last.setDate(last.getDate() + 1);
    const all = calendarDays(plan.days[0], last, cal);
    let x = 0;
    return all.map((d) => { const c = { ...d, x, w: d.work ? DAY_W : OFF }; x += c.w; return c; });
  }, [plan, cal, DAY_W, OFF]);
  const workIdx = useMemo(() => cols.filter((c) => c.work), [cols]);
  const width = cols.length ? cols[cols.length - 1].x + cols[cols.length - 1].w : 0;
  const xOf = (offset: number) => {
    if (!workIdx.length) return 0;
    const i = Math.floor(offset);
    if (i >= workIdx.length) return width + (offset - workIdx.length) * DAY_W;
    if (i < 0) return offset * DAY_W;
    return workIdx[i].x + (offset - i) * DAY_W;
  };

  if (!sam || !plan) return <p className="text-[14px] text-ink/60">Planning settings are missing. The admin can add lines under Calendar and lines.</p>;

  const ZKEYS = Object.keys(ZOOM) as (keyof typeof ZOOM)[];
  tools.current = {
    undo: () => { if (!undo.length || !canEdit) return; const prev = undo[undo.length - 1]; setUndo((u) => u.slice(0, -1)); setRedo((r) => [...r, assign]); void persist(JSON.parse(JSON.stringify(prev))); setNote('Undone'); },
    redo: () => { if (!redo.length || !canEdit) return; const next = redo[redo.length - 1]; setRedo((r) => r.slice(0, -1)); setUndo((u) => [...u, assign]); void persist(JSON.parse(JSON.stringify(next))); setNote('Redone'); },
    zoomIn: () => setZoom((z) => ZKEYS[Math.min(ZKEYS.length - 1, ZKEYS.indexOf(z) + 1)]),
    zoomOut: () => setZoom((z) => ZKEYS[Math.max(0, ZKEYS.indexOf(z) - 1)]),
    find: () => findRef.current?.focus(),
    print: () => {
      document.body.classList.add('printing-fr');
      window.setTimeout(() => { window.print(); document.body.classList.remove('printing-fr'); }, 100);
    },
    today: () => scroller.current?.scrollTo({ left: 0, behavior: 'smooth' }),
  };
  function runTool(act: string) {
    if (act === 'close') onClose?.();
    else if (['material', 'status', 'garment', 'customer'].includes(act)) setColourBy(act as ColourBy);
    else if (act === 'graph') setShowGraph((g) => !g);
    else if (act === 'panel') setShowPanel((v) => !v);
    else if (act === 'whatif') setSheet('whatif');
    else if (act === 'promise' || act === 'dpr') setSheet(act);
    else if (act === 'compare') { if (wf) setSheet('compare'); else setNote('Open a what-if first'); }
    else if (act === 'release') { if (wf && canEdit) setSheet('release'); else setNote('Open a what-if first'); }
    else if (act === 'discard') { if (wf && canEdit) { void deleteScenario(wf.id); setWfId(null); setNote('What-if discarded; live plan shown'); } }
    else if (act === 'live') { setWfId(null); setNote('Live plan'); }
    else if (act === 'lock') { setLocked((l) => !l); setNote(locked ? 'Plan unlocked' : 'Plan locked: nothing can be moved'); }
    else if (act === 'autoplan') { if (editable && plan!.unplanned.length) { void commit(autoPlan(jobList, lineList, sam!, assign, today, cal)); setNote('Waiting orders planned'); } }
    else tools.current[act]?.();
  }
  const goTo = (iso: string) => {
    const c = cols.find((x) => ymd(x.date) === iso);
    if (c) scroller.current?.scrollTo({ left: Math.max(0, c.x - 40), behavior: 'smooth' });
    else setNote('That date is not on the board. Show more working days.');
  };

  const late = plan.bars.filter((b) => b.state === 'late').length;
  const learningN = plan.bars.filter((b) => b.learning).length;
  const openIds = new Set(jobList.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered').map((j) => j.id));
  const customers = Array.from(new Set(plan.bars.map((b) => jobs[b.jobId].customerName))).sort();
  const span = shiftMinutes(cal) + cal.lunchMin;
  const startMin = Number(cal.start.split(':')[0]) * 60 + Number(cal.start.split(':')[1] || 0);
  const nowFrac = Math.max(0, Math.min(1, ((today.getHours() * 60 + today.getMinutes()) - startMin) / span));
  const todayCol = cols.find((c) => ymd(c.date) === ymd(today));
  const nowX = todayCol ? todayCol.x + (todayCol.work ? nowFrac * todayCol.w : 0) : 0;

  const frFill = (b: Bar) => {
    const mat = material(picks[b.jobId]);
    if (mat === 'missing' || (mat === 'waiting' && b.start < 1)) return FR.preprod;
    const lateBy = b.ready - b.due;
    if (lateBy > 5) return FR.late;
    if (lateBy > 0) return FR.lateLight;
    return FR.onTime;
  };
  const matFill = (jobId: string, progress: number) => {
    const m = material(picks[jobId]);
    if (progress > 0) return MRP.production;
    return m === 'issued' ? MRP.issued : m === 'waiting' ? MRP.waiting : MRP.missing;
  };
  const fill = (b: Bar) => colourBy === 'status' ? frFill(b) : colourBy === 'material' ? matFill(b.jobId, b.progress) : colourBy === 'garment' ? GARMENT_FILL[jobs[b.jobId].garment] : CUSTOMER_FILL[customers.indexOf(jobs[b.jobId].customerName) % CUSTOMER_FILL.length];
  /** FastReact labels strips order::colour::split, e.g. 0012::NAV::1. */
  const label = (j: Job) => isTestJob(j.id) ? `TEST::${j.garment.slice(0, 3).toUpperCase()}::${j.id.slice(5)}` : `${j.orderId.slice(-4)}::${(j.colourName.split(' ')[0] || '').slice(0, 3).toUpperCase()}::1`;

  // The holding line: orders not yet on a line, placed to finish on their promised date.
  const holding = plan.unplanned.map((id, i) => {
    const j = jobs[id];
    const mins = remaining(j, 'sewing', sam) / Math.max(0.3, (sewing[0]?.efficiency ?? 70) / 100);
    const days = mins / Math.max(1, (sewing[0]?.people ?? 1) * shiftMinutes(cal));
    const due = Math.max(days, workdayOffsetTo(today, j.dueDate, cal));
    return { id, j, start: Math.max(0, due - days), end: due, lane: i % 2 };
  });

  function drop(jobId: string, clientX: number, clientY: number) {
    const hit = document.elementFromPoint(clientX, clientY);
    const strip = hit?.closest<HTMLElement>('[data-seqline]');
    if (strip && editable) {
      const chips = Array.from(strip.querySelectorAll<HTMLElement>('[data-chip]')).filter((c) => c.dataset.chip !== jobId);
      const index = chips.filter((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2 < clientY - r.height || (Math.abs(r.top + r.height / 2 - clientY) <= r.height && r.left + r.width / 2 < clientX); }).length;
      void commit(moveJob(assign, jobId, strip.dataset.seqline!, index, openIds));
      return;
    }
    if (hit?.closest('[data-holding]') && editable) {
      const next = { ...assign }; delete next[jobId];
      void commit(JSON.parse(JSON.stringify(next)));
      return;
    }
    const el = hit?.closest<HTMLElement>('[data-line]');
    if (!el || !editable) return;
    const line = el.dataset.line!;
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left;
    const index = plan!.bars.filter((b) => b.line === line && b.jobId !== jobId && (xOf(b.start) + xOf(b.end)) / 2 < px).length;
    void commit(moveJob(assign, jobId, line, index, openIds));
  }

  const startDrag = (jobId: string) => (e: React.PointerEvent) => {
    if (e.button === 2) return; // right click opens the menu instead
    e.stopPropagation();
    if (!editable) { setSel(jobId); return; }
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY };
    let moved = false;
    let held = false;
    setTip(null);
    // Press and hold on the iPad opens the same menu as a right click.
    const hold = window.setTimeout(() => { if (!moved) { held = true; setMenu({ jobId, x: start.x, y: start.y }); } }, 550);
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) { moved = true; window.clearTimeout(hold); }
      if (moved) setDrag({ jobId, x: ev.clientX, y: ev.clientY });
    };
    const up = (ev: PointerEvent) => {
      window.clearTimeout(hold);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (held) return;
      if (moved) drop(jobId, ev.clientX, ev.clientY);
      else setSel(jobId); // a tap selects; the panel below shows the order
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const openMenu = (jobId: string) => (e: React.MouseEvent) => { e.preventDefault(); setTip(null); setMenu({ jobId, x: e.clientX, y: e.clientY }); };
  const hover = (jobId: string) => ({
    onPointerEnter: (e: React.PointerEvent) => !drag && setTip({ jobId, x: e.clientX, y: e.clientY }),
    onPointerMove: (e: React.PointerEvent) => !drag && setTip({ jobId, x: e.clientX, y: e.clientY }),
    onPointerLeave: () => setTip(null),
  });

  function search() {
    const q = find.trim().toUpperCase();
    if (!q) return;
    const j = jobList.find((x) => x.orderId.toUpperCase().endsWith(q) || x.id.toUpperCase().includes(q) || x.customerName.toUpperCase().includes(q));
    if (!j) return;
    setSel(j.id);
    const b = plan!.bars.find((x) => x.jobId === j.id) ?? holding.find((h) => h.id === j.id);
    if (b) scroller.current?.scrollTo({ left: Math.max(0, xOf(b.start) - 120), behavior: 'smooth' });
  }

  const tipBar = tip ? plan.bars.find((b) => b.jobId === tip.jobId) : undefined;
  const tipJob = tip ? jobs[tip.jobId] : undefined;
  const selBar = sel ? plan.bars.find((b) => b.jobId === sel) : undefined;
  const selJob = sel ? jobs[sel] : undefined;
  const hours = (() => { const s = Number(cal.start.split(':')[0]) + 1; const e = Number(cal.end.split(':')[0]); return Array.from({ length: Math.max(0, e - s + 1) }, (_, i) => s + i); })();
  const peopleTotal = sewing.reduce((s, l) => s + l.people, 0);
  const capTotal = sewing.reduce((s, l) => s + plan.capacity[l.id], 0);
  const ROW = 70;
  // Weeks across the board, for the grand-total row.
  const weeks = (() => {
    const out: { key: string; x: number; w: number; used: number; cap: number }[] = [];
    cols.forEach((c) => {
      const mon = new Date(c.date); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      const key = ymd(mon);
      let wk = out[out.length - 1];
      if (!wk || wk.key !== key) { wk = { key, x: c.x, w: 0, used: 0, cap: 0 }; out.push(wk); }
      wk.w = c.x + c.w - wk.x;
      const d = workIdx.indexOf(c);
      if (d >= 0) { wk.used += sewing.reduce((s, l) => s + (plan.load[l.id][d] ?? 0), 0); wk.cap += capTotal; }
    });
    return out;
  })();

  const Strip = ({ b, lane }: { b: Bar; lane?: number }) => {
    const j = jobs[b.jobId];
    const x1 = xOf(b.start), x2 = xOf(b.end);
    const w = Math.max(10, x2 - x1 - 1);
    const f = fill(b);
    const mat = material(picks[b.jobId]);
    return (
      <div onPointerDown={startDrag(b.jobId)} onContextMenu={openMenu(b.jobId)} onDoubleClick={() => !isTestJob(j.id) && go('orders', j.orderId)} {...hover(b.jobId)}
        data-testid={`bar-${b.jobId}`} data-state={b.state} data-learning={b.learning || undefined}
        className={cx('absolute z-[1] flex cursor-grab touch-none select-none items-center overflow-visible text-[11px] leading-none', drag?.jobId === b.jobId && 'opacity-40')}
        style={{ left: x1, width: w, top: 6 + (lane ?? 0) * 22, height: 20 }}>
        <span className="absolute inset-0 overflow-hidden border border-black/40"
          style={{ background: isTestJob(j.id) ? '#efe6ff' : f, borderStyle: isTestJob(j.id) ? 'dashed' : undefined, borderColor: isTestJob(j.id) ? '#7b2fbe' : undefined, boxShadow: j.rework ? `inset 0 0 0 2px ${FR.wip}` : sel === b.jobId ? 'inset 0 0 0 2px #111' : undefined }}>
          {b.progress > 0 && <span className="absolute inset-y-0 left-0 bg-white/35" style={{ width: `${b.progress * 100}%` }} aria-hidden />}
          {/* FastReact's start-up mark: a black diagonal at the start of a strip on a learning curve */}
          {b.learning && <span className="absolute left-0 top-0 h-0 w-0 border-l-[9px] border-t-[20px] border-l-transparent border-t-black" style={{ transform: 'translateX(-1px)' }} aria-hidden />}
          {w > 34 && (
            <span className={cx('relative ml-1.5 truncate whitespace-nowrap font-semibold', b.learning ? 'text-[#c80000]' : textOn(f) === '#111111' ? 'text-black' : 'text-white')}
              style={{ textShadow: textOn(f) === '#111111' ? '0 0 2px rgba(255,255,255,.8)' : undefined }}>
              {label(j)}{w > 140 && <span className="font-normal"> · {j.customerName.split(' ')[0]}</span>}
            </span>
          )}
        </span>
        {/* Material event mark under the strip start: green done, amber waiting, red missing */}
        <span className="absolute -bottom-[5px] left-0.5 h-[5px] w-[9px]" style={{ background: MAT[mat].c }} aria-label={MAT[mat].t} />
      </div>
    );
  };

  return (
    <>
      {boardOnly && (
        <div className="mb-2 select-none rounded-md border border-[#b9c3d1] bg-[#f4f6f9] text-[12px] text-[#1b2a3d]" data-testid="fr-tools">
          {/* Menu bar */}
          <div className="relative flex border-b border-[#cfd6e0] px-1">
            {([
              ['File', [['Print plan', 'print', 'Ctrl+P'], ['Close', 'close', 'Esc']]],
              ['Edit', [['Undo', 'undo', 'Ctrl+Z'], ['Redo', 'redo', 'Ctrl+Y'], ['Find order', 'find', 'Ctrl+F']]],
              ['View', [['Zoom in', 'zoomIn', '+'], ['Zoom out', 'zoomOut', '−'], ['Go to today', 'today', ''], ['Material view', 'material', ''], ['Status colours', 'status', ''], ['Colour by garment', 'garment', ''], ['Colour by customer', 'customer', ''], ['Load graph', 'graph', ''], ['Order panel', 'panel', '']]],
              ['Plan', [['Plan waiting orders', 'autoplan', ''], ['Check a delivery date', 'promise', ''], [locked ? 'Unlock plan' : 'Lock plan', 'lock', '']]],
              ['What-if', [['New or open a what-if…', 'whatif', ''], ['Compare with the live plan', 'compare', ''], ['Release to the live plan', 'release', ''], ['Discard this what-if', 'discard', ''], ['Back to the live plan', 'live', '']]],
              ['Reports', [['Daily production report', 'dpr', '']]],
              ['Help', [['Tap a strip to select; double-tap to open', 'none', ''], ['Drag to move; right-click or hold for more', 'none', '']]],
            ] as [string, [string, string, string][]][]).map(([name, items]) => (
              <div key={name} className="relative">
                <button type="button" onClick={() => setMenuBar((m) => (m === name ? null : name))} data-testid={`fr-menu-${name}`}
                  className={cx('h-7 px-3', menuBar === name ? 'bg-[#cfe0f7]' : 'hover:bg-[#e3ebf6]')}>{name}</button>
                {menuBar === name && (
                  <div className="absolute left-0 top-7 z-40 min-w-[230px] border border-[#9fb0c6] bg-white py-1 shadow-lg" role="menu">
                    {items.map(([label, act, key]) => (
                      <button key={label} type="button" role="menuitem" data-testid={`fr-item-${act}`} disabled={act === 'none'}
                        onClick={() => { setMenuBar(null); runTool(act); }}
                        className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left hover:bg-[#cfe0f7] disabled:text-[#1b2a3d]/60 disabled:hover:bg-transparent">
                        <span>{label}</span><span className="text-[11px] text-[#1b2a3d]/50">{key}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {note && <span className="ml-auto self-center pr-2 text-[#1d6b2e]" role="status" data-testid="fr-note">{note}</span>}
          </div>
          {/* Icon toolbar, as on FastReact's board */}
          <div className="flex flex-wrap items-center gap-0.5 px-1 py-1">
            <Tool t="Close" onClick={() => onClose?.()} testId="fr-t-close"><X className="h-4 w-4 text-[#c62828]" strokeWidth={3} /></Tool>
            <Sep />
            <Tool t="Print plan (Ctrl+P)" onClick={() => runTool('print')} testId="fr-t-print"><Printer className="h-4 w-4" /></Tool>
            <Tool t="Saved automatically" onClick={() => setNote('Every change is saved as you make it')} testId="fr-t-save"><Save className="h-4 w-4" /></Tool>
            <Sep />
            <Tool t="Undo (Ctrl+Z)" onClick={() => runTool('undo')} disabled={!undo.length || !canEdit} testId="fr-t-undo"><Undo2 className="h-4 w-4" /></Tool>
            <Tool t="Redo (Ctrl+Y)" onClick={() => runTool('redo')} disabled={!redo.length || !canEdit} testId="fr-t-redo"><Redo2 className="h-4 w-4" /></Tool>
            <Sep />
            <Tool t="Zoom out (−)" onClick={() => runTool('zoomOut')} disabled={zoom === 'weeks'} testId="fr-t-zoomout"><ZoomOut className="h-4 w-4" /></Tool>
            <Tool t="Zoom in (+)" onClick={() => runTool('zoomIn')} disabled={zoom === 'hours'} testId="fr-t-zoomin"><ZoomIn className="h-4 w-4" /></Tool>
            <Tool t="Back a week" onClick={() => scroller.current?.scrollBy({ left: -DAY_W * 6, behavior: 'smooth' })}><ChevronsLeft className="h-4 w-4 text-[#1d4f9e]" /></Tool>
            <Tool t="Forward a week" onClick={() => scroller.current?.scrollBy({ left: DAY_W * 6, behavior: 'smooth' })}><ChevronsRight className="h-4 w-4 text-[#1d4f9e]" /></Tool>
            <Tool t="Go to today" onClick={() => runTool('today')}><LocateFixed className="h-4 w-4" /></Tool>
            <label className="ml-0.5 flex h-7 items-center gap-1 rounded border border-transparent px-1 hover:border-[#9fb0c6] hover:bg-white" title="Go to date">
              <CalendarDays className="h-4 w-4" />
              <input type="date" value={goDate} onChange={(e) => { setGoDate(e.target.value); if (e.target.value) goTo(e.target.value); }} className="w-[118px] bg-transparent text-[12px] outline-none" aria-label="Go to date" data-testid="fr-goto" />
            </label>
            <Sep />
            <form className="flex h-7 items-center rounded border border-[#9fb0c6] bg-white" onSubmit={(e) => { e.preventDefault(); search(); }}>
              <Binoculars className="ml-1.5 h-4 w-4" />
              <input ref={findRef} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find (Ctrl+F)" className="h-full w-32 bg-transparent px-1.5 text-[12px] outline-none" aria-label="Find an order" data-testid="plan-find" />
            </form>
            <Sep />
            <Tool t="Material view (traffic light)" onClick={() => runTool('material')} on={colourBy === 'material'} testId="fr-t-material">
              <span className="flex flex-col gap-[1px] rounded-sm bg-[#333] px-[3px] py-[2px]">{['#e02424', '#f5d000', '#22a722'].map((c) => <span key={c} className="h-[4px] w-[4px] rounded-full" style={{ background: c }} />)}</span>
            </Tool>
            <Tool t="Status colours" onClick={() => runTool('status')} on={colourBy === 'status'} testId="fr-t-status"><span className="h-3.5 w-4 border border-black/40" style={{ background: 'linear-gradient(90deg,#9b9b9b 50%,#8fc1f0 50%)' }} /></Tool>
            <Tool t="Colour by garment" onClick={() => runTool('garment')} on={colourBy === 'garment'} testId="fr-t-garment"><Palette className="h-4 w-4" /></Tool>
            <Tool t="Colour by customer" onClick={() => runTool('customer')} on={colourBy === 'customer'} testId="fr-t-customer"><Users className="h-4 w-4" /></Tool>
            <Sep />
            <Tool t="Load graph" onClick={() => runTool('graph')} on={showGraph} testId="fr-t-graph"><BarChart3 className="h-4 w-4 text-[#2e7d32]" /></Tool>
            <Tool t="Order panel" onClick={() => runTool('panel')} on={showPanel} testId="fr-t-panel"><PanelBottom className="h-4 w-4" /></Tool>
            <Sep />
            <Tool t={locked ? 'Unlock plan' : 'Lock plan (stop changes)'} onClick={() => runTool('lock')} on={locked} disabled={!canEdit} testId="fr-t-lock">{locked ? <Lock className="h-4 w-4 text-[#c62828]" /> : <LockOpen className="h-4 w-4" />}</Tool>
            <Tool t={`Plan ${plan.unplanned.length} waiting orders`} onClick={() => runTool('autoplan')} disabled={!editable || !plan.unplanned.length} testId="fr-t-autoplan"><Zap className="h-4 w-4 text-[#e0a100]" /></Tool>
            <Tool t="Check a delivery date" onClick={() => runTool('promise')} testId="fr-t-promise"><CalendarCheck className="h-4 w-4 text-[#1d4f9e]" /></Tool>
            <Tool t="What-if (try changes on a copy)" onClick={() => runTool('whatif')} on={!!wf} testId="fr-t-whatif"><FlaskConical className="h-4 w-4 text-[#7b2fbe]" /></Tool>
            <Tool t="Daily production report" onClick={() => runTool('dpr')} testId="fr-t-dpr"><FileBarChart className="h-4 w-4" /></Tool>
            <span className="ml-2 text-[11px] text-[#1b2a3d]/60">{{ weeks: 'Weeks', days: 'Days', hours: 'Hours' }[zoom]} · {horizon} working days{locked ? ' · plan locked' : ''}</span>
            <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className="ml-1 h-7 rounded border border-[#9fb0c6] bg-white text-[12px]" aria-label="Days shown">
              {[10, 15, 25, 40].map((n) => <option key={n} value={n}>{n} days</option>)}
            </select>
          </div>
        </div>
      )}
      {!boardOnly && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-white p-2 ring-1 ring-[#e4e2dc]" data-anim="card">
        <div className="flex rounded-lg bg-[#f3f1ec] p-0.5" aria-label="Zoom">
          {(Object.keys(ZOOM) as (keyof typeof ZOOM)[]).map((z) => (
            <button key={z} type="button" onClick={() => setZoom(z)} aria-pressed={zoom === z} data-testid={`zoom-${z}`}
              className={cx('h-8 rounded-md px-3 text-[13px]', zoom === z ? 'bg-white text-ink shadow-sm' : 'text-ink/65')}>{{ weeks: 'Weeks', days: 'Days', hours: 'Hours' }[z]}</button>
          ))}
        </div>
        <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-[#f3f1ec]" aria-label="Earlier" onClick={() => scroller.current?.scrollBy({ left: -DAY_W * 5, behavior: 'smooth' })}>‹</button>
        <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-[#f3f1ec]" aria-label="Later" onClick={() => scroller.current?.scrollBy({ left: DAY_W * 5, behavior: 'smooth' })}>›</button>
        <Btn size="sm" onClick={() => scroller.current?.scrollTo({ left: Math.max(0, nowX - 60), behavior: 'smooth' })}><LocateFixed className="h-4 w-4" />Today</Btn>
        <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className={cx(inputAuto, 'h-9 text-[13px]')} aria-label="Days shown">
          {[10, 15, 25, 40].map((n) => <option key={n} value={n}>{n} working days</option>)}
        </select>
        <div className="flex rounded-lg bg-[#f3f1ec] p-0.5" aria-label="Strip colours">
          {([['status', 'Status'], ['material', 'Material'], ['garment', 'Garment'], ['customer', 'Customer']] as [ColourBy, string][]).map(([k, t]) => (
            <button key={k} type="button" onClick={() => setColourBy(k)} aria-pressed={colourBy === k} data-testid={`colour-${k}`}
              className={cx('inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px]', colourBy === k ? 'bg-white text-ink shadow-sm' : 'text-ink/65')}>
              {k === 'material' && <span className="flex gap-0.5">{[MRP.issued, MRP.waiting, MRP.missing].map((c) => <span key={c} className="h-2 w-2 rounded-full" style={{ background: c }} />)}</span>}{t}
            </button>
          ))}
        </div>
        <form className="flex h-9 items-center rounded-lg ring-1 ring-[#e4e2dc]" onSubmit={(e) => { e.preventDefault(); search(); }}>
          <Search className="ml-2.5 h-4 w-4 text-ink/45" aria-hidden />
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find order or customer" className="h-full w-44 bg-transparent px-2 text-[13px] outline-none" aria-label="Find an order" data-testid="plan-find" />
        </form>
        <div className="ml-auto" />
        <Btn size="sm" onClick={() => setSheet('promise')} testId="promise-open"><CalendarCheck className="h-4 w-4" />Check a date</Btn>
        <Btn size="sm" onClick={() => setSheet('whatif')} testId="whatif-open"><FlaskConical className="h-4 w-4" />What-if</Btn>
        <Btn size="sm" onClick={() => setSheet('dpr')} testId="dpr-open"><FileBarChart className="h-4 w-4" />Daily report</Btn>
        {editable && <Btn variant="brand" disabled={!plan.unplanned.length} onClick={() => commit(autoPlan(jobList, lineList, sam, assign, today, cal))} testId="auto-plan"><Sparkles className="h-4 w-4" />Plan {plan.unplanned.length || ''} waiting</Btn>}
      </div>}

      {wf ? (
        <WhatIfBar s={wf} lines={Object.values(liveLines).filter((l) => l.dept === 'sewing')} editable={editable} cal={cal}
          onCompare={() => setSheet('compare')} onRelease={() => setSheet('release')} onDiscard={() => runTool('discard')} onLive={() => runTool('live')} />
      ) : !editable && (
        <div className="mb-2 rounded-md border border-[#e3b4b4] bg-[#fff4f4] px-3 py-1.5 text-[12px] font-semibold text-[#b3261e]" data-testid="fr-readonly">
          {canEdit ? 'Read only: the plan is locked. Unlock it to make changes.' : 'Read only: your account can look at the plan but not change it.'}
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink/70" aria-label="Key">
        {colourBy === 'status' && (<>
          <Key c={FR.onTime} t="On time" /><Key c={FR.lateLight} t="Late up to 5 days" /><Key c={FR.late} t={`Late over 5 days · ${late} late`} />
          <Key c={FR.preprod} t="Material late" /><Key c="#ffffff" ring={FR.wip} t="Rework" />
        </>)}
        {colourBy === 'material' && (<><Key c={MRP.issued} t="Material issued" /><Key c={MRP.waiting} t="In stock, not issued" /><Key c={MRP.missing} t="Material missing" /><Key c={MRP.production} t="In production" /></>)}
        {colourBy === 'garment' && (Object.keys(GARMENT_FILL) as Job['garment'][]).map((g) => <Key key={g} c={GARMENT_FILL[g]} t={g[0].toUpperCase() + g.slice(1)} />)}
        {colourBy === 'customer' && <span>Each customer has a colour.</span>}
        <span className="inline-flex items-center gap-1.5"><span className="relative h-3 w-5 border border-black/40 bg-[#9b9b9b]"><span className="absolute left-0 top-0 border-l-[5px] border-t-[11px] border-l-transparent border-t-black" /></span><b className="font-semibold text-[#c80000]">red label</b> = start-up curve · {learningN}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3" style={{ background: MAT.issued.c }} />Material mark</span>
        <span className="inline-flex items-center gap-1.5"><span className="text-[10px]">▼</span>Promised</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px]" style={{ background: TODAY }} />Now</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-4" style={{ background: HATCH }} />Day off</span>
        <span className="text-ink/45">Tap to select · double-tap to open · drag to move · right-click or hold for more</span>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[#cfcdc6] bg-white" data-anim="card">
        <div className="flex">
          {/* Line names, frozen on the left */}
          <div className="z-10 w-[220px] shrink-0 border-r border-[#cfcdc6] bg-white text-[12px]">
            <div className="flex h-[44px] flex-col justify-center border-b border-[#cfcdc6] bg-[#f6f5f1] px-2.5">
              <div className="font-medium text-ink">{today.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit' })}</div>
              <div className="text-[11px] text-ink/50">{cal.start}–{cal.end} · lunch {cal.lunchMin} min</div>
            </div>
            <div className="flex h-[54px] flex-col justify-center border-b border-[#cfcdc6] px-2.5" style={{ background: YELLOW }}>
              <div className="font-semibold text-ink">Holding line</div>
              <div className="text-ink/70">Not yet planned · {plan.unplanned.length}</div>
            </div>
            {sewing.map((l) => (
              <div key={l.id} className="flex items-center gap-2 border-b border-[#e2e0da] px-2.5" style={{ height: ROW + 18 }}>
                <span className="grid h-6 min-w-[26px] place-items-center rounded-sm bg-[#6c8f8f] px-1 text-[11px] font-semibold text-white" title="Orders on this line">{plan.bars.filter((b) => b.line === l.id).length}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-[#1d4f9e]">{l.name.split(' ·')[0]}</div>
                  <div className="truncate text-ink/60">{l.name.split(' · ')[1] ?? 'Sewing'}</div>
                </div>
                <div className="text-right leading-tight">
                  <div className="font-semibold text-[#c80000]" title="Efficiency %">{l.efficiency}</div>
                  <div className="font-semibold text-[#1d4f9e]" title="Operators">{l.people}</div>
                </div>
              </div>
            ))}
            <div className="flex h-[36px] items-center justify-between border-b border-[#cfcdc6] px-2.5" style={{ background: YELLOW }}>
              <span className="font-semibold text-ink">Sewing · subtotal</span>
              <span className="font-semibold text-[#1d4f9e]">{peopleTotal}</span>
            </div>
            <div className="flex h-[38px] flex-col justify-center border-b border-[#cfcdc6] bg-[#f6f5f1] px-2.5 leading-tight">
              <span className="font-semibold text-ink">Grand total by week</span>
              <span className="text-[11px] text-ink/60">Hours loaded · spare or short</span>
            </div>
            {showGraph && sewing.map((l) => (
              <div key={`g${l.id}`} className="flex h-[64px] flex-col justify-center border-b border-[#e2e0da] bg-[#f7faf7] px-2.5">
                <div className="font-semibold text-[#2e7d32]">Load graph</div><div className="text-ink/60">{l.name.split(' ·')[0]} · 100% line</div>
              </div>
            ))}
          </div>

          {/* The board */}
          <div className="flex-1 overflow-x-auto" ref={scroller} data-testid="board">
            <div style={{ width }} className="relative">
              {/* Week labels on Mondays and day letters, as FastReact */}
              <div className="relative h-[22px] border-b border-[#e2e0da] bg-[#f6f5f1] text-[11px] font-semibold">
                {cols.filter((c) => c.date.getDay() === 1 || c === cols[0]).map((c) => (
                  <div key={`w${ymd(c.date)}`} className="absolute top-0 h-full border-l border-[#c80000]/60 pl-1 leading-[22px] text-ink" style={{ left: c.x }}>
                    {c.date.getDate()}/{c.date.getMonth() + 1}/{String(c.date.getFullYear()).slice(2)}
                  </div>
                ))}
              </div>
              <div className="relative h-[22px] border-b border-[#cfcdc6] bg-[#f6f5f1] text-[11px]">
                {cols.map((c) => (
                  <div key={ymd(c.date)} className={cx('absolute top-0 h-full border-l border-[#e2e0da] text-center leading-[22px]', !c.work ? 'text-[#c80000]' : 'text-ink/75', ymd(c.date) === ymd(today) && 'bg-[#ece4ff] font-semibold')}
                    style={{ left: c.x, width: c.w }} title={c.name ?? c.date.toDateString()}>
                    {c.w >= 22 ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][c.date.getDay()] : ''}{zoom !== 'weeks' && c.work ? ` ${c.date.getDate()}` : ''}
                  </div>
                ))}
                {zoom === 'hours' && workIdx.map((c) => hours.map((h) => <span key={`${ymd(c.date)}h${h}`} className="absolute bottom-0 text-[9px] text-ink/40" style={{ left: c.x + ((h * 60 - startMin) / span) * DAY_W - 5 }}>{h > 12 ? h - 12 : h}</span>))}
              </div>

              {/* Holding line */}
              <div className="relative h-[54px] border-b border-[#cfcdc6]" style={{ background: '#fffbe0' }} data-holding data-testid="holding-line">
                <Grid cols={cols} />
                {holding.map((h) => (
                  <div key={h.id} onPointerDown={startDrag(h.id)} onContextMenu={openMenu(h.id)} onDoubleClick={() => !isTestJob(h.id) && go('orders', h.j.orderId)} data-testid={`holding-${h.id}`}
                    className={cx('absolute z-[1] flex cursor-grab touch-none select-none items-center overflow-hidden border border-black/40 text-[11px] font-semibold', drag?.jobId === h.id && 'opacity-40', sel === h.id && 'ring-2 ring-black')}
                    style={{ left: xOf(h.start), width: Math.max(14, xOf(h.end) - xOf(h.start)), top: 6 + h.lane * 22, height: 20, background: '#ffffff' }}>
                    <span className="ml-1 truncate">{label(h.j)}</span>
                  </div>
                ))}
                <span className="pointer-events-none absolute inset-y-0 z-[3] w-[2px]" style={{ left: nowX, background: TODAY }} aria-hidden />
              </div>

              {sewing.map((l) => {
                const bars = plan.bars.filter((b) => b.line === l.id);
                const cap = plan.capacity[l.id];
                return (
                  <div key={l.id} className="relative border-b border-[#e2e0da]" style={{ height: ROW + 18 }}>
                    <div className="absolute inset-x-0 top-0" style={{ height: ROW - 18 }} data-line={l.id} data-testid={`line-${l.id}`}>
                      <Grid cols={cols} />
                      {zoom === 'hours' && workIdx.map((c) => hours.map((h) => <div key={`${ymd(c.date)}-${h}`} className="absolute inset-y-0 border-l border-dashed border-[#efede8]" style={{ left: c.x + ((h * 60 - startMin) / span) * DAY_W }} />))}
                      {bars.map((b, i) => <Strip key={b.jobId} b={b} lane={i % 2} />)}
                      {bars.map((b, i) => b.due >= 0 && b.due <= plan.days.length && (
                        <span key={`d-${b.jobId}`} className="pointer-events-none absolute z-[3] -translate-x-1/2 text-[9px] leading-none" style={{ left: xOf(b.due), top: (i % 2) * 22 - 1, color: b.state === 'late' ? '#c80000' : '#111' }} aria-hidden>▼</span>
                      ))}
                      <span className="pointer-events-none absolute inset-y-0 z-[3] w-[2px]" style={{ left: nowX, background: TODAY }} aria-hidden />
                    </div>
                    {/* Operators and load per day, like FastReact's numbers under each line */}
                    <div className="absolute inset-x-0 flex text-[10px]" style={{ top: ROW - 18, height: 18 }}>
                      {cols.map((c) => {
                        const d = workIdx.indexOf(c);
                        const pct = d >= 0 ? Math.round(((plan.load[l.id][d] ?? 0) / (cap || 1)) * 100) : 0;
                        return (
                          <div key={ymd(c.date)} className="absolute inset-y-0 flex items-center justify-center border-l border-[#efede8] tabular-nums"
                            style={{ left: c.x, width: c.w, background: !c.work ? HATCH : pct > 100 ? '#ffd6d6' : pct >= 85 ? '#d9e8d9' : pct ? '#eef3ee' : undefined, color: pct > 100 ? '#c80000' : '#1d4f9e' }}
                            title={c.work ? `${l.people} operators · ${pct}% loaded (${fmtMinutes(plan.load[l.id][d] ?? 0)} of ${fmtMinutes(cap)})` : c.name}>
                            {c.work ? (zoom === 'weeks' ? l.people : <>{l.people}{pct ? <span className="ml-1 text-ink/50">{pct}%</span> : null}</>) : ''}
                          </div>
                        );
                      })}
                    </div>
                    {/* Running order (drag to change the sequence) */}
                    <div className="absolute inset-x-0 flex h-[18px] items-center gap-1 overflow-hidden px-1" style={{ top: ROW }} data-seqline={l.id} data-testid={`seq-${l.id}`}>
                      {bars.map((b, i) => (
                        <button key={b.jobId} type="button" data-chip={b.jobId} onPointerDown={startDrag(b.jobId)} onContextMenu={openMenu(b.jobId)} data-testid={`chip-${b.jobId}`}
                          className={cx('inline-flex h-4 shrink-0 touch-none select-none items-center gap-1 border border-[#d4d2cb] bg-white px-1 text-[10px]', drag?.jobId === b.jobId && 'opacity-40')}>
                          <span className="text-ink/45">{i + 1}</span><span className={cx('font-semibold', b.learning && 'text-[#c80000]', isTestJob(b.jobId) && 'text-[#7b2fbe]')}>{isTestJob(b.jobId) ? `T${b.jobId.slice(5)}` : jobs[b.jobId].orderId.slice(-4)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {showGraph && sewing.map((l) => (
                <div key={`gr${l.id}`} className="relative h-[64px] border-b border-[#e2e0da] bg-[#f7faf7]" data-testid={`fr-graph-${l.id}`}>
                  <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#c80000]/60" style={{ top: 64 - 48 }} aria-hidden />
                  {cols.map((c) => {
                    const d = workIdx.indexOf(c);
                    const pct = d >= 0 ? Math.round(((plan.load[l.id][d] ?? 0) / (plan.capacity[l.id] || 1)) * 100) : 0;
                    const h = Math.min(60, (pct / 100) * 48);
                    return (
                      <div key={ymd(c.date)} className="absolute bottom-0 flex justify-center" style={{ left: c.x, width: c.w, height: 64, background: !c.work ? HATCH : undefined }} title={c.work ? `${pct}% loaded` : c.name}>
                        {c.work && pct > 0 && <span className="absolute bottom-0 w-[60%]" style={{ height: h, background: pct > 100 ? '#e02424' : '#43a047' }} />}
                      </div>
                    );
                  })}
                </div>
              ))}
              {/* Subtotal */}
              <div className="relative h-[36px] border-b border-[#cfcdc6]" style={{ background: '#fffbe0' }}>
                {cols.map((c) => {
                  const d = workIdx.indexOf(c);
                  const used = d >= 0 ? sewing.reduce((s, l) => s + (plan.load[l.id][d] ?? 0), 0) : 0;
                  const pct = capTotal ? Math.round((used / capTotal) * 100) : 0;
                  return (
                    <div key={ymd(c.date)} className="absolute inset-y-0 flex flex-col items-center justify-center border-l border-[#e9e2b8] text-[10px] font-semibold tabular-nums leading-tight"
                      style={{ left: c.x, width: c.w, background: !c.work ? HATCH : undefined }}>
                      {c.work && <><span className="text-[#1d4f9e]">{peopleTotal}</span>{zoom !== 'weeks' && <span className={pct > 100 ? 'text-[#c80000]' : 'text-ink/55'}>{pct}%</span>}</>}
                    </div>
                  );
                })}
              </div>
              {/* Grand total for each week: load, then spare (+) or short (−), as under FastReact's board */}
              <div className="relative h-[38px] border-b border-[#cfcdc6] bg-[#f6f5f1]" data-testid="grand-total">
                {weeks.map((w) => (
                  <div key={w.key} className="absolute inset-y-0 flex flex-col items-center justify-center border-l border-[#c80000]/50 text-[10px] font-semibold tabular-nums leading-tight"
                    style={{ left: w.x, width: w.w }} title={`Week of ${w.key}: ${fmtMinutes(w.used)} loaded of ${fmtMinutes(w.cap)}`} data-testid={`week-total-${w.key}`}>
                    <span className="text-ink">{Math.round(w.used / 60)} h</span>
                    <span className={w.cap - w.used < 0 ? 'text-[#c80000]' : 'text-[#1d7a2e]'}>{w.cap - w.used >= 0 ? '+' : '−'}{Math.abs(Math.round((w.cap - w.used) / 60))} h</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Order information panel, as at the foot of FastReact's board */}
      {showPanel && <div className="mt-3 rounded-xl border border-[#cfcdc6] bg-white p-3 text-[13px]" data-testid="order-panel">
        {selJob ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div><div className="text-[11px] text-ink/50">Order</div><div className="font-semibold">{selJob.orderId} <span className="font-normal text-ink/60">{label(selJob)}</span></div></div>
            <div><div className="text-[11px] text-ink/50">Customer</div>{selJob.customerName}</div>
            <div><div className="text-[11px] text-ink/50">Garment</div>{garmentLabel(selJob)} · {selJob.colourName}</div>
            <div><div className="text-[11px] text-ink/50">Line</div>{selBar ? sewing.find((l) => l.id === selBar.line)?.name.split(' ·')[0] : 'Holding line'}</div>
            {selBar && <div><div className="text-[11px] text-ink/50">Sewing</div>{offsetToTime(selBar.start, plan.days, cal).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} → {offsetToTime(selBar.end, plan.days, cal).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>}
            {selBar && <div><div className="text-[11px] text-ink/50">Efficiency</div>{selBar.eff}%{selBar.learning ? ' · start-up' : ''}</div>}
            <div><div className="text-[11px] text-ink/50">Promised</div><span className={selBar?.state === 'late' ? 'font-semibold text-[#c80000]' : ''}>{day(selJob.dueDate)}</span></div>
            {forecasts[selJob.id] && <div data-testid="panel-forecast"><div className="text-[11px] text-ink/50">Model forecast</div>ready {day(forecasts[selJob.id].expected)}{forecasts[selJob.id].risk != null && <span className={cx('ml-1.5 rounded-full px-1.5 text-[11px]', forecasts[selJob.id].risk! >= 0.5 ? 'bg-[#fdeeee] text-[#b3261e]' : forecasts[selJob.id].risk! >= 0.2 ? 'bg-[#fff1c2] text-[#7a5a00]' : 'bg-[#e4f6e7] text-[#0a6b1a]')}>{Math.round(forecasts[selJob.id].risk! * 100)}% late risk</span>}</div>}
            <div><div className="text-[11px] text-ink/50">Material</div><span style={{ color: MAT[material(picks[selJob.id])].c === '#fbb315' ? '#8a6100' : MAT[material(picks[selJob.id])].c }}>{MAT[material(picks[selJob.id])].t}</span></div>
            <div className="ml-auto flex gap-2">
              {!isTestJob(selJob.id) && <Btn size="sm" onClick={() => go('orders', selJob.orderId)} testId="panel-open">Open order</Btn>}
              <Btn size="sm" variant="text" onClick={() => setSel(null)}>Clear</Btn>
            </div>
          </div>
        ) : <span className="text-ink/50">Tap a strip to see the order here.</span>}
      </div>}

      {!boardOnly && <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title={`Order book · ${plan.unplanned.length} not yet planned`} aside={editable ? 'Drag onto a line, or Plan waiting' : undefined}>
          <ul className="space-y-2" data-testid="unplanned">
            {plan.unplanned.map((id) => {
              const j = jobs[id];
              const mat = material(picks[id]);
              return (
                <li key={id} onPointerDown={startDrag(id)} onContextMenu={openMenu(id)} className="flex cursor-grab touch-none select-none items-center gap-3 rounded-lg border border-[#ebe9e4] px-3 py-2.5 text-[14px]" data-testid={`unplanned-${id}`}>
                  <GripVertical className="h-4 w-4 text-ink/40" aria-hidden />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: MAT[mat].c }} title={MAT[mat].t} />
                  <span className="tabular-nums">{id}</span>
                  <span className="text-ink/65">{j.customerName.split(' ')[0]} · {garmentLabel(j)} · {fmtMinutes(remaining(j, 'sewing', sam))}</span>
                  <span className="ml-auto text-[12px] text-ink/60">Due {day(j.dueDate)}</span>
                </li>
              );
            })}
            {!plan.unplanned.length && <li className="text-[14px] text-ink/55">Everything is on a line.</li>}
          </ul>
        </Section>
        <Section title="Other departments" aside="Work waiting against a day's capacity">
          <DeptLoad jobs={jobList} lines={lineList} sam={sam} cal={cal} />
        </Section>
      </div>}

      {tip && tipBar && tipJob && !drag && !menu && (
        <div className="pointer-events-none fixed z-50 w-[270px] rounded-lg border border-[#cfcdc6] bg-[#fffef5] p-2.5 text-[12px] shadow-xl" style={{ left: Math.min(tip.x + 14, window.innerWidth - 290), top: Math.min(tip.y + 14, window.innerHeight - 200) }} data-testid="bar-tip">
          {styleImage(tipJob) && <img src={styleImage(tipJob)} alt="" className="float-right ml-2 h-14 w-11 rounded object-cover" />}
          <div className="font-semibold text-ink">{tipJob.orderId} · {label(tipJob)}</div>
          <div className="text-ink/70">{tipJob.customerName} · {garmentLabel(tipJob)}</div>
          <div className="mt-1 text-ink/80">{fmtMinutes(tipBar.minutes)} standard · {tipBar.eff}%{tipBar.learning ? ' (start-up)' : ''}</div>
          <div className="text-ink/80">{offsetToTime(tipBar.start, plan.days, cal).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} → {offsetToTime(tipBar.end, plan.days, cal).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
          <div className={tipBar.state === 'late' ? 'font-semibold text-[#c80000]' : 'text-ink/80'}>Ready {day(offsetToTime(tipBar.ready, plan.days, cal))} · promised {day(tipJob.dueDate)}</div>
          {forecasts[tipJob.id]?.risk != null && <div className="text-ink/80">Model: ready {day(forecasts[tipJob.id].expected)} · {Math.round(forecasts[tipJob.id].risk! * 100)}% late risk</div>}
        </div>
      )}
      {menu && jobs[menu.jobId] && (
        <div role="menu" className="fixed z-50 w-[240px] overflow-hidden rounded-lg border border-[#cfcdc6] bg-white py-1 text-[13px] shadow-xl" style={{ left: Math.min(menu.x, window.innerWidth - 250), top: Math.min(menu.y, window.innerHeight - 320) }}
          onPointerDown={(e) => e.stopPropagation()} data-testid="bar-menu">
          <div className="border-b border-[#efede8] px-3 pb-1.5 pt-1 text-[12px] text-ink/55">{menu.jobId} · {jobs[menu.jobId].customerName.split(' ')[0]}</div>
          {(() => {
            const id = menu.jobId;
            const a = assign[id];
            const item = (text: string, onClick: () => void, testId: string) => (
              <button key={testId} type="button" role="menuitem" data-testid={testId} onClick={() => { setMenu(null); onClick(); }}
                className="block w-full px-3 py-1.5 text-left hover:bg-[#eef3fb]">{text}</button>
            );
            const set = (patch: Partial<Assignment> | null) => {
              const next = { ...assign };
              if (patch === null) delete next[id]; else next[id] = { ...(a ?? { line: sewing[0].id, seq: 999 }), ...patch };
              void commit(JSON.parse(JSON.stringify(next)));
            };
            return [
              item('Order details', () => setSel(id), 'menu-select'),
              ...(isTestJob(id) ? [] : [item('Open the order', () => go('orders', jobs[id].orderId), 'menu-open')]),
              ...(editable ? [
                ...sewing.filter((l) => l.id !== a?.line).map((l) => item(`Move to ${l.name.split(' ·')[0]}`, () => void commit(moveJob(assign, id, l.id, 999, openIds)), `menu-move-${l.id}`)),
                ...(a ? [
                  item('Move to the front of its line', () => void commit(moveJob(assign, id, a.line, 0, openIds)), 'menu-front'),
                  item(a.startup === true ? '✓ Start-up curve on' : 'Start-up curve on', () => set({ startup: true }), 'menu-startup-on'),
                  item(a.startup === false ? '✓ Start-up curve off' : 'Start-up curve off', () => set({ startup: false }), 'menu-startup-off'),
                  item(a.startup === undefined ? '✓ Start-up curve automatic' : 'Start-up curve automatic', () => { const next = { ...assign, [id]: { line: a.line, seq: a.seq } }; void commit(next); }, 'menu-startup-auto'),
                  item('Back to the holding line', () => set(null), 'menu-unplan'),
                ] : []),
              ] : []),
            ];
          })()}
        </div>
      )}
      {sheet === 'whatif' && <WhatIfSheet current={wf?.id ?? null} editable={canEdit} by={user?.name ?? ''} assign={liveAssign}
        onOpen={(id) => { setWfId(id); setSheet(null); setNote(id ? 'What-if opened: changes stay in the copy' : 'Live plan'); }} onClose={() => setSheet(null)} />}
      {sheet === 'compare' && wf && livePlan && <CompareSheet c={comparePlans(livePlan, plan)} jobs={jobs} lines={lineList} days={plan.days} cal={cal} name={wf.name} onClose={() => setSheet(null)} />}
      {sheet === 'release' && wf && livePlan && (
        <Sheet open onClose={() => setSheet(null)} title={`Release “${wf.name}”`} testId="release-sheet">
          {(() => { const c = comparePlans(livePlan, plan); return (
            <p className="text-[14px] text-ink/75">The live plan becomes this what-if: running order{Object.keys(wf.lines ?? {}).length ? ', operators and overtime' : ''}. Late orders go from {c.liveLate} to {c.late}.{Object.keys(wf.tests ?? {}).length ? ' Test orders are not real and stay behind; take the real order in the studio.' : ''}</p>
          ); })()}
          <div className="mt-5 flex justify-end gap-2">
            <Btn onClick={() => setSheet(null)}>Cancel</Btn>
            <Btn variant="solid" testId="release-yes" onClick={async () => { await releaseScenario(wf, user?.name ?? ''); setSheet(null); setWfId(null); setNote('Released: this is now the live plan'); }}>Release to live plan</Btn>
          </div>
        </Sheet>
      )}
      {sheet === 'promise' && <PromiseSheet jobs={jobList} lines={lineList} sam={sam} assign={assign} cal={cal} what={wf?.name} onClose={() => setSheet(null)} />}
      {sheet === 'dpr' && <DprSheet jobs={liveJobs} events={events} onClose={() => setSheet(null)} />}
      {drag && <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-md bg-ink px-3 py-1.5 text-[12px] text-white shadow-lg" style={{ left: drag.x, top: drag.y }}>{drag.jobId}</div>}
    </>
  );
}

function Tool({ t, onClick, children, disabled, on, testId }: { t: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; on?: boolean; testId?: string }) {
  return (
    <button type="button" title={t} aria-label={t} aria-pressed={on} onClick={onClick} disabled={disabled} data-testid={testId}
      className={cx('grid h-7 min-w-[28px] place-items-center rounded border px-1 disabled:opacity-35', on ? 'border-[#7a9cc6] bg-[#cfe0f7]' : 'border-transparent hover:border-[#9fb0c6] hover:bg-white')}>
      {children}
    </button>
  );
}
const Sep = () => <span className="mx-1 h-5 w-px bg-[#c3ccd8]" aria-hidden />;

function Key({ c, t, ring }: { c: string; t: string; ring?: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 border border-black/30" style={{ background: c, boxShadow: ring ? `inset 0 0 0 2px ${ring}` : undefined }} />{t}</span>;
}

/** Day columns with days off cross-hatched. */
function Grid({ cols }: { cols: { date: Date; work: boolean; x: number; w: number }[] }) {
  return (
    <>
      {cols.map((c) => (
        <div key={ymd(c.date)} className={cx('absolute inset-y-0 border-l', c.date.getDay() === 1 ? 'border-[#c80000]/35' : 'border-[#efede8]', !c.work && 'z-[2]')}
          style={{ left: c.x, width: c.w, background: !c.work ? HATCH : undefined, opacity: !c.work ? 0.85 : undefined }} />
      ))}
    </>
  );
}

function workdayOffsetTo(today: Date, date: string, cal: WorkCalendar): number {
  return workdayOffset(today, new Date(`${date}T00:00:00`), cal);
}

function DeptLoad({ jobs, lines, sam, cal }: { jobs: Job[]; lines: Line[]; sam: SamTable; cal: WorkCalendar }) {
  return (
    <table className="w-full text-[14px]" data-testid="dept-load">
      <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-[#eeece7]"><th className="py-2 font-normal">Department</th><th className="text-right font-normal">Jobs here</th><th className="text-right font-normal">Work queued</th><th className="text-right font-normal">Days of work</th></tr></thead>
      <tbody>
        {DEPTS.map((d) => {
          const here = jobs.filter((j) => j.stage === d);
          const mins = here.reduce((s, j) => s + remaining(j, d, sam), 0);
          const days = mins / deptCapacity(lines, d, cal);
          return (
            <tr key={d} className="border-b border-[#f1efea]">
              <td className="py-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: DEPT_COLOUR[d] }} />{DEPT_NAME[d]}</td>
              <td className="text-right tabular-nums">{here.length}</td>
              <td className="text-right tabular-nums">{fmtMinutes(mins)}</td>
              <td className={cx('text-right tabular-nums', days > 2 && 'text-[#9b2c1f]')}>{days.toFixed(1)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ── Pre-production plan / critical path (FastReact layout) ────────

const MS_STYLE: Record<Milestone['state'], { bg: string; fg: string; t: string }> = {
  done: { bg: '#e4f6e7', fg: '#0a6b1a', t: 'Done' }, doneLate: { bg: '#fde3e3', fg: '#a12626', t: 'Done late' },
  overdue: { bg: '#dc3c3d', fg: '#ffffff', t: 'Overdue' }, soon: { bg: '#fff1c2', fg: '#7a5a00', t: 'Due soon' }, later: { bg: '#f3f2ef', fg: '#6b6b6b', t: 'Planned' },
};
/** Who is responsible for each event (FastReact's "Exec"). */
const EXEC: Record<Milestone['key'], string> = {
  fabric: 'Inventory', pattern: 'Pattern room', cutting: 'Cutting', sewing: 'Sewing', finishing: 'Finishing', qc: 'Quality check', delivery: 'Merchandising',
};
const SQUARE: Record<Milestone['state'], string> = { overdue: '#e0331f', soon: '#f7883a', later: '#ffffff', done: '#2fa84f', doneLate: '#7a2020' };
const DAY_MS = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function CriticalBoard() {
  const { jobs, events, lines, sam, picks, calendar, assign, lateReasons } = useFactory();
  const go = useNav((s) => s.go);
  const cal = calendar ?? DEFAULT_CALENDAR;
  const now = useMemo(() => new Date(), []);
  const [group, setGroup] = useState<'exec' | 'order'>('exec');
  const [show, setShow] = useState<'incomplete' | 'all' | 'late'>('incomplete');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const plan = useMemo(() => (sam ? buildPlan(Object.values(jobs), Object.values(lines), sam, assign, now, 40, cal) : null), [jobs, lines, sam, assign, now, cal]);
  if (!sam || !plan) return null;
  const today = startOfDay(now);
  const live = Object.values(jobs).filter((j) => j.stage !== 'delivered');

  // Every event of every open order, with its target, expected and done dates.
  const rows = live.flatMap((j) => {
    const evs = Object.values(events[j.id] ?? {}).sort((a, b) => a.at.localeCompare(b.at));
    const fabric = Object.values(picks[j.id] ?? {}).find((p) => p.code.startsWith('FAB-'))?.takenAt;
    const bar = plan.bars.find((b) => b.jobId === j.id);
    return criticalPath(j, evs, Object.values(lines), sam, now, fabric, cal).map((m) => {
      let expected: Date | undefined;
      if (!m.actual) {
        if (m.key === 'sewing' && bar) expected = startOfDay(offsetToTime(bar.end, plan.days, cal));
        else expected = m.planned < today ? today : m.planned;
      }
      const days = m.actual ? Math.round((startOfDay(m.actual).getTime() - startOfDay(m.planned).getTime()) / DAY_MS) * -1 : Math.round((startOfDay(m.planned).getTime() - today.getTime()) / DAY_MS);
      return { j, m, exec: EXEC[m.key], expected, days };
    });
  });
  const unexplained = rows.filter((r) => needsReason(r.m) && !lateReasons[r.j.id]?.[r.m.key]).length;
  const shown = rows.filter((r) => (show === 'all' ? true : show === 'late' ? needsReason(r.m) : !r.m.actual))
    .sort((a, b) => a.m.planned.getTime() - b.m.planned.getTime());

  // Time scale: two weeks back to five weeks ahead.
  const from = new Date(today.getTime() - 14 * DAY_MS);
  const to = new Date(today.getTime() + 35 * DAY_MS);
  const PX = 8;
  const W = Math.round((to.getTime() - from.getTime()) / DAY_MS) * PX;
  const xOfDate = (d: Date) => Math.max(0, Math.min(W, Math.round((startOfDay(d).getTime() - from.getTime()) / DAY_MS) * PX));
  const weeks: Date[] = [];
  for (let d = new Date(from); d <= to; d = new Date(d.getTime() + DAY_MS)) if (d.getDay() === 1) weeks.push(new Date(d));

  const groups = group === 'exec'
    ? Object.values(EXEC).map((e) => ({ key: e, title: e, rows: shown.filter((r) => r.exec === e) })).filter((g) => g.rows.length)
    : live.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((j) => ({ key: j.id, title: `${j.orderId} · ${j.customerName.split(' ')[0]} · ${j.garment}`, rows: shown.filter((r) => r.j.id === j.id) })).filter((g) => g.rows.length);
  const overdueN = rows.filter((r) => r.m.state === 'overdue').length;

  return (
    <div data-anim="card" className="overflow-hidden rounded-xl border border-[#cfcdc6] bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#cfcdc6] bg-[#f6f5f1] p-2 text-[13px]">
        <span className="px-1 font-semibold text-ink">Pre-production plan</span>
        <select value={group} onChange={(e) => setGroup(e.target.value as 'exec' | 'order')} className={cx(inputAuto, 'h-9 text-[13px]')} aria-label="Group by" data-testid="cp-group">
          <option value="exec">By responsible, target date</option><option value="order">By order</option>
        </select>
        <select value={show} onChange={(e) => setShow(e.target.value as 'incomplete' | 'all' | 'late')} className={cx(inputAuto, 'h-9 text-[13px]')} aria-label="Events shown" data-testid="cp-show">
          <option value="incomplete">All incomplete events</option><option value="late">Late events (need a reason)</option><option value="all">All events</option>
        </select>
        <span className="ml-2 text-ink/60">Update date {today.toLocaleDateString('en-IN')}</span>
        <span className="ml-auto flex items-center gap-3 pr-1 text-[12px]">
          {(['overdue', 'soon', 'later', 'done'] as Milestone['state'][]).map((s) => <span key={s} className="inline-flex items-center gap-1"><span className="h-3 w-3 border border-black/20" style={{ background: SQUARE[s] }} />{MS_STYLE[s].t}</span>)}
          <span className="font-semibold text-[#e0331f]">{overdueN} overdue</span>
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-[12px]" data-testid="critical-board">
          <thead>
            <tr className="bg-[#f6f5f1] text-left text-[#1d4f9e]">
              <th className="w-6" />
              <th className="px-2 py-1 font-semibold">Event</th>
              <th className="px-2 font-semibold">Responsible</th>
              <th className="px-2 font-semibold">Item</th>
              <th className="p-0 font-normal">
                <div className="relative h-[34px]" style={{ width: W }}>
                  {weeks.map((w) => (
                    <div key={w.getTime()} className="absolute top-0 h-full border-l border-[#d8d6cf] pl-1 text-[11px] leading-tight text-ink/70" style={{ left: xOfDate(w) }}>
                      {w.toLocaleDateString('en-IN', { month: 'short' })}<br /><b className="text-ink">{w.getDate()}</b>
                    </div>
                  ))}
                </div>
              </th>
              <th className="whitespace-nowrap px-2 font-semibold">Target date</th>
              <th className="whitespace-nowrap px-2 font-semibold">Expected</th>
              <th className="whitespace-nowrap px-2 font-semibold">Date done</th>
              <th className="whitespace-nowrap px-2 text-right font-semibold">Event days</th>
              <th className="whitespace-nowrap px-2 font-semibold">Why late</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const inc = g.rows.filter((r) => !r.m.actual);
              const earliest = inc.length ? new Date(Math.min(...inc.map((r) => r.m.planned.getTime()))) : null;
              const latest = inc.length ? new Date(Math.max(...inc.map((r) => r.m.planned.getTime()))) : null;
              const collapsed = open[g.key] === false;
              return [
                <tr key={`g-${g.key}`} className="cursor-pointer border-t border-[#cfcdc6] bg-white hover:bg-[#f8f8f6]" onClick={() => setOpen((o) => ({ ...o, [g.key]: collapsed }))} data-testid={`cp-group-${g.key}`}>
                  <td className="pl-2 text-[#1d4f9e]">{collapsed ? '▸' : '▾'}</td>
                  <td colSpan={3} className="px-2 py-2 font-semibold text-[#1d4f9e]">{g.title} <span className="font-normal text-ink/50">· {g.rows.length}</span></td>
                  <td className="p-0">
                    <div className="relative h-[24px]" style={{ width: W }}>
                      {earliest && earliest < today && <span className="absolute top-[7px] h-[10px] bg-[#e0331f]" style={{ left: xOfDate(earliest), width: Math.max(2, xOfDate(today) - xOfDate(earliest)) }} />}
                      {latest && latest >= today && <span className="absolute top-[7px] h-[10px] bg-[#2fa84f]" style={{ left: xOfDate(today), width: Math.max(2, xOfDate(latest) - xOfDate(today)) }} />}
                      <span className="absolute inset-y-0 border-l border-dashed border-ink/60" style={{ left: xOfDate(today) }} />
                    </div>
                  </td>
                  <td colSpan={5} />
                </tr>,
                ...(collapsed ? [] : g.rows.map((r) => (
                  <tr key={`${g.key}-${r.j.id}-${r.m.key}`} className="border-t border-[#efede8] hover:bg-[#f8f8f6]">
                    <td className="pl-2"><span className="block h-3.5 w-3.5 border border-black/25" style={{ background: SQUARE[r.m.state] }} title={MS_STYLE[r.m.state].t} /></td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-[#1d4f9e]">{r.m.label}</td>
                    <td className="whitespace-nowrap px-2 text-ink/80">{r.exec}</td>
                    <td className="whitespace-nowrap px-2"><button type="button" className="font-semibold hover:underline" onClick={() => go('orders', r.j.orderId)}>{r.j.orderId.slice(-4)}::{(r.j.colourName.split(' ')[0] || '').slice(0, 3).toUpperCase()}::1</button> <span className="text-ink/50">{r.j.customerName.split(' ')[0]}</span></td>
                    <td className="p-0">
                      <div className="relative h-[22px]" style={{ width: W }}>
                        <span className="absolute inset-y-0 border-l border-dashed border-ink/40" style={{ left: xOfDate(today) }} />
                        <span className="absolute top-[5px] h-[12px] w-[7px]" style={{ left: xOfDate(r.m.planned) - 3, background: r.m.actual ? '#7a2020' : r.m.state === 'overdue' ? '#e0331f' : '#d63cc8' }} title={`Target ${day(r.m.planned)}`} />
                      </div>
                    </td>
                    <td className={cx('whitespace-nowrap px-2 tabular-nums', r.m.state === 'overdue' && 'font-semibold text-[#e0331f]')}>{r.m.planned.toLocaleDateString('en-IN')}</td>
                    <td className="whitespace-nowrap px-2 tabular-nums text-[#1d4f9e]">{r.expected ? r.expected.toLocaleDateString('en-IN') : '-'}</td>
                    <td className="whitespace-nowrap px-2 tabular-nums">{r.m.actual ? r.m.actual.toLocaleDateString('en-IN') : '-'}</td>
                    <td className={cx('whitespace-nowrap px-2 text-right font-semibold tabular-nums', r.days < 0 ? 'text-[#e0331f]' : 'text-ink')} data-testid={`inhand-${r.j.id}-${r.m.key}`}>{r.days}</td>
                    <td className="whitespace-nowrap px-2"><ReasonCell job={r.j} m={r.m} /></td>
                  </tr>
                ))),
              ];
            })}
            {!groups.length && <tr><td colSpan={10} className="p-6 text-center text-ink/55">No events.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="border-t border-[#efede8] px-3 py-2 text-[12px] text-ink/55">Target dates are planned back from the promised date and move with the plan. Event days: days left to the target; negative means late. A late step asks why: pick a reason code.</p>
      <LateAnalysis unexplained={unexplained} />
    </div>
  );
}

// ── Calendar, lines and standard minutes ─────────────────────────

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function CalendarSettings({ editable }: { editable: boolean }) {
  const { calendar, lines, sam } = useFactory();
  const [c, setC] = useState<WorkCalendar>(calendar ?? DEFAULT_CALENDAR);
  const [ls, setLs] = useState<Line[]>(Object.values(lines));
  const [s, setS] = useState<SamTable | null>(sam);
  const [hd, setHd] = useState({ date: '', name: '' });
  const [saved, setSaved] = useState('');
  const garments = s ? (Object.keys(s) as Job['garment'][]) : [];
  const flash = (t: string) => { setSaved(t); window.setTimeout(() => setSaved(''), 3000); };
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Section title="Working time" icon={<Clock className="h-4 w-4 text-[#257de0]" />}>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Start"><input type="time" value={c.start} disabled={!editable} onChange={(e) => setC({ ...c, start: e.target.value })} className={inputCls} data-testid="cal-start" /></Field>
          <Field label="End"><input type="time" value={c.end} disabled={!editable} onChange={(e) => setC({ ...c, end: e.target.value })} className={inputCls} data-testid="cal-end" /></Field>
          <Field label="Lunch (min)"><input type="number" value={c.lunchMin} disabled={!editable} onChange={(e) => setC({ ...c, lunchMin: Number(e.target.value) })} className={inputCls} data-testid="cal-lunch" /></Field>
        </div>
        <p className="mt-2 text-[13px] text-ink/65" data-testid="cal-minutes">{fmtMinutes(shiftMinutes(c))} of work per person a day.</p>
        <div className="mt-4 text-[13px] text-ink/70">Weekly off</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d, i) => (
            <button key={d} type="button" disabled={!editable} aria-pressed={c.weeklyOff.includes(i)} data-testid={`cal-off-${i}`}
              onClick={() => setC({ ...c, weeklyOff: c.weeklyOff.includes(i) ? c.weeklyOff.filter((x) => x !== i) : [...c.weeklyOff, i] })}
              className={cx('h-9 w-12 rounded-lg text-[13px]', c.weeklyOff.includes(i) ? 'bg-ink text-white' : 'bg-white ring-1 ring-[#e4e2dc]')}>{d}</button>
          ))}
        </div>
        <div className="mt-4">
          <Field label="Learning curve: efficiency on the first garment after a change of garment (%)">
            <input type="number" value={c.changeoverEff} disabled={!editable} onChange={(e) => setC({ ...c, changeoverEff: Number(e.target.value) })} className={cx(inputAuto, 'w-28')} data-testid="cal-changeover" />
          </Field>
        </div>
        {editable && <Btn variant="solid" className="mt-4" testId="cal-save" onClick={async () => { await saveCalendar(c); flash('Calendar saved. The plan has moved to match.'); }}>Save working time</Btn>}
      </Section>

      <Section title={`Holidays · ${Object.keys(c.holidays).length}`} icon={<CalendarDays className="h-4 w-4 text-[#6a4ce2]" />}>
        {editable && (
          <div className="mb-3 flex flex-wrap gap-2">
            <input type="date" value={hd.date} onChange={(e) => setHd({ ...hd, date: e.target.value })} className={inputAuto} aria-label="Holiday date" data-testid="hol-date" />
            <input value={hd.name} onChange={(e) => setHd({ ...hd, name: e.target.value })} placeholder="Name, e.g. Diwali" className={cx(inputAuto, 'min-w-0 flex-1')} aria-label="Holiday name" data-testid="hol-name" />
            <Btn disabled={!hd.date} testId="hol-add" onClick={async () => { const next = { ...c, holidays: { ...c.holidays, [hd.date]: hd.name.trim() || 'Holiday' } }; setC(next); setHd({ date: '', name: '' }); await saveCalendar(next); flash('Holiday added. The plan has moved to match.'); }}><Plus className="h-4 w-4" />Add</Btn>
          </div>
        )}
        <ul className="divide-y divide-[#f1efea] text-[14px]" data-testid="hol-list">
          {Object.entries(c.holidays).sort(([a], [b]) => a.localeCompare(b)).map(([d, n]) => (
            <li key={d} className="flex items-center justify-between py-2">
              <span>{new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {n}</span>
              {editable && <button type="button" aria-label={`Remove ${n}`} className="grid h-9 w-9 place-items-center rounded-lg text-ink/50 hover:bg-[#f6f5f2]" onClick={async () => { const h = { ...c.holidays }; delete h[d]; const next = { ...c, holidays: h }; setC(next); await saveCalendar(next); }}><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}
          {!Object.keys(c.holidays).length && <li className="py-2 text-ink/55">No holidays added.</li>}
        </ul>
      </Section>

      <LateCodesEditor editable={editable} />
      <Section title="Lines and their efficiency by garment" className="xl:col-span-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[14px]">
            <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Line</th><th className="font-normal">People</th><th className="font-normal">Overtime min/day</th><th className="font-normal">Default %</th>{garments.map((g) => <th key={g} className="font-normal capitalize">{g} %</th>)}<th className="text-right font-normal">Standard a day</th></tr></thead>
            <tbody>
              {ls.map((l, i) => (
                <tr key={l.id} className="border-t border-[#f1efea]">
                  <td className="py-2 pr-2"><input value={l.name} disabled={!editable} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} className={inputCls} /></td>
                  <td className="pr-2"><input type="number" value={l.people} disabled={!editable} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, people: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-20')} data-testid={`line-${l.id}-people`} /></td>
                  <td className="pr-2"><input type="number" min={0} step={15} value={l.overtime ?? 0} disabled={!editable} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, overtime: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-24')} data-testid={`line-${l.id}-overtime`} /></td>
                  <td className="pr-2"><input type="number" value={l.efficiency} disabled={!editable} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, efficiency: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-20')} /></td>
                  {garments.map((g) => (
                    <td key={g} className="pr-2"><input type="number" value={l.garmentEff?.[g] ?? ''} placeholder={String(l.efficiency)} disabled={!editable}
                      onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, garmentEff: { ...(y.garmentEff ?? {}), [g]: e.target.value === '' ? undefined : Number(e.target.value) } } : y)))} className={cx(inputAuto, 'w-20')} /></td>
                  ))}
                  <td className="text-right tabular-nums">{fmtMinutes(lineCapacity(l, c))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {s && (
        <Section title="Standard minutes per garment" className="xl:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-[14px]">
              <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Garment</th>{DEPTS.map((d) => <th key={d} className="font-normal">{DEPT_NAME[d]}</th>)}</tr></thead>
              <tbody>
                {garments.map((g) => (
                  <tr key={g} className="border-t border-[#f1efea]">
                    <td className="py-2 capitalize">{g}</td>
                    {DEPTS.map((d: Dept) => (
                      <td key={d} className="pr-2"><input type="number" value={s[g][d]} disabled={!editable} onChange={(e) => setS((x) => (x ? { ...x, [g]: { ...x[g], [d]: Number(e.target.value) } } : x))} className={cx(inputAuto, 'w-20')} data-testid={`sam-${g}-${d}`} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {editable && (
        <div className="flex items-center gap-3 xl:col-span-2">
          <Btn variant="brand" testId="plan-settings-save" onClick={async () => { await Promise.all([...ls.map((l) => saveLine(JSON.parse(JSON.stringify(l)))), ...(s ? [saveSam(s)] : [])]); flash('Lines and minutes saved. The board has re-planned.'); }}>Save lines and minutes</Btn>
        </div>
      )}
      {saved && <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-2.5 text-[14px] text-white shadow-lg" data-testid="cal-saved">{saved}</div>}
    </div>
  );
}

const styleImage = (j: Job) => catalogue.styles.find((s) => s.code === j.styleCode && s.garmentTypeId === j.garment)?.image;
const GARMENTS: Job['garment'][] = ['shirt', 'trouser', 'jacket'];
const dt = (d: Date) => d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** The what-if strip above the board: what is being tried, and the ways out. */
function WhatIfBar({ s, lines, editable, cal, onCompare, onRelease, onDiscard, onLive }: {
  s: Scenario; lines: Line[]; editable: boolean; cal: WorkCalendar; onCompare: () => void; onRelease: () => void; onDiscard: () => void; onLive: () => void;
}) {
  const [g, setG] = useState<Job['garment']>('shirt');
  const [due, setDue] = useState('');
  const [name, setName] = useState('');
  const setLine = (id: string, patch: Partial<{ people: number; overtime: number }>) => {
    const base = lines.find((l) => l.id === id)!;
    const cur = s.lines?.[id] ?? { people: base.people, overtime: base.overtime ?? 0 };
    void saveScenario({ ...s, lines: { ...(s.lines ?? {}), [id]: { ...cur, ...patch } } });
  };
  const n = Object.keys(s.tests ?? {}).length;
  return (
    <div className="mb-2 rounded-md border-2 border-dashed border-[#7b2fbe] bg-[#f7f1ff] px-3 py-2 text-[12px] text-[#3b1a66]" data-testid="whatif-bar">
      <div className="flex flex-wrap items-center gap-2">
        <FlaskConical className="h-4 w-4" />
        <b className="text-[13px]">What-if: {s.name}</b>
        <span className="text-[#3b1a66]/70">A copy. Nothing here changes the live plan until you release it.</span>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Btn size="sm" onClick={onCompare} testId="whatif-compare">Compare with live</Btn>
          {editable && <Btn size="sm" variant="solid" onClick={onRelease} testId="whatif-release">Release</Btn>}
          {editable && <Btn size="sm" onClick={onDiscard} testId="whatif-discard">Discard</Btn>}
          <Btn size="sm" variant="text" onClick={onLive} testId="whatif-live">Back to live plan</Btn>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
        {lines.map((l) => {
          const v = s.lines?.[l.id] ?? { people: l.people, overtime: l.overtime ?? 0 };
          return (
            <div key={l.id} className="flex items-end gap-2">
              <span className="pb-1.5 font-semibold">{l.name.split(' ·')[0]}</span>
              <label className="flex flex-col">Operators<input type="number" min={0} value={v.people} disabled={!editable} onChange={(e) => setLine(l.id, { people: Number(e.target.value) })} className="h-7 w-16 rounded border border-[#b9a3dc] bg-white px-1.5" data-testid={`wf-people-${l.id}`} /></label>
              <label className="flex flex-col">Overtime min/day<input type="number" min={0} step={15} value={v.overtime} disabled={!editable} onChange={(e) => setLine(l.id, { overtime: Number(e.target.value) })} className="h-7 w-20 rounded border border-[#b9a3dc] bg-white px-1.5" data-testid={`wf-ot-${l.id}`} /></label>
              {v.overtime > 120 && <span className="pb-1.5 text-[#b3261e]">Over 2 h a day: check the legal limit</span>}
            </div>
          );
        })}
        {editable && (
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!due) return; const id = `TEST-${n + 1}`; void saveScenario({ ...s, tests: { ...(s.tests ?? {}), [id]: { garment: g, dueDate: due, name: name.trim() || `Test order ${n + 1}` } } }); setName(''); }}>
            <span className="pb-1.5 font-semibold">Try a new order</span>
            <label className="flex flex-col">Garment<select value={g} onChange={(e) => setG(e.target.value as Job['garment'])} className="h-7 rounded border border-[#b9a3dc] bg-white px-1" data-testid="wf-test-garment">{GARMENTS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select></label>
            <label className="flex flex-col">Needed by<input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-7 rounded border border-[#b9a3dc] bg-white px-1" data-testid="wf-test-due" /></label>
            <label className="flex flex-col">Customer<input value={name} onChange={(e) => setName(e.target.value)} placeholder="optional" className="h-7 w-28 rounded border border-[#b9a3dc] bg-white px-1.5" /></label>
            <Btn size="sm" type="submit" disabled={!due} testId="wf-test-add"><Plus className="h-3.5 w-3.5" />Add</Btn>
          </form>
        )}
        <span className="pb-1.5 text-[#3b1a66]/70">{fmtMinutes(shiftMinutes(cal))} shift · test orders wait on the holding line; drag them on or use Plan waiting</span>
      </div>
    </div>
  );
}

/** Open, start or remove what-if copies of the plan. */
function WhatIfSheet({ current, editable, by, assign, onOpen, onClose }: {
  current: string | null; editable: boolean; by: string; assign: Record<string, Assignment>; onOpen: (id: string | null) => void; onClose: () => void;
}) {
  const scenarios = useFactory((s) => s.scenarios);
  const list = Object.values(scenarios).sort((a, b) => Number(!!a.released) - Number(!!b.released) || b.at.localeCompare(a.at));
  const [name, setName] = useState(`What-if ${list.length + 1}`);
  return (
    <Sheet open onClose={onClose} title="What-if planning" testId="whatif-sheet">
      <p className="text-[14px] text-ink/70">Try a change on a copy of the plan: move orders, add operators or overtime, or add a test order for a new quote or a rush. Compare it with the live plan, then release it or throw it away.</p>
      {editable && (
        <form className="mt-4 flex gap-2" onSubmit={async (e) => { e.preventDefault(); const s = await newScenario(name.trim() || 'What-if', assign, by); onOpen(s.id); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} aria-label="Name of the what-if" data-testid="whatif-name" />
          <Btn variant="solid" type="submit" testId="whatif-new"><FlaskConical className="h-4 w-4" />Copy the live plan</Btn>
        </form>
      )}
      <ul className="mt-5 divide-y divide-[#efede8] text-[14px]" data-testid="whatif-list">
        {current && <li className="py-2"><Btn size="sm" variant="text" onClick={() => onOpen(null)}>Back to the live plan</Btn></li>}
        {list.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-2.5" data-testid={`whatif-${s.id}`}>
            <div className="min-w-0 flex-1">
              <div className="font-medium">{s.name}{current === s.id && <span className="ml-2 text-[12px] text-[#7b2fbe]">open</span>}</div>
              <div className="text-[12px] text-ink/55">{s.by} · {day(s.at)}{s.released ? ` · released by ${s.released.by}, ${day(s.released.at)}` : ''}{Object.keys(s.tests ?? {}).length ? ` · ${Object.keys(s.tests ?? {}).length} test orders` : ''}</div>
            </div>
            {!s.released && <Btn size="sm" onClick={() => onOpen(s.id)} testId={`whatif-open-${s.id}`}>Open</Btn>}
            {editable && <Btn size="sm" variant="text" onClick={() => { void deleteScenario(s.id); if (current === s.id) onOpen(null); }} aria-label={`Delete ${s.name}`}><Trash2 className="h-4 w-4" /></Btn>}
          </li>
        ))}
        {!list.length && <li className="py-2 text-ink/55">No what-ifs yet.</li>}
      </ul>
    </Sheet>
  );
}

/** Live plan against the what-if, order by order. */
function CompareSheet({ c, jobs, lines, days, cal, name, onClose }: { c: Comparison; jobs: Record<string, Job>; lines: Line[]; days: Date[]; cal: WorkCalendar; name: string; onClose: () => void }) {
  const ln = (id?: string) => (id ? lines.find((l) => l.id === id)?.name.split(' ·')[0] ?? id : 'Holding');
  const when = (o?: number) => (o == null ? '—' : day(offsetToTime(o, days, cal)));
  const rows = c.rows.filter((r) => r.liveLine !== r.line || Math.abs((r.ready ?? 0) - (r.liveReady ?? 0)) > 0.05 || isTestJob(r.jobId))
    .sort((a, b) => ((a.ready ?? 99) - (a.liveReady ?? 99)) - ((b.ready ?? 99) - (b.liveReady ?? 99)));
  const box = (t: string, a: string, b: string, good: boolean | null, id: string) => (
    <div className="rounded-lg bg-[#f6f5f2] p-3" data-testid={id}><div className="text-[12px] text-ink/55">{t}</div><div className="mt-1 text-[18px] tabular-nums">{a} → <b className={good == null ? '' : good ? 'text-[#0a6b1a]' : 'text-[#c22f30]'}>{b}</b></div></div>
  );
  return (
    <Sheet open onClose={onClose} title={`Compare: live plan → ${name}`} wide testId="compare-sheet">
      <div className="grid gap-3 sm:grid-cols-3">
        {box('Late orders', String(c.liveLate), String(c.late), c.late === c.liveLate ? null : c.late < c.liveLate, 'cmp-late')}
        {box('Sewing load, days shown', `${c.liveLoad}%`, `${c.load}%`, null, 'cmp-load')}
        {box('Capacity a day', 'live', `${c.capacityChange >= 0 ? '+' : '−'}${fmtMinutes(Math.abs(c.capacityChange))}`, c.capacityChange === 0 ? null : c.capacityChange > 0, 'cmp-cap')}
      </div>
      <table className="mt-5 w-full text-[13px]" data-testid="compare-table">
        <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-[#e4e2dc]"><th className="py-1.5 font-normal">Order</th><th className="font-normal">Line</th><th className="font-normal">Ready (live → what-if)</th><th className="text-right font-normal">Change</th><th className="pl-3 font-normal">Promise</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const j = jobs[r.jobId];
            const d = r.ready != null && r.liveReady != null ? r.ready - r.liveReady : null;
            return (
              <tr key={r.jobId} className="border-b border-[#f1efea]" data-testid={`cmp-${r.jobId}`}>
                <td className="py-1.5">{isTestJob(r.jobId) ? <span className="text-[#7b2fbe]">{j?.customerName} (test, {j?.garment})</span> : <>{j?.orderId}<span className="text-ink/55"> · {j?.customerName}</span></>}</td>
                <td>{ln(r.liveLine)}{r.liveLine !== r.line && <> → <b>{ln(r.line)}</b></>}</td>
                <td className="tabular-nums">{when(r.liveReady)} → <span className={r.late ? 'font-semibold text-[#c22f30]' : ''}>{when(r.ready)}</span></td>
                <td className={cx('text-right tabular-nums', d == null ? 'text-ink/45' : d < 0 ? 'text-[#0a6b1a]' : 'text-[#c22f30]')}>{d == null ? (r.ready != null ? 'new' : 'off plan') : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} days`}</td>
                <td className="pl-3">{j ? day(j.dueDate) : ''}{r.late && <span className="ml-1 text-[#c22f30]">late</span>}</td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={5} className="py-3 text-ink/55">Nothing changes yet. Move orders, change operators or overtime, or add a test order.</td></tr>}
        </tbody>
      </table>
    </Sheet>
  );
}

/** Available to promise: the earliest a new garment could be ready on each line. */
function PromiseSheet({ jobs, lines, sam, assign, cal, what, onClose }: { jobs: Job[]; lines: Line[]; sam: SamTable; assign: Record<string, Assignment>; cal: WorkCalendar; what?: string; onClose: () => void }) {
  const [g, setG] = useState<Job['garment']>('shirt');
  const [wanted, setWanted] = useState('');
  const opts = useMemo(() => earliestReady(jobs, lines, sam, assign, new Date(), g, cal), [jobs, lines, sam, assign, g, cal]);
  const best = opts[0];
  const ok = best && wanted ? ymd(best.ready) <= wanted : null;
  return (
    <Sheet open onClose={onClose} title="Check a delivery date" testId="promise-sheet">
      <p className="text-[14px] text-ink/70">Before promising a date: if this garment were ordered now and put at the end of a line, when would it be ready after pattern, cutting, sewing, finishing and QC?{what ? ` Using the what-if “${what}”.` : ''}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {GARMENTS.map((x) => <button key={x} type="button" onClick={() => setG(x)} aria-pressed={g === x} data-testid={`promise-${x}`} className={cx('h-9 rounded-full px-4 text-[13px] capitalize', g === x ? 'bg-ink text-white' : 'bg-[#f3f1ec] text-ink')}>{x}</button>)}
        <label className="ml-auto flex items-center gap-2 text-[13px]">Customer wants it by<input type="date" value={wanted} onChange={(e) => setWanted(e.target.value)} className={cx(inputAuto, 'h-9')} data-testid="promise-wanted" /></label>
      </div>
      {best && (
        <div className={cx('mt-4 rounded-xl p-4', ok === false ? 'bg-[#fdeeee]' : 'bg-[#e4f6e7]')} data-testid="promise-best">
          <div className="text-[13px] text-ink/65">Earliest ready</div>
          <div className="text-[22px] font-semibold">{best.ready.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <div className="text-[13px] text-ink/70">on {lines.find((l) => l.id === best.line)?.name.split(' ·')[0]} · sewing {dt(best.start)} → {dt(best.end)}</div>
          {ok != null && <div className={cx('mt-1 text-[14px] font-medium', ok ? 'text-[#0a6b1a]' : 'text-[#b3261e]')} data-testid="promise-verdict">{ok ? 'Yes, that date can be promised.' : 'Not by then on the current plan. Try a what-if with overtime, or move another order.'}</div>}
        </div>
      )}
      <table className="mt-4 w-full text-[13px]"><tbody>
        {opts.map((o) => <tr key={o.line} className="border-b border-[#f1efea]"><td className="py-1.5">{lines.find((l) => l.id === o.line)?.name.split(' ·')[0]}</td><td>sewing starts {dt(o.start)}</td><td className="text-right">ready {day(o.ready)}</td></tr>)}
      </tbody></table>
    </Sheet>
  );
}

/** Daily production report (DPR), customer by customer, as FastReact's "DPR buyer wise". */
function DprSheet({ jobs, events, onClose }: { jobs: Record<string, Job>; events: Record<string, Record<string, JobEvent>>; onClose: () => void }) {
  const [date, setDate] = useState(ymd(new Date()));
  const [print, setPrint] = useState(false);
  const rows = Object.values(jobs).map((j) => {
    const evs = Object.values(events[j.id] ?? {}).filter((e) => ymd(new Date(e.at)) === date && (e.action === 'end' || e.action === 'pass' || e.action === 'fail'));
    return { j, evs, minutes: evs.reduce((s, e) => s + (e.minutes ?? 0), 0) };
  }).filter((r) => r.evs.length);
  const byCustomer = Array.from(new Set(rows.map((r) => r.j.customerName))).sort();
  const doneBy = Object.fromEntries(DEPTS.map((d) => [d, rows.reduce((s, r) => s + r.evs.filter((e) => e.dept === d && e.action !== 'fail').length, 0)]));
  const wip = Object.fromEntries(DEPTS.map((d) => [d, Object.values(jobs).filter((j) => j.stage === d).length]));
  const table = (
    <table className="w-full text-[12px]" data-testid="dpr-table">
      <thead className="text-left text-ink/55"><tr className="border-b border-[#cfcdc6]"><th className="py-1 font-normal">Customer · order</th><th className="font-normal">Garment</th><th className="font-normal">Done today</th><th className="text-right font-normal">Minutes</th><th className="pl-3 font-normal">Now at</th><th className="font-normal">Promised</th></tr></thead>
      <tbody>
        {byCustomer.map((cu) => [
          <tr key={cu}><td colSpan={6} className="pt-2 font-semibold">{cu}</td></tr>,
          ...rows.filter((r) => r.j.customerName === cu).map((r) => (
            <tr key={r.j.id} className="border-b border-[#f1efea]">
              <td className="py-1 pl-3 tabular-nums">{r.j.orderId}</td><td>{garmentLabel(r.j)}</td>
              <td>{r.evs.map((e) => `${DEPT_NAME[e.dept as Dept] ?? e.dept}${e.action === 'fail' ? ' (sent back)' : ''}${e.workerName ? `, ${e.workerName}` : ''}`).join(' · ')}</td>
              <td className="text-right tabular-nums">{r.minutes}</td><td className="pl-3">{STAGE_NAME[r.j.stage]}</td><td>{day(r.j.dueDate)}</td>
            </tr>
          )),
        ])}
        {!rows.length && <tr><td colSpan={6} className="py-3 text-ink/55">Nothing was finished on this day.</td></tr>}
      </tbody>
      <tfoot>
        <tr className="border-t-2 border-ink"><td className="py-1.5 font-semibold" colSpan={2}>Pieces done</td><td colSpan={4}>{DEPTS.map((d) => `${DEPT_NAME[d]} ${doneBy[d]}`).join(' · ')}</td></tr>
        <tr><td className="py-1 font-semibold" colSpan={2}>Work waiting now</td><td colSpan={4}>{DEPTS.map((d) => `${DEPT_NAME[d]} ${wip[d]}`).join(' · ')}</td></tr>
      </tfoot>
    </table>
  );
  return (
    <Sheet open onClose={onClose} title="Daily production report" wide testId="dpr-sheet">
      <div className="mb-3 flex items-center gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cx(inputAuto, 'h-9')} data-testid="dpr-date" aria-label="Day" />
        <span className="text-[13px] text-ink/60">{rows.length} orders moved · by customer</span>
        <Btn size="sm" className="ml-auto" onClick={() => setPrint(true)} testId="dpr-print"><Printer className="h-3.5 w-3.5" />Print</Btn>
      </div>
      {table}
      {print && <PrintPortal onDone={() => setPrint(false)}><div className="font-sans text-[9pt] text-black"><div className="mb-[3mm] flex justify-between border-b-2 border-black pb-[2mm]"><b className="text-[13pt] tracking-[0.2em]">EUDAEMON</b><span>Daily production report, by customer · {new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>{table}</div></PrintPortal>}
    </Sheet>
  );
}
