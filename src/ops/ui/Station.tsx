// A department's screen on the floor. Pick who is working (or scan their
// badge), then scan the job card: first scan starts the clock, the next scan
// stops it and sends the garment to the next department.
import { CircleAlert, CircleCheck, FileText, Play, RotateCcw, Square, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth';
import { useTechPack } from '../../components/TechPack';
import { qcFail, scan } from '../actions';
import { daysToDue, fmtMinutes } from '../flow';
import { DEPTS, DEPT_NAME, parseQr, type Dept, type Job, type Worker, garmentLabel } from '../model';
import { useFactory } from '../live';
import { Btn, PageHead, Pill, Scanner, Section, Sheet, StateTag, cx, day, inputCls } from './kit';
import { can } from './Workspace';

type Flash = { ok: boolean; text: string } | null;

export default function Station() {
  const user = useAuth((s) => s.user)!;
  const fixed = (DEPTS as string[]).includes(user.role) ? (user.role as Dept) : null;
  const [deptPick, setDeptPick] = useState<Dept>('sewing');
  const dept = fixed ?? deptPick;
  const { jobs, workers, picks } = useFactory();
  const [workerId, setWorkerId] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [qcJob, setQcJob] = useState<Job | null>(null);
  const [now, setNow] = useState(Date.now());
  const allowed = can.work(user.role, dept);

  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 20000); return () => window.clearInterval(t); }, []);
  useEffect(() => { setWorkerId(null); }, [dept]);
  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setFlash(null), 6000); return () => window.clearTimeout(t); }, [flash]);

  const team = Object.values(workers).filter((w) => w.active && w.dept === dept).sort((a, b) => a.name.localeCompare(b.name));
  const worker = workerId ? workers[workerId] : undefined;
  const here = Object.values(jobs).filter((j) => j.stage === dept);
  const running = here.filter((j) => j.running).sort((a, b) => a.running!.startedAt.localeCompare(b.running!.startedAt));
  const waiting = here.filter((j) => !j.running).sort((a, b) => Number(!!b.rework) - Number(!!a.rework) || a.dueDate.localeCompare(b.dueDate));

  const today = new Date().toDateString();
  const doneToday = useMemo(() => {
    const out: Record<string, { pieces: number; minutes: number }> = {};
    Object.values(useFactory.getState().events).forEach((evs) => Object.values(evs).forEach((e) => {
      if (e.dept === dept && (e.action === 'end' || e.action === 'pass') && new Date(e.at).toDateString() === today && e.workerName) {
        const r = (out[e.workerName] ??= { pieces: 0, minutes: 0 });
        r.pieces++; r.minutes += e.minutes ?? 0;
      }
    }));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dept, jobs, today]);

  async function act(job: Job, who = worker) {
    if (!allowed) { setFlash({ ok: false, text: 'This account can only look at this department.' }); return; }
    // In QC, ending is a decision: pass or send back.
    if (dept === 'qc' && job.running && job.stage === 'qc') { setQcJob(job); return; }
    const r = await scan(job, dept, who, user.name);
    setFlash({ ok: r.ok, text: r.message });
  }

  function onCode(text: string) {
    const q = parseQr(text);
    if (!q) { setFlash({ ok: false, text: `“${text}” is not an Eos code.` }); return; }
    if (q.kind === 'worker') {
      const w = workers[q.id];
      if (!w) { setFlash({ ok: false, text: `No worker ${q.id}.` }); return; }
      if (w.dept !== dept) { setFlash({ ok: false, text: `${w.name} works in ${w.dept}, not ${DEPT_NAME[dept].toLowerCase()}.` }); return; }
      setWorkerId(w.id);
      setFlash({ ok: true, text: `${w.name}, now scan the job card.` });
      return;
    }
    if (q.kind === 'stock') { setFlash({ ok: false, text: 'That is a stock label. Scan the job card.' }); return; }
    const job = jobs[q.id];
    if (!job) { setFlash({ ok: false, text: `No job ${q.id}.` }); return; }
    void act(job);
  }

  return (
    <div data-testid={`station-${dept}`}>
      <PageHead
        title={DEPT_NAME[dept]}
        sub={allowed ? 'Choose who is working, then scan the job card. Scan again when the work is done.' : 'View only.'}
        actions={!fixed && (
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Department">
            {DEPTS.map((d) => (
              <button key={d} type="button" role="tab" aria-selected={d === dept} onClick={() => setDeptPick(d)} data-testid={`dept-${d}`}
                className={cx('h-9 border px-3 text-[13px]', d === dept ? 'border-ink bg-ink text-white' : 'border-line text-ink/75 hover:border-ink')}>
                {DEPT_NAME[d]}
              </button>
            ))}
          </div>
        )}
      />

      {allowed && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Section title="1  Who is working">
            <div className="flex flex-wrap gap-2" data-testid="workers">
              {team.map((w) => (
                <button key={w.id} type="button" onClick={() => setWorkerId(w.id === workerId ? null : w.id)} aria-pressed={w.id === workerId} data-testid={`worker-${w.id}`}
                  className={cx('inline-flex h-12 items-center gap-2 border px-4 text-[15px]', w.id === workerId ? 'border-ink bg-ink text-white' : 'border-line text-ink hover:border-ink')}>
                  <UserRound className="h-4 w-4" strokeWidth={1.5} />{w.name}
                </button>
              ))}
              {!team.length && <p className="text-[14px] text-ink/60">No one in this department yet. The admin adds people under People.</p>}
            </div>
            <p className="mt-3 text-[13px] text-ink/55">Or scan your badge.</p>
          </Section>
          <Section title="2  Scan the job card">
            <Scanner onCode={onCode} label="Scan with camera" />
          </Section>
        </div>
      )}

      {flash && (
        <div role="status" data-testid="flash"
          className={cx('mt-6 flex items-center gap-3 px-5 py-4 text-[16px]', flash.ok ? 'bg-[#ecf8ee] text-[#0a5d17]' : 'bg-[#fdeeee] text-[#9b2c1f]')}>
          {flash.ok ? <CircleCheck className="h-5 w-5 shrink-0" /> : <CircleAlert className="h-5 w-5 shrink-0" />}{flash.text}
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <Section title={`Working now · ${running.length}`}>
          <JobList jobs={running} now={now} picks={picks} dept={dept} empty="Nothing running."
            action={(j) => allowed && <Btn size="sm" variant="solid" onClick={() => act(j, workers[j.running!.workerId])} testId={`end-${j.id}`}><Square className="h-3.5 w-3.5" />{dept === 'qc' ? 'Check done' : 'End'}</Btn>} />
        </Section>
        <Section title={`Waiting here · ${waiting.length}`} aside="Rework first, then the earliest promise">
          <JobList jobs={waiting} now={now} picks={picks} dept={dept} empty="Nothing waiting."
            action={(j) => allowed && <Btn size="sm" disabled={!worker} title={worker ? '' : 'Choose who is working first'} onClick={() => act(j)} testId={`start-${j.id}`}><Play className="h-3.5 w-3.5" />Start</Btn>} />
        </Section>
      </div>

      <Section title="Done today" className="mt-8">
        {Object.keys(doneToday).length ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {Object.entries(doneToday).map(([n, r]) => (
              <div key={n} className="border border-rule p-4"><div className="text-[14px] text-ink">{n}</div><div className="mt-1 text-[13px] text-ink/60">{r.pieces} {r.pieces === 1 ? 'piece' : 'pieces'} · {fmtMinutes(r.minutes)}</div></div>
            ))}
          </div>
        ) : <p className="text-[14px] text-ink/55">Nothing finished yet today.</p>}
      </Section>

      <QcSheet job={qcJob} onClose={() => setQcJob(null)} onDone={(t) => { setQcJob(null); setFlash(t); }} worker={qcJob?.running ? workers[qcJob.running.workerId] : undefined} />
    </div>
  );
}

