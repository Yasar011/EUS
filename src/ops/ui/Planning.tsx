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
  CalendarDays, CircleAlert, Clock, GripVertical, LocateFixed, Plus, Sparkles, Trash2, TriangleAlert,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { saveAssign, saveCalendar, saveLine, saveSam } from '../actions';
import { fmtMinutes } from '../flow';
import {
  DEFAULT_CALENDAR, DEPTS, DEPT_COLOUR, DEPT_NAME, garmentLabel, shiftMinutes, type Dept, type Job, type Line, type PickLine, type SamTable, type WorkCalendar,
} from '../model';
import { useFactory } from '../live';
import {
  autoPlan, buildPlan, calendarDays, criticalPath, deptCapacity, lineCapacity, moveJob, offsetToTime, remaining, ymd, type Bar, type Milestone,
} from '../schedule';
import { Btn, Field, PageHead, STATUS, Section, cx, day, inputAuto, inputCls } from './kit';
import { useDashMotion } from './motion';
import { can, useNav } from './Workspace';

type View = 'board' | 'critical' | 'calendar';
type ColourBy = 'status' | 'garment' | 'customer';
const ZOOM = { weeks: 46, days: 110, hours: 260 } as const;
const OFF_W = 18; // px for a day off
const STATE_FILL: Record<Bar['state'], string> = { ok: '#3f3f3f', risk: STATUS.warning, late: STATUS.critical };
// FastReact's board colours: grey on time, pale blue up to 5 days late, blue
// beyond, yellow when a pre-production event (here: material) is late, and a
// red border for a problem in production (rework).
const FR = { onTime: '#8a9097', lateLight: '#8fc1f0', late: '#2a6fc9', preprod: '#fbb315', wip: '#dc3c3d' };
const GARMENT_FILL: Record<Job['garment'], string> = { shirt: '#257de0', trouser: '#00b894', jacket: '#f47230' };
const CUSTOMER_FILL = ['#257de0', '#f47230', '#00b894', '#6a4ce2', '#ee7fac', '#008a17', '#f2a600', '#8a5a3c'];
const textOn = (hex: string) => (['#fbb315', '#f2a600', '#ee7fac', '#8fc1f0'].includes(hex) ? '#111111' : '#ffffff');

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
  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root, view);
  return (
    <div data-testid="planning" ref={root}>
      <PageHead title="Planning" sub="Plan board, critical path and the working calendar."
        actions={
          <div className="flex rounded-full bg-white p-1 ring-1 ring-[#e4e2dc]" role="tablist">
            {(['board', 'critical', 'calendar'] as View[]).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={`plan-view-${v}`}
                className={cx('h-9 rounded-full px-4 text-[13px]', view === v ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink')}>
                {{ board: 'Plan board', critical: 'Critical path', calendar: 'Calendar and lines' }[v]}
              </button>
            ))}
          </div>
        } />
      {view === 'board' && <Board editable={editable} />}
      {view === 'critical' && <CriticalBoard />}
      {view === 'calendar' && <CalendarSettings editable={editable} />}
    </div>
  );
}

