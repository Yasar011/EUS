// Late reason codes on the pre-production plan and on each order: pick why a
// step was late (with a suggestion from the data), then see the reasons added
// up, most days lost first, to fix the causes that cost the most.
import { AlertTriangle, CircleHelp, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAuth } from '../../auth';
import { clearLateReason, saveLateCodes, saveLateReason } from '../actions';
import { lateSummary, suggestReason } from '../late';
import { useFactory } from '../live';
import { DEFAULT_LATE_CODES, LATE_GROUP, type Job, type LateCode } from '../model';
import type { Milestone } from '../schedule';
import { BarChart, Btn, Section, Sheet, cx, day, inputCls, textareaCls } from './kit';

export const GROUP_COLOUR: Record<LateCode['group'], string> = { material: '#257de0', customer: '#d4498f', production: '#f47230', planning: '#6a4ce2', other: '#8a8a8a' };
export const useLateCodes = () => useFactory((s) => s.lateCodes) ?? DEFAULT_LATE_CODES;
/** Who may record a reason (the database rules say the same). */
export const canExplain = (role?: string) => role === 'admin' || role === 'planning' || role === 'merch' || role === 'founder';

const DAY = 86400000;
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const daysLateOf = (m: Milestone, now = new Date()) =>
  Math.max(0, Math.round(((m.actual ? startOf(m.actual) : startOf(now)).getTime() - startOf(m.planned).getTime()) / DAY));