function JobList({ jobs, now, action, empty, picks, dept }: {
  jobs: Job[]; now: number; action: (j: Job) => React.ReactNode; empty: string; picks: Record<string, Record<string, { taken: number; qty: number; missing?: boolean; code: string }>>; dept: Dept;
}) {
  const openTp = useTechPack((s) => s.open);
  if (!jobs.length) return <p className="text-[14px] text-ink/55">{empty}</p>;
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {jobs.map((j) => {
        const d = daysToDue(j.dueDate, new Date());
        const p = Object.values(picks[j.id] ?? {});
        const fabricIn = p.filter((x) => x.code.startsWith('FAB-')).every((x) => x.taken >= x.qty);
        return (
          <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-testid={`job-${j.id}`}>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                <span className="tabular-nums">{j.id}</span>
                {j.rework && <Pill tone="brand"><RotateCcw className="mr-1 h-3 w-3" />Rework</Pill>}
              </div>
              <div className="mt-0.5 text-[13px] text-ink/65">
                {garmentLabel(j)} · {j.colourName} · {j.customerName.split(' ')[0]}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[12px] text-ink/60">
                <span>Due {day(j.dueDate)}</span>
                <StateTag state={d < 0 ? 'late' : d <= 2 ? 'risk' : 'ok'} />
                {j.running && <span data-testid={`timer-${j.id}`}>{j.running.workerName} · {fmtMinutes(Math.max(0, Math.round((now - new Date(j.running.startedAt).getTime()) / 60000)))}</span>}
                {dept === 'cutting' && !fabricIn && <span className="text-[#9b2c1f]">Fabric not yet issued by stores</span>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Btn size="sm" variant="text" onClick={() => openTp(j.orderId)} testId={`tp-${j.id}`}><FileText className="h-4 w-4" strokeWidth={1.5} />Tech pack</Btn>
              {action(j)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function QcSheet({ job, onClose, onDone, worker }: { job: Job | null; onClose: () => void; onDone: (f: Flash) => void; worker?: Worker }) {
  const user = useAuth((s) => s.user)!;
  const [fail, setFail] = useState(false);
  const [to, setTo] = useState<Dept>('sewing');
  const [note, setNote] = useState('');
  useEffect(() => { setFail(false); setNote(''); }, [job]);
  if (!job) return null;
  return (
    <Sheet open onClose={onClose} title={`Check ${job.id}`} testId="qc-sheet">
      <p className="text-[14px] text-ink/70">{garmentLabel(job)} for {job.customerName}. Use the QC page of the tech pack as the checklist.</p>
      {!fail ? (
        <div className="mt-6 flex gap-3">
          <Btn variant="solid" testId="qc-pass" onClick={async () => { const r = await scan(job, 'qc', worker, user.name); onDone({ ok: r.ok, text: r.ok ? `${job.id} passed. Ready for the customer.` : r.message }); }}>
            <CircleCheck className="h-4 w-4" />Pass
          </Btn>
          <Btn testId="qc-fail" onClick={() => setFail(true)}><RotateCcw className="h-4 w-4" />Send back</Btn>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <label className="block text-[13px] text-ink/70">Send back to
            <select value={to} onChange={(e) => setTo(e.target.value as Dept)} className={cx(inputCls, 'mt-1.5')} data-testid="qc-to">
              {DEPTS.filter((d) => d !== 'qc').map((d) => <option key={d} value={d}>{DEPT_NAME[d]}</option>)}
            </select>
          </label>
          <label className="block text-[13px] text-ink/70">What needs fixing
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={cx(inputCls, 'mt-1.5 h-auto py-2')} data-testid="qc-note" />
          </label>
          <Btn variant="solid" disabled={!note.trim()} testId="qc-send" onClick={async () => { await qcFail(job, to, note.trim(), user.name); onDone({ ok: true, text: `${job.id} sent back to ${DEPT_NAME[to].toLowerCase()}: ${note.trim()}` }); }}>
            Send back
          </Btn>
        </div>
      )}
    </Sheet>
  );
}