function Board({ editable }: { editable: boolean }) {
  const { jobs, lines, sam, assign, picks, calendar } = useFactory();
  const go = useNav((s) => s.go);
  const cal = calendar ?? DEFAULT_CALENDAR;
  const [horizon, setHorizon] = useState(15);
  const [zoom, setZoom] = useState<keyof typeof ZOOM>('days');
  const [colourBy, setColourBy] = useState<ColourBy>('status');
  const [drag, setDrag] = useState<{ jobId: string; x: number; y: number } | null>(null);
  const [tip, setTip] = useState<{ jobId: string; x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ jobId: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('scroll', close, true); };
  }, [menu]);
  const scroller = useRef<HTMLDivElement>(null);
  const today = useMemo(() => new Date(), []);
  const lineList = Object.values(lines);
  const sewing = lineList.filter((l) => l.dept === 'sewing');
  const jobList = Object.values(jobs);
  const plan = useMemo(() => (sam ? buildPlan(jobList, lineList, sam, assign, today, horizon, cal) : null), [jobList, lineList, sam, assign, today, horizon, cal]);
  const DAY_W = ZOOM[zoom];

  // Calendar columns: working days full width, days off narrow and shaded.
  const cols = useMemo(() => {
    if (!plan) return [];
    const all = calendarDays(plan.days[0], plan.days[plan.days.length - 1], cal);
    let x = 0;
    return all.map((d) => { const c = { ...d, x, w: d.work ? DAY_W : OFF_W }; x += c.w; return c; });
  }, [plan, cal, DAY_W]);
  const workIdx = useMemo(() => cols.filter((c) => c.work), [cols]);
  const width = cols.length ? cols[cols.length - 1].x + cols[cols.length - 1].w : 0;
  const xOf = (offset: number) => {
    if (!workIdx.length) return 0;
    const i = Math.floor(offset);
    if (i >= workIdx.length) return width + (offset - workIdx.length) * DAY_W;
    if (i < 0) return offset * DAY_W;
    return workIdx[i].x + (offset - i) * DAY_W;
  };
  useEffect(() => { scroller.current?.scrollTo({ left: 0 }); }, [zoom]);

  if (!sam || !plan) return <p className="text-[14px] text-ink/60">Planning settings are missing. The admin can add lines under Calendar and lines.</p>;

  const late = plan.bars.filter((b) => b.state === 'late').length;
  const risk = plan.bars.filter((b) => b.state === 'risk').length;
  const learningN = plan.bars.filter((b) => b.learning).length;
  const openIds = new Set(jobList.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered').map((j) => j.id));
  const customers = Array.from(new Set(plan.bars.map((b) => jobs[b.jobId].customerName))).sort();
  const frFill = (b: Bar) => {
    const mat = material(picks[b.jobId]);
    if (mat === 'missing' || (mat === 'waiting' && b.start < 1)) return FR.preprod;
    const late = b.ready - b.due;
    if (late > 5) return FR.late;
    if (late > 0) return FR.lateLight;
    return FR.onTime;
  };
  const fill = (b: Bar) => colourBy === 'status' ? frFill(b) : colourBy === 'garment' ? GARMENT_FILL[jobs[b.jobId].garment] : CUSTOMER_FILL[customers.indexOf(jobs[b.jobId].customerName) % CUSTOMER_FILL.length];

  function drop(jobId: string, clientX: number, clientY: number) {
    const hit = document.elementFromPoint(clientX, clientY);
    const strip = hit?.closest<HTMLElement>('[data-seqline]');
    if (strip && editable) {
      const chips = Array.from(strip.querySelectorAll<HTMLElement>('[data-chip]')).filter((c) => c.dataset.chip !== jobId);
      const index = chips.filter((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2 < clientY - r.height || (Math.abs(r.top + r.height / 2 - clientY) <= r.height && r.left + r.width / 2 < clientX); }).length;
      void saveAssign(moveJob(assign, jobId, strip.dataset.seqline!, index, openIds));
      return;
    }
    const el = hit?.closest<HTMLElement>('[data-line]');
    if (!el || !editable) return;
    const line = el.dataset.line!;
    const rect = el.getBoundingClientRect();
    const px = clientX - rect.left;
    const index = plan!.bars.filter((b) => b.line === line && b.jobId !== jobId && (xOf(b.start) + xOf(b.end)) / 2 < px).length;
    void saveAssign(moveJob(assign, jobId, line, index, openIds));
  }

  const startDrag = (jobId: string) => (e: React.PointerEvent) => {
    if (e.button === 2) return; // right click opens the menu instead
    if (!editable) { go('orders', jobs[jobId]?.orderId ?? null); return; }
    e.preventDefault();
    e.stopPropagation();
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
      else go('orders', jobs[jobId]?.orderId ?? null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const tipBar = tip ? plan.bars.find((b) => b.jobId === tip.jobId) : undefined;
  const tipJob = tip ? jobs[tip.jobId] : undefined;
  const months = cols.reduce<{ label: string; x: number; w: number }[]>((acc, c) => {
    const label = c.date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const last = acc[acc.length - 1];
    if (last && last.label === label) last.w += c.w; else acc.push({ label, x: c.x, w: c.w });
    return acc;
  }, []);
  const hours = (() => { const s = Number(cal.start.split(':')[0]) + 1; const e = Number(cal.end.split(':')[0]); return Array.from({ length: Math.max(0, e - s + 1) }, (_, i) => s + i); })();
  const span = shiftMinutes(cal) + cal.lunchMin;
  const startMin = Number(cal.start.split(':')[0]) * 60 + Number(cal.start.split(':')[1] || 0);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-white p-1 ring-1 ring-[#e4e2dc]" aria-label="Zoom">
          {(Object.keys(ZOOM) as (keyof typeof ZOOM)[]).map((z) => (
            <button key={z} type="button" onClick={() => setZoom(z)} aria-pressed={zoom === z} data-testid={`zoom-${z}`}
              className={cx('h-8 rounded-md px-3 text-[13px]', zoom === z ? 'bg-brand text-ink' : 'text-ink/65')}>{{ weeks: 'Weeks', days: 'Days', hours: 'Hours' }[z]}</button>
          ))}
        </div>
        <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className={cx(inputAuto, 'h-10 text-[13px]')} aria-label="Days shown">
          {[10, 15, 25, 40].map((n) => <option key={n} value={n}>{n} working days</option>)}
        </select>
        <select value={colourBy} onChange={(e) => setColourBy(e.target.value as ColourBy)} className={cx(inputAuto, 'h-10 text-[13px]')} aria-label="Colour strips by" data-testid="colour-by">
          <option value="status">Colour by status</option><option value="garment">Colour by garment</option><option value="customer">Colour by customer</option>
        </select>
        <Btn size="sm" onClick={() => scroller.current?.scrollTo({ left: Math.max(0, xOf(plan.days.length ? 0 : 0) - 40), behavior: 'smooth' })}><LocateFixed className="h-4 w-4" />Today</Btn>
        <div className="ml-auto" />
        {editable && <Btn variant="brand" disabled={!plan.unplanned.length} onClick={() => saveAssign(autoPlan(jobList, lineList, sam, assign, today, cal))} testId="auto-plan"><Sparkles className="h-4 w-4" />Plan {plan.unplanned.length || ''} waiting</Btn>}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink/70" aria-label="Key">
        {colourBy === 'status' ? (<>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: FR.onTime }} /><Clock className="h-3.5 w-3.5" />On time</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: FR.onTime, boxShadow: `inset 0 -3px 0 ${STATUS.warning}` }} /><TriangleAlert className="h-3.5 w-3.5" />Under a day spare · {risk}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: FR.lateLight }} /><CircleAlert className="h-3.5 w-3.5" />Late up to 5 days</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: FR.late }} />Late over 5 days · {late} late</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: FR.preprod }} />Material late</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ boxShadow: `inset 0 0 0 2.5px ${FR.wip}` }} />Rework</span>
        </>) : colourBy === 'garment' ? (Object.keys(GARMENT_FILL) as Job['garment'][]).map((g) => (
          <span key={g} className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: GARMENT_FILL[g] }} />{g[0].toUpperCase() + g.slice(1)}</span>
        )) : <span>Each customer has a colour; late and at-risk orders keep their red or amber edge.</span>}
        <span className="inline-flex items-center gap-1.5"><span className="font-semibold text-[#dc3c3d]">0012</span>Red number = learning curve · {learningN}</span>
        <span className="inline-flex items-center gap-1.5">{(['issued', 'waiting', 'missing'] as Material[]).map((m) => <span key={m} className="h-2.5 w-2.5 rounded-full" style={{ background: MAT[m].c }} />)}Material</span>
        <span className="inline-flex items-center gap-1.5"><span className="text-[11px] text-ink">▼</span>Promised</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px] bg-[#dc3c3d]" />Now</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 bg-[repeating-linear-gradient(135deg,#e7e5e0_0_3px,#f6f5f2_3px_6px)]" />Day off</span>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[#ebe9e4] bg-white" data-anim="card">
        <div className="flex">
          {/* Frozen line column */}
          <div className="z-10 w-[230px] shrink-0 border-r border-[#ebe9e4] bg-white">
            <div className="h-[58px] border-b border-[#ebe9e4] px-3 py-2 text-[11px] text-ink/55">Line · capacity a day<br /><span className="text-ink/40">{cal.start}–{cal.end}, lunch {cal.lunchMin} min</span></div>
            {sewing.map((l) => {
              const loadAvg = Math.round(plan.load[l.id].slice(0, 5).reduce((s, m) => s + m, 0) / Math.max(1, 5 * plan.capacity[l.id]) * 100);
              return (
                <div key={l.id} className="h-[146px] border-b border-[#ebe9e4] px-3 py-3 last:border-0">
                  <div className="text-[14px] font-medium text-ink">{l.name}</div>
                  <div className="mt-0.5 text-[12px] text-ink/55">{l.people} people · {fmtMinutes(lineCapacity(l, cal))} standard a day</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(Object.keys(GARMENT_FILL) as Job['garment'][]).map((g) => (
                      <span key={g} className="rounded bg-[#f3f1ec] px-1.5 text-[11px] leading-[18px] text-ink/70">{g} {l.garmentEff?.[g] ?? l.efficiency}%</span>
                    ))}
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#f1efea]" title={`Next 5 days ${loadAvg}% loaded`}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, loadAvg)}%`, background: loadAvg > 100 ? STATUS.critical : DEPT_COLOUR.sewing }} />
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink/50">Next 5 days {loadAvg}% loaded</div>
                </div>
              );
            })}
          </div>
          {/* Scrolling time area */}
          <div className="flex-1 overflow-x-auto" ref={scroller} data-testid="board">
            <div style={{ width }} className="relative">
              <div className="relative h-[22px] border-b border-[#f1efea] text-[11px] font-medium text-ink/70">
                {months.map((m) => <div key={m.label} className="absolute top-0 truncate px-2 leading-[22px]" style={{ left: m.x, width: m.w }}>{m.label}</div>)}
              </div>
              <div className="relative h-[36px] border-b border-[#ebe9e4] text-[11px]">
                {cols.map((c) => (
                  <div key={ymd(c.date)} className={cx('absolute top-0 h-full border-l border-[#f1efea] px-1', !c.work && 'bg-[repeating-linear-gradient(135deg,#e7e5e0_0_3px,#f6f5f2_3px_6px)]', ymd(c.date) === ymd(today) && 'bg-[#fff6d6]')}
                    style={{ left: c.x, width: c.w }} title={c.name}>
                    {c.work ? (
                      <>
                        <div className="text-ink/75">{c.date.toLocaleDateString('en-IN', { weekday: zoom === 'weeks' ? 'narrow' : 'short' })} {c.date.getDate()}</div>
                        {zoom === 'hours' && (
                          <div className="relative h-3 text-[9px] text-ink/45">
                            {hours.map((h) => <span key={h} className="absolute" style={{ left: ((h * 60 - startMin) / span) * DAY_W - 6 }}>{h > 12 ? h - 12 : h}{h >= 12 ? 'p' : 'a'}</span>)}
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
              {sewing.map((l) => {
                const bars = plan.bars.filter((b) => b.line === l.id);
                const cap = plan.capacity[l.id];
                return (
                  <div key={l.id} className="relative h-[146px] border-b border-[#ebe9e4] last:border-0">
                    <div className="absolute inset-x-0 top-0 h-[96px]" data-line={l.id} data-testid={`line-${l.id}`}>
                      {cols.map((c) => (
                        <div key={ymd(c.date)} className={cx('absolute inset-y-0 border-l border-[#f4f2ee]', !c.work && 'z-[2] bg-[repeating-linear-gradient(135deg,rgba(225,222,215,.85)_0_3px,rgba(246,245,242,.85)_3px_6px)]')} style={{ left: c.x, width: c.w }} />
                      ))}
                      {zoom === 'hours' && workIdx.map((c) => hours.map((h) => <div key={`${ymd(c.date)}-${h}`} className="absolute inset-y-0 border-l border-dashed border-[#f1efea]" style={{ left: c.x + ((h * 60 - startMin) / span) * DAY_W }} />))}
                      {bars.map((b, i) => {
                        const j = jobs[b.jobId];
                        const x1 = xOf(b.start), x2 = xOf(b.end);
                        const w = Math.max(8, x2 - x1 - 2);
                        const f = fill(b);
                        const mat = material(picks[b.jobId]);
                        const top = i % 2 ? 50 : 10;
                        return (
                          <div key={b.jobId} onPointerDown={startDrag(b.jobId)} onContextMenu={(e) => { e.preventDefault(); setTip(null); setMenu({ jobId: b.jobId, x: e.clientX, y: e.clientY }); }} data-testid={`bar-${b.jobId}`} data-state={b.state} data-learning={b.learning || undefined}
                            onPointerEnter={(e) => !drag && setTip({ jobId: b.jobId, x: e.clientX, y: e.clientY })} onPointerMove={(e) => !drag && setTip({ jobId: b.jobId, x: e.clientX, y: e.clientY })} onPointerLeave={() => setTip(null)}
                            className={cx('absolute z-[1] flex cursor-grab touch-none select-none items-center overflow-hidden rounded-[4px] text-[11px] leading-tight shadow-[0_1px_2px_rgba(0,0,0,.15)]', drag?.jobId === b.jobId && 'opacity-40')}
                            style={{ left: x1 + 1, width: w, top, height: 34, background: f, color: textOn(f),
                              boxShadow: j.rework ? `inset 0 0 0 2.5px ${FR.wip}` : colourBy !== 'status' && b.state !== 'ok' ? `inset 0 -3px 0 ${STATE_FILL[b.state]}` : colourBy === 'status' && b.state === 'risk' ? `inset 0 -3px 0 ${STATUS.warning}` : undefined }}>
                            {b.progress > 0 && <span className="absolute inset-y-0 left-0 bg-white/30" style={{ width: `${b.progress * 100}%` }} aria-hidden />}
                            <span className="relative ml-1 h-2 w-2 shrink-0 rounded-full ring-1 ring-white/70" style={{ background: MAT[mat].c }} aria-label={MAT[mat].t} />
                            {w > 44 && (
                              <span className="relative truncate px-1.5">
                                <b className={cx('font-semibold', b.learning && '!text-[#ffd9d9] underline decoration-[#dc3c3d] decoration-2')} style={b.learning && textOn(f) === '#111111' ? { color: '#c22f30' } : undefined}>{j.orderId.slice(-4)}</b>
                                {w > 90 && <> {j.customerName.split(' ')[0]}</>}
                                {w > 150 && <span className="opacity-80"> · {j.garment}</span>}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {bars.map((b, i) => b.due >= 0 && b.due <= plan.days.length && (
                        <span key={`d-${b.jobId}`} className="pointer-events-none absolute z-[3] -translate-x-1/2 text-[10px] leading-none" style={{ left: xOf(b.due), top: (i % 2 ? 50 : 10) - 9, color: b.state === 'late' ? STATUS.critical : '#3f3f3f' }} aria-hidden>▼</span>
                      ))}
                      <span className="pointer-events-none absolute inset-y-0 z-[3] w-[2px] bg-[#dc3c3d]" style={{ left: xOf(plan.bars.length ? 0 : 0) + (cols.find((c) => ymd(c.date) === ymd(today))?.work ? (DAY_W * (Math.max(0, Math.min(1, ((today.getHours() * 60 + today.getMinutes()) - startMin) / span)))) : 0) }} aria-hidden />
                    </div>
                    {/* Line load per day */}
                    <div className="absolute inset-x-0 top-[96px] h-[20px] border-t border-[#f1efea]">
                      {workIdx.map((c, d) => {
                        const pct = Math.round(((plan.load[l.id][d] ?? 0) / (cap || 1)) * 100);
                        return (
                          <div key={ymd(c.date)} className="absolute inset-y-0 flex items-center justify-center text-[10px] tabular-nums"
                            style={{ left: c.x, width: c.w, background: pct > 100 ? '#fdeeee' : pct ? `rgba(0,184,148,${Math.min(0.55, pct / 180)})` : 'transparent', color: pct > 100 ? '#9b2c1f' : pct > 70 ? '#ffffff' : '#5f5f5f' }}
                            title={`${fmtMinutes(plan.load[l.id][d] ?? 0)} of ${fmtMinutes(cap)}`}>{pct ? `${pct}%` : ''}</div>
                        );
                      })}
                    </div>
                    {/* Running order */}
                    <div className="absolute inset-x-0 top-[116px] flex h-[30px] items-center gap-1 overflow-hidden border-t border-[#f1efea] px-2" data-seqline={l.id} data-testid={`seq-${l.id}`}>
                      {bars.map((b, i) => (
                        <button key={b.jobId} type="button" data-chip={b.jobId} onPointerDown={startDrag(b.jobId)} onContextMenu={(e) => { e.preventDefault(); setMenu({ jobId: b.jobId, x: e.clientX, y: e.clientY }); }} data-testid={`chip-${b.jobId}`}
                          className={cx('inline-flex h-6 shrink-0 touch-none select-none items-center gap-1 rounded border border-[#e4e2dc] bg-white pl-0 pr-2 text-[11px] text-ink', editable && 'cursor-grab', drag?.jobId === b.jobId && 'opacity-40')}>
                          <span className="h-full w-1 rounded-l" style={{ background: fill(b) }} aria-hidden />
                          <span className="text-ink/45">{i + 1}</span>
                          <span className={cx('tabular-nums', b.learning && 'font-semibold text-[#c22f30]')}>{jobs[b.jobId].orderId.slice(-4)}</span>
                          <span>{jobs[b.jobId].customerName.split(' ')[0]}</span>
                        </button>
                      ))}
                      {!bars.length && <span className="text-[11px] text-ink/45">Empty. Drag an order here.</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title={`Order book: not yet planned · ${plan.unplanned.length}`} aside={editable ? 'Drag onto a line, or Plan waiting' : undefined}>
          <ul className="space-y-2" data-testid="unplanned">
            {plan.unplanned.map((id) => {
              const j = jobs[id];
              const mat = material(picks[id]);
              return (
                <li key={id} onPointerDown={startDrag(id)} className="flex cursor-grab touch-none select-none items-center gap-3 rounded-lg border border-[#ebe9e4] px-3 py-2.5 text-[14px]" data-testid={`unplanned-${id}`}>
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
      </div>

      {tip && tipBar && tipJob && !drag && (
        <div className="pointer-events-none fixed z-50 w-[280px] rounded-xl border border-[#ebe9e4] bg-white p-3 text-[12px] shadow-xl" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: Math.min(tip.y + 14, window.innerHeight - 230) }} data-testid="bar-tip">
          <div className="flex items-center justify-between gap-2"><b className="text-[14px] font-semibold text-ink">{tipJob.orderId}</b><span style={{ color: STATE_FILL[tipBar.state] === '#3f3f3f' ? '#0a7d1d' : STATE_FILL[tipBar.state] }}>{{ ok: 'On track', risk: 'At risk', late: 'Late' }[tipBar.state]}</span></div>
          <div className="mt-0.5 text-ink/70">{tipJob.customerName} · {garmentLabel(tipJob)} · {tipJob.colourName}</div>
          <dl className="mt-2 grid grid-cols-[92px_1fr] gap-y-1 text-ink/80">
            <dt className="text-ink/50">Sewing left</dt><dd>{fmtMinutes(tipBar.minutes)} standard</dd>
            <dt className="text-ink/50">Efficiency</dt><dd>{tipBar.eff}%{tipBar.learning ? ' · learning curve' : ''}</dd>
            <dt className="text-ink/50">Start</dt><dd>{offsetToTime(tipBar.start, plan.days, cal).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</dd>
            <dt className="text-ink/50">Sewn by</dt><dd>{offsetToTime(tipBar.end, plan.days, cal).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</dd>
            <dt className="text-ink/50">Ready</dt><dd>{day(offsetToTime(tipBar.ready, plan.days, cal))}</dd>
            <dt className="text-ink/50">Promised</dt><dd>{day(tipJob.dueDate)}</dd>
            <dt className="text-ink/50">Material</dt><dd style={{ color: MAT[material(picks[tipJob.id])].c === '#fbb315' ? '#8a6100' : MAT[material(picks[tipJob.id])].c }}>{MAT[material(picks[tipJob.id])].t}</dd>
          </dl>
          <div className="mt-2 text-ink/45">Tap to open the order; drag to move it.</div>
        </div>
      )}
      {menu && jobs[menu.jobId] && (
        <div role="menu" className="fixed z-50 w-[240px] overflow-hidden rounded-xl border border-[#ebe9e4] bg-white py-1.5 text-[13px] shadow-xl" style={{ left: Math.min(menu.x, window.innerWidth - 250), top: Math.min(menu.y, window.innerHeight - 320) }}
          onPointerDown={(e) => e.stopPropagation()} data-testid="bar-menu">
          <div className="px-3 pb-1.5 pt-1 text-[12px] text-ink/55">{menu.jobId} · {jobs[menu.jobId].customerName.split(' ')[0]}</div>
          {(() => {
            const id = menu.jobId;
            const a = assign[id];
            const item = (label: string, onClick: () => void, testId: string, disabled = false) => (
              <button key={testId} type="button" role="menuitem" disabled={disabled} data-testid={testId} onClick={() => { setMenu(null); onClick(); }}
                className="block w-full px-3 py-2 text-left hover:bg-[#f6f5f2] disabled:text-ink/35">{label}</button>
            );
            const set = (patch: Partial<NonNullable<typeof a>> | null) => {
              const next = { ...assign };
              if (patch === null) delete next[id]; else next[id] = { ...(a ?? { line: sewing[0].id, seq: 999 }), ...patch };
              void saveAssign(JSON.parse(JSON.stringify(next)));
            };
            return [
              item('Open the order', () => go('orders', jobs[id].orderId), 'menu-open'),
              ...(editable ? [
                ...sewing.filter((l) => l.id !== a?.line).map((l) => item(`Move to ${l.name.split(' ·')[0]}`, () => void saveAssign(moveJob(assign, id, l.id, 999, openIds)), `menu-move-${l.id}`)),
                ...(a ? [item('Move to the front of its line', () => void saveAssign(moveJob(assign, id, a.line, 0, openIds)), 'menu-front')] : []),
                ...(a ? [
                  item(a.startup === true ? '✓ Start-up curve on' : 'Start-up curve on', () => set({ startup: true }), 'menu-startup-on'),
                  item(a.startup === false ? '✓ Start-up curve off' : 'Start-up curve off', () => set({ startup: false }), 'menu-startup-off'),
                  item(a.startup === undefined ? '✓ Start-up curve automatic' : 'Start-up curve automatic', () => { const next = { ...assign, [id]: { line: a.line, seq: a.seq } }; void saveAssign(next); }, 'menu-startup-auto'),
                  item('Take off the plan', () => set(null), 'menu-unplan'),
                ] : []),
              ] : []),
            ];
          })()}
        </div>
      )}
      {drag && <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-md bg-ink px-3 py-1.5 text-[12px] text-white shadow-lg" style={{ left: drag.x, top: drag.y }}>{drag.jobId}</div>}
    </>
  );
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

// ── Critical path board ───────────────────────────────────────────

const MS_STYLE: Record<Milestone['state'], { bg: string; fg: string; t: string }> = {
  done: { bg: '#e4f6e7', fg: '#0a6b1a', t: 'Done' }, doneLate: { bg: '#fde3e3', fg: '#a12626', t: 'Done late' },
  overdue: { bg: '#dc3c3d', fg: '#ffffff', t: 'Overdue' }, soon: { bg: '#fff1c2', fg: '#7a5a00', t: 'Due soon' }, later: { bg: '#f3f2ef', fg: '#6b6b6b', t: 'Planned' },
};

function CriticalBoard() {
  const { jobs, events, lines, sam, picks, calendar } = useFactory();
  const go = useNav((s) => s.go);
  const cal = calendar ?? DEFAULT_CALENDAR;
  const now = useMemo(() => new Date(), []);
  if (!sam) return null;
  const open = Object.values(jobs).filter((j) => j.stage !== 'delivered').sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const rows = open.map((j) => {
    const evs = Object.values(events[j.id] ?? {}).sort((a, b) => a.at.localeCompare(b.at));
    const fabric = Object.values(picks[j.id] ?? {}).find((p) => p.code.startsWith('FAB-'))?.takenAt;
    const cp = criticalPath(j, evs, Object.values(lines), sam, now, fabric, cal);
    // Days in hand: until the next step that is not done yet (negative = overdue).
    const next = cp.find((m) => !m.actual);
    const inHand = next ? Math.round((new Date(next.planned.getFullYear(), next.planned.getMonth(), next.planned.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000) : null;
    return { j, cp, next, inHand };
  }).sort((a, b) => (a.inHand ?? 999) - (b.inHand ?? 999));
  const heads = rows[0]?.cp.map((m) => m.label) ?? ['Fabric issued', 'Pattern made', 'Cut', 'Sewn', 'Finished', 'Passed QC', 'Delivered'];
  return (
    <Section title={`Critical path · ${open.length} open orders`} aside="Most urgent first. Days in hand to the next step; red is overdue.">
      <div className="mb-3 flex flex-wrap gap-3 text-[12px]">
        {(Object.keys(MS_STYLE) as Milestone['state'][]).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm" style={{ background: MS_STYLE[k].bg, outline: k === 'later' ? '1px solid #e4e2dc' : undefined }} />{MS_STYLE[k].t}</span>)}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-separate border-spacing-[3px] text-[12px]" data-testid="critical-board">
          <thead><tr className="text-left text-ink/55"><th className="px-2 font-normal">Order</th><th className="px-2 font-normal">Next step</th><th className="px-2 text-right font-normal">Days in hand</th>{heads.map((h) => <th key={h} className="px-2 font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(({ j, cp, next, inHand }) => (
              <tr key={j.id}>
                <td className="whitespace-nowrap rounded-md bg-white px-2 py-1.5">
                  <button type="button" onClick={() => go('orders', j.orderId)} className="text-left hover:underline">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: DEPT_COLOUR[j.stage] }} />
                    <b className="font-medium tabular-nums">{j.orderId}</b><span className="block text-ink/55">{j.customerName.split(' ')[0]} · {j.garment}</span>
                  </button>
                </td>
                <td className="whitespace-nowrap rounded-md bg-white px-2 py-1.5 text-ink/80">{next?.label ?? 'Done'}</td>
                <td className={cx('whitespace-nowrap rounded-md bg-white px-2 py-1.5 text-right text-[14px] font-semibold tabular-nums', inHand !== null && inHand < 0 ? 'text-[#c22f30]' : 'text-ink')} data-testid={`inhand-${j.id}`}>{inHand ?? '—'}</td>
                {cp.map((m) => (
                  <td key={m.key} className="whitespace-nowrap rounded-md px-2 py-1.5" style={{ background: MS_STYLE[m.state].bg, color: MS_STYLE[m.state].fg }} title={`${m.label}: plan ${day(m.planned)}${m.actual ? `, done ${day(m.actual)}` : ''}`}>
                    <div className="font-medium">{m.actual ? day(m.actual) : day(m.planned)}</div>
                    <div className="opacity-75">{m.actual ? `plan ${day(m.planned)}` : MS_STYLE[m.state].t}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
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

      <Section title="Lines and their efficiency by garment" className="xl:col-span-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[14px]">
            <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Line</th><th className="font-normal">People</th><th className="font-normal">Default %</th>{garments.map((g) => <th key={g} className="font-normal capitalize">{g} %</th>)}<th className="text-right font-normal">Standard a day</th></tr></thead>
            <tbody>
              {ls.map((l, i) => (
                <tr key={l.id} className="border-t border-[#f1efea]">
                  <td className="py-2 pr-2"><input value={l.name} disabled={!editable} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} className={inputCls} /></td>
                  <td className="pr-2"><input type="number" value={l.people} disabled={!editable} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, people: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-20')} data-testid={`line-${l.id}-people`} /></td>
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
