// Planning board, in the spirit of FastReact: each sewing line is a row, each
// order a bar whose length is its standard minutes over the line's capacity.
// Drag a bar to another line or position; the board re-plans at once and every
// screen sees it. Red = will be late, amber = less than a day spare.
import { CircleAlert, Clock, GripVertical, Settings2, Sparkles, TriangleAlert } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { saveAssign, saveLine, saveSam } from '../actions';
import { DEPTS, DEPT_NAME, type Dept, type Job, type Line, type SamTable, garmentLabel } from '../model';
import { useFactory } from '../live';
import { autoPlan, buildPlan, deptCapacity, lineCapacity, moveJob, remaining, type Bar } from '../schedule';
import { fmtMinutes } from '../flow';
import { Btn, PageHead, STATUS, Section, Sheet, cx, day, inputAuto, inputCls } from './kit';
import { can, useNav } from './Workspace';

const DAY_W = 120; // px per working day
const BAR_FILL: Record<Bar['state'], string> = { ok: '#3f3f3f', risk: STATUS.warning, late: STATUS.critical };
const BAR_TEXT: Record<Bar['state'], string> = { ok: '#ffffff', risk: '#0b0b0b', late: '#ffffff' };

export default function Planning() {
  const user = useAuth((s) => s.user)!;
  const editable = can.plan(user.role);
  const { jobs, lines, sam, assign } = useFactory();
  const go = useNav((s) => s.go);
  const [horizon, setHorizon] = useState(12);
  const [settings, setSettings] = useState(false);
  const [drag, setDrag] = useState<{ jobId: string; x: number; y: number } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const today = useMemo(() => new Date(), []);
  const lineList = Object.values(lines);
  const sewing = lineList.filter((l) => l.dept === 'sewing');
  const jobList = Object.values(jobs);
  const plan = useMemo(() => (sam ? buildPlan(jobList, lineList, sam, assign, today, horizon) : null), [jobList, lineList, sam, assign, today, horizon]);
  if (!sam || !plan) return <p className="text-[14px] text-ink/60">Planning settings are missing. The admin can add lines under Settings.</p>;

  const late = plan.bars.filter((b) => b.state === 'late').length;
  const risk = plan.bars.filter((b) => b.state === 'risk').length;
  const openIds = new Set(jobList.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered').map((j) => j.id));

  function drop(jobId: string, clientX: number, clientY: number) {
    const hit = document.elementFromPoint(clientX, clientY);
    // Dropped on a running-order strip: place it among the chips.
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
    const offset = (clientX - rect.left + el.scrollLeft) / DAY_W;
    const index = plan!.bars.filter((b) => b.line === line && b.jobId !== jobId && (b.start + b.end) / 2 < offset).length;
    void saveAssign(moveJob(assign, jobId, line, index, openIds));
  }

  const startDrag = (jobId: string) => (e: React.PointerEvent) => {
    if (!editable) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const start = { x: e.clientX, y: e.clientY };
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) moved = true;
      if (moved) setDrag({ jobId, x: ev.clientX, y: ev.clientY });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (moved) drop(jobId, ev.clientX, ev.clientY);
      else go('orders', jobs[jobId]?.orderId ?? null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div data-testid="planning">
      <PageHead title="Planning" sub="Sewing lines over the next working days. Drag an order to move it; tap it to open the order."
        actions={<>
          <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className={inputAuto} aria-label="Days shown">
            {[12, 18, 24, 36].map((n) => <option key={n} value={n}>{n} working days</option>)}
          </select>
          {editable && <Btn onClick={() => setSettings(true)} testId="plan-settings"><Settings2 className="h-4 w-4" strokeWidth={1.5} />Lines and minutes</Btn>}
          {editable && <Btn variant="solid" disabled={!plan.unplanned.length} onClick={() => saveAssign(autoPlan(jobList, lineList, sam, assign, today))} testId="auto-plan"><Sparkles className="h-4 w-4" />Plan {plan.unplanned.length || ''} waiting</Btn>}
        </>} />

      <div className="mb-5 flex flex-wrap items-center gap-5 text-[13px] text-ink/75" aria-label="Key">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-r-[3px]" style={{ background: BAR_FILL.ok }} /><Clock className="h-3.5 w-3.5" />On track</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-r-[3px]" style={{ background: BAR_FILL.risk }} /><TriangleAlert className="h-3.5 w-3.5" />At risk · {risk}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-r-[3px]" style={{ background: BAR_FILL.late }} /><CircleAlert className="h-3.5 w-3.5" />Late · {late}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px] bg-ink" />Promised date</span>
        <span className="text-ink/55">Lighter part of a bar = already sewn</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#ebe9e4] bg-white" ref={board} data-testid="board">
        <div style={{ width: 220 + DAY_W * plan.days.length }}>
          <div className="flex border-b border-rule text-[11px] text-ink/60">
            <div className="sticky left-0 z-10 w-[220px] shrink-0 bg-white px-3 py-2">Line · capacity a day</div>
            {plan.days.map((d, i) => (
              <div key={i} style={{ width: DAY_W }} className={cx('shrink-0 border-l border-rule px-1.5 py-2', d.getDay() === 6 && 'bg-[#faf9f7]')}>
                <div className="text-ink/80">{d.toLocaleDateString('en-IN', { weekday: 'short' })}</div>{day(d)}
              </div>
            ))}
          </div>
          {sewing.map((l) => {
            const bars = plan.bars.filter((b) => b.line === l.id);
            const cap = plan.capacity[l.id];
            return (
              <div key={l.id} className="border-b border-rule last:border-0">
                <div className="flex">
                  <div className="sticky left-0 z-10 w-[220px] shrink-0 border-r border-rule bg-white px-3 py-3">
                    <div className="text-[14px] text-ink">{l.name}</div>
                    <div className="text-[12px] text-ink/55">{l.people} people · {l.efficiency}% · {fmtMinutes(cap)}</div>
                  </div>
                  <div className="relative h-[100px] flex-1" data-line={l.id} data-testid={`line-${l.id}`}
                    style={{ backgroundImage: `repeating-linear-gradient(to right, transparent 0 ${DAY_W - 1}px, #efeeec ${DAY_W - 1}px ${DAY_W}px)` }}>
                    {bars.map((b, i) => {
                      const j = jobs[b.jobId];
                      const w = Math.max(10, (b.end - b.start) * DAY_W - 2);
                      const top = 8 + (i % 3) * 30;
                      const label = `${j.id.slice(-6, -2)} · ${j.customerName.split(' ')[0]}${b.state === 'late' ? ' · late' : b.state === 'risk' ? ' · at risk' : ''}`;
                      const inside = w >= 96;
                      return (
                        <div key={b.jobId} onPointerDown={startDrag(b.jobId)} data-testid={`bar-${b.jobId}`} data-state={b.state}
                          title={`${j.id} · ${j.customerName} · ${garmentLabel(j)}\nSewing ${fmtMinutes(b.minutes)} left · ready ${day(plan.days[Math.min(plan.days.length - 1, Math.floor(b.ready))] ?? today)} · promised ${day(j.dueDate)}`}
                          className={cx('absolute flex cursor-grab touch-none select-none items-center text-[11px] leading-tight', drag?.jobId === b.jobId && 'opacity-40')}
                          style={{ left: b.start * DAY_W + 1, top, height: 24 }}>
                          <span className="relative flex h-full items-center overflow-hidden rounded-r-[4px]" style={{ width: w, background: BAR_FILL[b.state], color: BAR_TEXT[b.state] }}>
                            {b.progress > 0 && <span className="absolute inset-y-0 left-0 bg-white/35" style={{ width: `${b.progress * 100}%` }} aria-hidden />}
                            {inside && <span className="relative truncate px-1.5">{label}</span>}
                          </span>
                        </div>
                      );
                    })}
                    {bars.map((b, i) => b.due >= 0 && b.due <= plan.days.length && (
                      <span key={`d-${b.jobId}`} className="pointer-events-none absolute w-[2px] bg-ink" style={{ left: b.due * DAY_W, top: 4 + (i % 3) * 30, height: 32 }} aria-hidden />
                    ))}
                  </div>
                </div>
                <div className="flex text-[10px]">
                  <div className="sticky left-0 z-10 w-[220px] shrink-0 border-r border-rule bg-white px-3 py-1 text-ink/50">Loaded</div>
                  {plan.load[l.id].map((m, d) => {
                    const pct = Math.round((m / (cap || 1)) * 100);
                    return (
                      <div key={d} style={{ width: DAY_W, background: pct > 100 ? '#fdeeee' : `rgba(63,63,63,${Math.min(0.5, pct / 220)})` }}
                        className={cx('shrink-0 border-l border-rule px-1.5 py-1 tabular-nums', pct > 55 ? 'text-white' : 'text-ink/60', pct > 100 && '!text-[#9b2c1f]')}
                        title={`${fmtMinutes(m)} of ${fmtMinutes(cap)}`}>{pct ? `${pct}%` : ''}</div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 border-t border-rule px-3 py-2" data-seqline={l.id} data-testid={`seq-${l.id}`}>
                  <span className="mr-1 text-[11px] text-ink/50">Running order</span>
                  {bars.map((b, i) => {
                    const j = jobs[b.jobId];
                    return (
                      <button key={b.jobId} type="button" data-chip={b.jobId} onPointerDown={startDrag(b.jobId)} data-testid={`chip-${b.jobId}`}
                        className={cx('inline-flex h-8 touch-none select-none items-center gap-1.5 border border-rule bg-white pl-0 pr-2.5 text-[12px] text-ink', editable && 'cursor-grab', drag?.jobId === b.jobId && 'opacity-40')}>
                        <span className="h-full w-1.5" style={{ background: BAR_FILL[b.state] }} aria-hidden />
                        <span className="tabular-nums text-ink/55">{i + 1}</span>
                        <span className="tabular-nums">{j.id.slice(-6, -2)}</span>
                        <span>{j.customerName.split(' ')[0]}</span>
                        {b.state !== 'ok' && <span style={{ color: b.state === 'late' ? STATUS.critical : '#8a6100' }}>{b.state === 'late' ? 'late' : 'at risk'}</span>}
                      </button>
                    );
                  })}
                  {!bars.length && <span className="text-[12px] text-ink/45">Empty. Drag an order here.</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title={`Waiting to be planned · ${plan.unplanned.length}`} aside={editable ? 'Drag onto a line, or use Plan waiting' : undefined}>
          <ul className="space-y-2" data-testid="unplanned">
            {plan.unplanned.map((id) => {
              const j = jobs[id];
              return (
                <li key={id} onPointerDown={startDrag(id)} className="flex cursor-grab touch-none select-none items-center gap-3 border border-rule px-3 py-2.5 text-[14px]" data-testid={`unplanned-${id}`}>
                  <GripVertical className="h-4 w-4 text-ink/40" aria-hidden />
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
          <DeptLoad jobs={jobList} lines={lineList} sam={sam} />
        </Section>
      </div>

      {drag && (
        <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 bg-ink px-3 py-1.5 text-[12px] text-white shadow-lg" style={{ left: drag.x, top: drag.y }}>{drag.jobId}</div>
      )}
      <SettingsSheet open={settings} onClose={() => setSettings(false)} lines={lineList} sam={sam} />
    </div>
  );
}

function DeptLoad({ jobs, lines, sam }: { jobs: Job[]; lines: Line[]; sam: SamTable }) {
  return (
    <table className="w-full text-[14px]" data-testid="dept-load">
      <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-2 font-normal">Department</th><th className="text-right font-normal">Jobs here</th><th className="text-right font-normal">Work queued</th><th className="text-right font-normal">Days of work</th></tr></thead>
      <tbody>
        {DEPTS.map((d) => {
          const here = jobs.filter((j) => j.stage === d);
          const mins = here.reduce((s, j) => s + remaining(j, d, sam), 0);
          const days = mins / deptCapacity(lines, d);
          return (
            <tr key={d} className="border-b border-rule">
              <td className="py-2">{DEPT_NAME[d]}</td>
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

function SettingsSheet({ open, onClose, lines, sam }: { open: boolean; onClose: () => void; lines: Line[]; sam: SamTable }) {
  const [draft, setDraft] = useState<SamTable>(sam);
  const [ls, setLs] = useState<Line[]>(lines);
  const [saved, setSaved] = useState(false);
  if (!open) return null;
  const garments = Object.keys(draft) as (keyof SamTable)[];
  return (
    <Sheet open onClose={() => { setSaved(false); onClose(); }} title="Lines and minutes" wide testId="plan-settings-sheet">
      <Section title="Lines">
        <table className="w-full text-[14px]">
          <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Line</th><th className="font-normal">People</th><th className="font-normal">Minutes a day each</th><th className="font-normal">Efficiency %</th><th className="text-right font-normal">Capacity</th></tr></thead>
          <tbody>
            {ls.map((l, i) => (
              <tr key={l.id} className="border-t border-rule">
                <td className="py-2 pr-2"><input value={l.name} onChange={(e) => setLs((x) => x.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} className={inputCls} /></td>
                {(['people', 'minutesPerDay', 'efficiency'] as const).map((k) => (
                  <td key={k} className="pr-2"><input type="number" value={l[k]} onChange={(e) => setLs((x) => x.map((y, n) => (n === i ? { ...y, [k]: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-24')} data-testid={`line-${l.id}-${k}`} /></td>
                ))}
                <td className="text-right tabular-nums">{fmtMinutes(lineCapacity(l))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section title="Standard minutes per garment" className="mt-8">
        <table className="w-full text-[14px]">
          <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Garment</th>{DEPTS.map((d) => <th key={d} className="font-normal">{DEPT_NAME[d]}</th>)}</tr></thead>
          <tbody>
            {garments.map((g) => (
              <tr key={g} className="border-t border-rule">
                <td className="py-2 capitalize">{g}</td>
                {DEPTS.map((d: Dept) => (
                  <td key={d} className="pr-2"><input type="number" value={draft[g][d]} onChange={(e) => setDraft((x) => ({ ...x, [g]: { ...x[g], [d]: Number(e.target.value) } }))} className={cx(inputAuto, 'w-20')} data-testid={`sam-${g}-${d}`} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <div className="mt-6 flex items-center gap-3">
        <Btn variant="solid" testId="plan-settings-save" onClick={async () => { await Promise.all([...ls.map(saveLine), saveSam(draft)]); setSaved(true); }}>Save</Btn>
        {saved && <span className="text-[13px] text-[#0a5d17]" role="status">Saved. The board has re-planned.</span>}
      </div>
    </Sheet>
  );
}