/** The reason on a late step, or a button to give one. */
export function ReasonCell({ job, m, compact }: { job: Job; m: Milestone; compact?: boolean }) {
  const r = useFactory((s) => s.lateReasons[job.id]?.[m.key]);
  const codes = useLateCodes();
  const role = useAuth((s) => s.user?.role);
  const [open, setOpen] = useState(false);
  const late = m.state === 'overdue' || m.state === 'doneLate';
  if (!r && !late) return null;
  const c = r ? codes.find((x) => x.code === r.code) : undefined;
  const can = canExplain(role);
  return (
    <>
      {r ? (
        <button type="button" disabled={!can} onClick={() => setOpen(true)} data-testid={`reason-${job.id}-${m.key}`} title={r.note ?? c?.label}
          className="inline-flex max-w-[220px] items-center gap-1 rounded-full px-2 text-[11px] leading-[20px] text-white disabled:cursor-default" style={{ background: GROUP_COLOUR[c?.group ?? 'other'] }}>
          <b>{r.code}</b><span className="truncate">{compact ? '' : c?.label ?? ''}</span>
        </button>
      ) : can ? (
        <button type="button" onClick={() => setOpen(true)} data-testid={`why-${job.id}-${m.key}`}
          className="inline-flex items-center gap-1 rounded-full border border-[#e0331f] px-2 text-[11px] leading-[18px] text-[#c22f30] hover:bg-[#fdeeee]">
          <CircleHelp className="h-3 w-3" />Why late?
        </button>
      ) : <span className="text-[11px] text-ink/45">No reason yet</span>}
      {open && <ReasonSheet job={job} m={m} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReasonSheet({ job, m, onClose }: { job: Job; m: Milestone; onClose: () => void }) {
  const user = useAuth((s) => s.user)!;
  const { lateReasons, events, picks, fittings, requests } = useFactory();
  const codes = useLateCodes();
  const existing = lateReasons[job.id]?.[m.key];
  const suggested = useMemo(() => suggestReason(job, m.key, Object.values(events[job.id] ?? {}), Object.values(picks[job.id] ?? {}), Object.values(fittings[job.id] ?? {}), Object.values(requests)),
    [job, m.key, events, picks, fittings, requests]);
  const [code, setCode] = useState(existing?.code ?? suggested ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const days = daysLateOf(m);
  const needNote = code === 'OTH' && !note.trim();
  const groups = Array.from(new Set(codes.map((c) => c.group)));
  return (
    <Sheet open onClose={onClose} title={`Why late · ${m.label}`} testId="reason-sheet">
      <p className="text-[14px] text-ink/70">{job.orderId} · {job.customerName} · target {day(m.planned)}{m.actual ? `, done ${day(m.actual)}` : ', not done yet'} · <b className="text-[#c22f30]">{days} day{days === 1 ? '' : 's'} late</b></p>
      {suggested && <p className="mt-2 rounded-lg bg-[#eef3fb] px-3 py-2 text-[13px] text-[#1d4f9e]" data-testid="reason-suggested">Suggested from the records: <b>{codes.find((c) => c.code === suggested)?.label ?? suggested}</b></p>}
      <div className="mt-4 space-y-3" role="radiogroup" aria-label="Reason">
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.06em]" style={{ color: GROUP_COLOUR[g] }}>{LATE_GROUP[g]}</div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {codes.filter((c) => c.group === g).map((c) => (
                <label key={c.code} className={cx('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[14px]', code === c.code ? 'border-ink bg-[#f6f5f2]' : 'border-[#e4e2dc]')} data-testid={`reason-code-${c.code}`}>
                  <input type="radio" name="reason" checked={code === c.code} onChange={() => setCode(c.code)} />
                  <b className="w-9 text-[12px]">{c.code}</b>{c.label}{c.code === suggested && <span className="ml-auto text-[11px] text-[#1d4f9e]">suggested</span>}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <label className="mt-4 block text-[13px] text-ink/70">Note{code === 'OTH' ? ' (needed for Other)' : ' (optional)'}
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={cx(textareaCls, 'mt-1')} data-testid="reason-note" />
      </label>
      <div className="mt-5 flex gap-2">
        {existing && <Btn variant="text" onClick={async () => { await clearLateReason(job.id, m.key); onClose(); }} testId="reason-clear"><Trash2 className="h-4 w-4" />Remove</Btn>}
        <Btn className="ml-auto" onClick={onClose}>Cancel</Btn>
        <Btn variant="solid" disabled={!code || needNote} testId="reason-save" onClick={async () => {
          await saveLateReason(job.id, m.key, { code, note: note.trim() || undefined, by: user.name, at: new Date().toISOString(), daysLate: days, step: m.label, garment: job.garment, customer: job.customerName });
          onClose();
        }}>Save reason</Btn>
      </div>
    </Sheet>
  );
}

/** Why orders are late: reasons added up, most days lost first. */
export function LateAnalysis({ unexplained }: { unexplained: number }) {
  const reasons = useFactory((s) => s.lateReasons);
  const codes = useLateCodes();
  const [period, setPeriod] = useState<'30' | '90' | 'all'>('90');
  const since = period === 'all' ? undefined : new Date(Date.now() - Number(period) * DAY).toISOString();
  const s = lateSummary(reasons, codes, since);
  const top = s.stats[0];
  return (
    <div className="border-t border-[#cfcdc6] p-3" data-testid="late-analysis">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[14px] font-semibold text-ink">Why orders are late</span>
        <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className="h-8 rounded border border-[#cfcdc6] bg-white px-2 text-[12px]" aria-label="Period" data-testid="late-period">
          <option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option>
        </select>
        <span className="text-[12px] text-ink/65">{s.total} late steps explained · {s.days} days lost</span>
        {unexplained > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-[#fdeeee] px-2 text-[12px] leading-[22px] text-[#b3261e]" data-testid="late-unexplained"><AlertTriangle className="h-3.5 w-3.5" />{unexplained} late without a reason</span>}
      </div>
      {s.total ? (
        <div className="mt-3 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <div className="mb-1 text-[12px] text-ink/55">Days lost by reason</div>
            <BarChart horizontal data={s.stats.map((x) => ({ label: `${x.code} · ${x.label}`, value: x.days, color: GROUP_COLOUR[x.group] }))} format={(n) => `${n} d`} testId="late-chart" />
          </div>
          <div>
            <table className="w-full text-[12px]" data-testid="late-table">
              <thead className="text-left text-ink/55"><tr className="border-b border-[#e4e2dc]"><th className="py-1 font-normal">Reason</th><th className="text-right font-normal">Times</th><th className="text-right font-normal">Days lost</th><th className="text-right font-normal">Share</th></tr></thead>
              <tbody>{s.stats.map((x) => (
                <tr key={x.code} className="border-b border-[#f1efea]"><td className="py-1"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: GROUP_COLOUR[x.group] }} />{x.label}</td><td className="text-right tabular-nums">{x.count}</td><td className="text-right tabular-nums">{x.days}</td><td className="text-right tabular-nums">{s.days ? Math.round((x.days / s.days) * 100) : 0}%</td></tr>
              ))}</tbody>
            </table>
            {top && <p className="mt-2 text-[12px] text-ink/70" data-testid="late-top">Biggest cause: <b>{top.label}</b>, {top.days} days lost over {top.count} steps. Fixing this first saves the most time.</p>}
            <p className="mt-1 text-[12px] text-ink/55">By step: {Object.entries(s.byStep).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>
          </div>
        </div>
      ) : <p className="mt-2 text-[13px] text-ink/55">No reasons recorded in this period.</p>}
    </div>
  );
}

/** The list of reason codes (Calendar and lines). */
export function LateCodesEditor({ editable }: { editable: boolean }) {
  const saved = useLateCodes();
  const [d, setD] = useState<LateCode[] | null>(null);
  const list = d ?? saved;
  const [ok, setOk] = useState(false);
  const set = (i: number, patch: Partial<LateCode>) => setD(list.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  return (
    <Section title="Late reason codes" className="xl:col-span-2" aside="Planners and merchandisers pick one when a step is late">
      <table className="w-full text-[14px]" data-testid="late-codes">
        <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Code</th><th className="font-normal">Reason</th><th className="font-normal">Group</th><th /></tr></thead>
        <tbody>{list.map((c, i) => (
          <tr key={i} className="border-t border-[#f1efea]">
            <td className="py-1.5 pr-2"><input value={c.code} maxLength={4} disabled={!editable} onChange={(e) => set(i, { code: e.target.value.toUpperCase() })} className={cx(inputCls, 'w-20')} data-testid={`late-code-${i}`} /></td>
            <td className="pr-2"><input value={c.label} disabled={!editable} onChange={(e) => set(i, { label: e.target.value })} className={inputCls} /></td>
            <td className="pr-2"><select value={c.group} disabled={!editable} onChange={(e) => set(i, { group: e.target.value as LateCode['group'] })} className={inputCls}>{(Object.keys(LATE_GROUP) as LateCode['group'][]).map((g) => <option key={g} value={g}>{LATE_GROUP[g]}</option>)}</select></td>
            <td>{editable && <Btn size="sm" variant="text" onClick={() => setD(list.filter((_, k) => k !== i))} aria-label={`Remove ${c.code}`}><Trash2 className="h-4 w-4" /></Btn>}</td>
          </tr>
        ))}</tbody>
      </table>
      {editable && (
        <div className="mt-3 flex gap-2">
          <Btn size="sm" onClick={() => setD([...list, { code: '', label: '', group: 'other' }])} testId="late-code-add"><Plus className="h-4 w-4" />Add a code</Btn>
          <Btn size="sm" variant="solid" className="ml-auto" disabled={!d || list.some((c) => !c.code.trim() || !c.label.trim()) || new Set(list.map((c) => c.code)).size !== list.length} testId="late-codes-save"
            onClick={async () => { if (d) { await saveLateCodes(d); setD(null); setOk(true); window.setTimeout(() => setOk(false), 2500); } }}>Save codes</Btn>
        </div>
      )}
      {ok && <p className="mt-2 text-[13px] text-[#0a5d17]" role="status">Saved.</p>}
    </Section>
  );
}
