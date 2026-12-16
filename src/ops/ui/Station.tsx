// A department's screen on the floor. A worker scans their badge (or taps their
// name) and gets their own dashboard: what they did today and this week, the
// job they are on, and big buttons to report a machine, ask for a needle or
// supplies, apply for leave or raise a complaint. Scanning a job card starts
// it; scanning it again ends it and sends it on (after sewing it shows in QC).
import {
  BadgeIndianRupee, CircleAlert, CircleCheck, FileText, Hammer, LogOut, MessageSquareWarning, Plane, Play, RotateCcw, ScanLine, Square, Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { useTechPack } from '../../components/TechPack';
import { qcFail, scan } from '../actions';
import { daysToDue, fmtMinutes } from '../flow';
import { people } from '../kpis';
import { payRulesOf, payWeek, weekOf } from '../pay';
import {
  ALTER_NAME, DEFAULT_RATES, DEPTS, DEPT_COLOUR, DEPT_NAME, REQUEST_NAME, ROLE_NAME, parseQr, type Dept, type Job, type RequestType, type Worker, garmentLabel,
} from '../model';
import { useFactory } from '../live';
import { REQUEST_COLOUR, RequestSheet } from './Inbox';
import { Avatar, Btn, PageHead, Pill, Scanner, Section, Sheet, StateTag, Stat, cx, day, inputCls, inr, time, textareaCls } from './kit';
import { useDashMotion } from './motion';
import { can } from './Workspace';

type Flash = { ok: boolean; text: string } | null;
const IDLE_MS = 2 * 60 * 1000;

export default function Station() {
  const user = useAuth((s) => s.user)!;
  const fixed = (DEPTS as string[]).includes(user.role) ? (user.role as Dept) : null;
  const [deptPick, setDeptPick] = useState<Dept>('sewing');
  const dept = fixed ?? deptPick;
  const { jobs, workers, picks, machines, events, sam, requests, rates, payRules } = useFactory();
  const [workerId, setWorkerId] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [qcJob, setQcJob] = useState<Job | null>(null);
  const [ask, setAsk] = useState<{ type: RequestType; machineId?: string } | null>(null);
  const [pickMachine, setPickMachine] = useState(false);
  const [now, setNow] = useState(Date.now());
  const lastTouch = useRef(Date.now());
  const allowed = can.work(user.role, dept);
  const colour = DEPT_COLOUR[dept];

  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t); }, []);
  useEffect(() => { setWorkerId(null); }, [dept]);
  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setFlash(null), 7000); return () => window.clearTimeout(t); }, [flash]);
  // The terminal is shared: after two quiet minutes it goes back to "who is working".
  useEffect(() => {
    const touch = () => { lastTouch.current = Date.now(); };
    window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    return () => { window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, []);
  useEffect(() => { if (workerId && !ask && now - lastTouch.current > IDLE_MS) setWorkerId(null); }, [now, workerId, ask]);

  const team = Object.values(workers).filter((w) => w.active && w.dept === dept).sort((a, b) => a.name.localeCompare(b.name));
  const worker = workerId ? workers[workerId] : undefined;
  const here = Object.values(jobs).filter((j) => j.stage === dept);
  const running = here.filter((j) => j.running).sort((a, b) => a.running!.startedAt.localeCompare(b.running!.startedAt));
  const waiting = here.filter((j) => !j.running).sort((a, b) => Number(!!b.rework) - Number(!!a.rework) || a.dueDate.localeCompare(b.dueDate));
  const deptMachines = Object.values(machines).filter((m) => m.dept === dept && !m.retired).sort((a, b) => a.id.localeCompare(b.id));
  const stats = useMemo(() => (sam ? people(team, jobs, events, sam, new Date(now)) : []), [team, jobs, events, sam, now]);
  const statOf = (id: string) => stats.find((s) => s.worker.id === id);
  // What the worker has earned this week at the piece rates (before any top-up).
  const pay = useMemo(() => (sam ? payWeek(weekOf(new Date(now)), team, jobs, events, sam, rates ?? DEFAULT_RATES, payRulesOf(payRules)) : []), [team, jobs, events, sam, rates, payRules, now]);

  const act = useCallback(async (job: Job, who: Worker | undefined) => {
    if (!allowed) { setFlash({ ok: false, text: 'This account can only look at this department.' }); return; }
    if (dept === 'qc' && job.running && job.stage === 'qc') { setQcJob(job); return; }
    const r = await scan(job, dept, who, user.name);
    setFlash({ ok: r.ok, text: r.message });
  }, [allowed, dept, user.name]);

  function onCode(text: string) {
    const q = parseQr(text);
    if (!q) { setFlash({ ok: false, text: `“${text}” is not an Eos code.` }); return; }
    if (q.kind === 'worker') {
      const w = workers[q.id];
      if (!w) { setFlash({ ok: false, text: `No worker ${q.id}.` }); return; }
      if (w.dept !== dept) { setFlash({ ok: false, text: `${w.name} works in ${w.dept}, not ${DEPT_NAME[dept].toLowerCase()}.` }); return; }
      setWorkerId(w.id); setFlash({ ok: true, text: `Hello ${w.name}. Scan a job card to start.` });
      return;
    }
    if (q.kind === 'machine') {
      if (!machines[q.id] || machines[q.id].retired) { setFlash({ ok: false, text: `No machine ${q.id} on the floor.` }); return; }
      if (!worker) { setFlash({ ok: false, text: 'Scan your badge first, then the machine.' }); return; }
      setAsk({ type: 'machine', machineId: q.id });
      return;
    }
    if (q.kind === 'stock') { setFlash({ ok: false, text: 'That is a stock label. Scan the job card.' }); return; }
    const job = jobs[q.id];
    if (!job) { setFlash({ ok: false, text: `No job ${q.id}.` }); return; }
    void act(job, worker ?? (job.running ? workers[job.running.workerId] : undefined));
  }

  const myRequests = worker ? Object.values(requests).filter((r) => r.fromWorkerId === worker.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4) : [];
  const myJob = worker ? running.find((j) => j.running?.workerId === worker.id) : undefined;
  const st = worker ? statOf(worker.id) : undefined;
  const todayKey = new Date(now).toDateString();
  const todayOf = (id: string) => {
    let pieces = 0, minutes = 0;
    Object.values(events).forEach((evs) => Object.values(evs).forEach((e) => {
      if (e.workerId === id && (e.action === 'end' || e.action === 'pass') && new Date(e.at).toDateString() === todayKey) { pieces++; minutes += e.minutes ?? 0; }
    }));
    return { pieces, minutes };
  };

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root, `${dept}-${workerId}`);

  return (
    <div data-testid={`station-${dept}`} ref={root}>
      <PageHead
        title={DEPT_NAME[dept]}
        sub={allowed ? 'Scan your badge, then scan the job card to start. Scan it again when you finish.' : 'View only.'}
        actions={!fixed && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Department">
            {DEPTS.map((d) => (
              <button key={d} type="button" role="tab" aria-selected={d === dept} onClick={() => setDeptPick(d)} data-testid={`dept-${d}`}
                className={cx('inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px]', d === dept ? 'text-white' : 'bg-white text-ink/75 ring-1 ring-[#e4e2dc]')}
                style={d === dept ? { background: DEPT_COLOUR[d] } : undefined}>
                {d !== dept && <span className="h-2 w-2 rounded-full" style={{ background: DEPT_COLOUR[d] }} />}{DEPT_NAME[d]}
              </button>
            ))}
          </div>
        )}
      />

      {flash && (
        <div role="status" data-testid="flash"
          className={cx('mb-5 flex items-center gap-3 rounded-xl px-5 py-4 text-[16px]', flash.ok ? 'bg-[#e4f6e7] text-[#0a5d17]' : 'bg-[#fdeeee] text-[#9b2c1f]')}>
          {flash.ok ? <CircleCheck className="h-6 w-6 shrink-0" /> : <CircleAlert className="h-6 w-6 shrink-0" />}{flash.text}
        </div>
      )}

      {allowed && !worker && (
        <Section title="Who is working?" icon={<ScanLine className="h-5 w-5" style={{ color: colour }} />} accent={colour}>
          <Scanner onCode={onCode} label="Scan badge or card" />
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" data-testid="workers">
            {team.map((w) => {
              const busy = running.find((j) => j.running?.workerId === w.id);
              const t = todayOf(w.id);
              return (
                <button key={w.id} type="button" onClick={() => setWorkerId(w.id)} data-testid={`worker-${w.id}`}
                  className="flex flex-col items-center gap-2 rounded-xl border border-[#ebe9e4] bg-white p-4 text-center transition-shadow hover:shadow-md">
                  <Avatar name={w.name} color={colour} size={52} />
                  <span className="text-[15px] text-ink">{w.name}</span>
                  <span className="text-[12px] text-ink/55">{t.pieces} today{busy ? ' · working' : ''}</span>
                  {busy && <span className="h-1.5 w-10 rounded-full" style={{ background: colour }} aria-hidden />}
                </button>
              );
            })}
            {!team.length && <p className="col-span-full text-[14px] text-ink/60">No one in this department yet. The admin adds people under People and rules.</p>}
          </div>
        </Section>
      )}

      {allowed && worker && (
        <div className="overflow-hidden rounded-2xl border border-[#ebe9e4] bg-white shadow-sm" data-testid="worker-panel">
          <div className="flex flex-wrap items-center gap-4 px-6 py-5 text-white" style={{ background: colour }}>
            <Avatar name={worker.name} color="rgba(255,255,255,.25)" size={56} />
            <div className="flex-1">
              <div className="font-sans font-semibold tracking-[-0.02em] text-[30px] leading-none">Hello, {worker.name}</div>
              <div className="mt-1 text-[13px] text-white/85">{worker.id} · {DEPT_NAME[dept]}</div>
            </div>
            <Btn variant="line" className="!border-white/60 !bg-white/15 !text-white hover:!bg-white/25" onClick={() => setWorkerId(null)} testId="worker-done">
              <LogOut className="h-4 w-4" />Done, next person
            </Btn>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Pieces today" value={todayOf(worker.id).pieces} testId="my-today" color={colour} icon={CircleCheck} />
            <Stat label="Hours today" value={Math.round(todayOf(worker.id).minutes / 6) / 10} color={colour} icon={Play} />
            <Stat label="Pieces this week" value={st?.pieces ?? 0} color={colour} icon={ScanLine} />
            <Stat label="Efficiency this week" value={st?.efficiency == null ? '—' : `${st.efficiency}%`} color={colour} icon={RotateCcw}
              tone={st?.efficiency != null && st.efficiency < 70 ? 'warning' : undefined} note="Standard time ÷ your time" />
            {(() => { const p = pay.find((x) => x.worker.id === worker.id); return (
              <Stat label="Earned this week" value={inr(p?.earned ?? 0)} color={colour} icon={BadgeIndianRupee} testId="my-earned"
                note={p && p.topUp > 0 ? `Topped up to ${inr(p.guarantee)} for ${p.days} day${p.days === 1 ? "" : "s"}` : p?.unpaid ? `${p.unpaid} repair${p.unpaid > 1 ? 's' : ''} not paid` : 'Piece rate'} />
            ); })()}
          </div>
          <div className="grid gap-5 px-5 pb-5 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-4">
              <div className="rounded-xl border-2 border-dashed p-4" style={{ borderColor: `${colour}88` }}>
                <div className="mb-3 text-[15px] font-medium text-ink">Scan a job card or a machine</div>
                <Scanner onCode={onCode} label="Scan" testId="scan" />
              </div>
              {myJob ? (
                <div className="flex flex-wrap items-center gap-4 rounded-xl p-4" style={{ background: `${colour}14` }} data-testid="my-job">
                  <div className="flex-1">
                    <div className="text-[12px] uppercase tracking-[0.08em] text-ink/55">You are working on</div>
                    <div className="mt-0.5 text-[18px] text-ink">{myJob.id}</div>
                    <div className="text-[13px] text-ink/65">{garmentLabel(myJob)} · {myJob.colourName} · {fmtMinutes(Math.max(0, Math.round((now - new Date(myJob.running!.startedAt).getTime()) / 60000)))} so far</div>
                  </div>
                  <Btn variant="solid" size="lg" onClick={() => act(myJob, worker)} testId={`end-${myJob.id}`}><Square className="h-4 w-4" />{dept === 'qc' ? 'Check done' : 'Finish'}</Btn>
                </div>
              ) : (
                <div className="rounded-xl bg-[#f6f5f2] p-4 text-[14px] text-ink/60">No job running. Scan a card, or start one from the list below.</div>
              )}
            </div>
            <div>
              <div className="grid grid-cols-2 gap-3" data-testid="worker-actions">
                {([
                  ['machine', 'Machine problem', Wrench],
                  ['needle', 'Need a needle', Hammer],
                  ['supplies', 'Thread, bobbin, supplies', Hammer],
                  ['leave', 'Apply for leave', Plane],
                  ['complaint', 'Complaint', MessageSquareWarning],
                  ['other', 'Something else', CircleAlert],
                ] as [RequestType, string, typeof Wrench][]).map(([t, label, Icon]) => (
                  <button key={t} type="button" data-testid={`ask-${t}`}
                    onClick={() => (t === 'machine' ? setPickMachine(true) : setAsk({ type: t }))}
                    className="flex min-h-[72px] items-center gap-3 rounded-xl p-3 text-left text-[14px] text-ink transition-transform active:scale-[.98]"
                    style={{ background: `${REQUEST_COLOUR[t]}14`, boxShadow: `inset 0 0 0 1px ${REQUEST_COLOUR[t]}33` }}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: REQUEST_COLOUR[t] }}><Icon className="h-5 w-5 text-white" /></span>
                    {label}
                  </button>
                ))}
              </div>
              {myRequests.length > 0 && (
                <ul className="mt-4 space-y-1.5 text-[13px]" data-testid="my-requests">
                  {myRequests.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#f6f5f2] px-3 py-2">
                      <span>{REQUEST_NAME[r.type]}{r.machineId ? ` · ${r.machineId}` : ''}{r.reply ? ` · “${r.reply}”` : ''}</span>
                      <span className={cx('rounded-full px-2 text-[11px] leading-[18px]', { open: 'bg-[#fff1c2] text-[#7a5a00]', accepted: 'bg-[#e3efff] text-[#1d5fb0]', done: 'bg-[#e4f6e7] text-[#0a6b1a]', rejected: 'bg-white text-ink/60' }[r.status])}>
                        {{ open: 'Sent', accepted: 'On it', done: 'Done', rejected: 'Refused' }[r.status]}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {deptMachines.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2" data-testid="machines">
          {deptMachines.map((m) => (
            <span key={m.id} className={cx('inline-flex h-8 items-center gap-2 rounded-full px-3 text-[12px]', m.status === 'down' ? 'bg-[#fdeeee] text-[#9b2c1f]' : 'bg-white text-ink/70 ring-1 ring-[#e4e2dc]')} title={m.name}>
              <span className={cx('h-2 w-2 rounded-full', m.status === 'down' ? 'bg-[#dc3c3d]' : 'bg-[#0aac23]')} />
              {m.id} · {m.name}{m.status === 'down' ? ` · stopped ${m.downSince ? time(m.downSince) : ''}` : ''}
            </span>
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Section title={`Working now · ${running.length}`} accent={colour}>
          <JobList jobs={running} now={now} picks={picks} dept={dept} empty="Nothing running."
            action={(j) => allowed && <Btn size="sm" variant="solid" onClick={() => act(j, workers[j.running!.workerId])} testId={`end-${j.id}`}><Square className="h-3.5 w-3.5" />{dept === 'qc' ? 'Check done' : 'End'}</Btn>} />
        </Section>
        <Section title={`Waiting here · ${waiting.length}`} aside="Rework first, then the earliest promise" accent={colour}>
          <JobList jobs={waiting} now={now} picks={picks} dept={dept} empty="Nothing waiting."
            action={(j) => allowed && <Btn size="sm" disabled={!worker} title={worker ? '' : 'Choose who is working first'} onClick={() => act(j, worker)} testId={`start-${j.id}`}><Play className="h-3.5 w-3.5" />Start</Btn>} />
        </Section>
      </div>

      <Section title="Team this week" className="mt-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((p) => (
            <div key={p.worker.id} className="flex items-center gap-3 rounded-xl bg-[#f8f7f4] p-3">
              <Avatar name={p.worker.name} color={colour} />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] text-ink">{p.worker.name}</div>
                <div className="text-[12px] text-ink/60">{p.pieces} pieces · {Math.round(p.minutes / 6) / 10} h · {p.efficiency == null ? '—' : `${p.efficiency}%`}</div>
              </div>
              <div className="flex h-8 items-end gap-[2px]" aria-hidden>
                {p.daily.map((m, i) => <span key={i} className="w-1.5 rounded-t-sm" style={{ height: `${Math.max(2, Math.min(32, m / 15))}px`, background: colour }} />)}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <QcSheet job={qcJob} onClose={() => setQcJob(null)} onDone={(t) => { setQcJob(null); setFlash(t); }} worker={qcJob?.running ? workers[qcJob.running.workerId] : undefined} />
      {worker && (
        <RequestSheet open={!!ask} onClose={() => setAsk(null)} type={ask?.type} machineId={ask?.machineId}
          who={{ name: worker.name, workerId: worker.id, dept }}
          onDone={(r) => setFlash({ ok: true, text: `${REQUEST_NAME[r.type]} sent to ${ROLE_NAME[r.to].toLowerCase()}. You can see the answer here.` })} />
      )}
      <Sheet open={pickMachine} onClose={() => setPickMachine(false)} title="Which machine?" testId="pick-machine">
        <p className="mb-4 text-[14px] text-ink/65">Scan the sticker on the machine, or choose it here.</p>
        <div className="grid gap-2">
          {deptMachines.map((m) => (
            <button key={m.id} type="button" onClick={() => { setPickMachine(false); setAsk({ type: 'machine', machineId: m.id }); }} data-testid={`machine-${m.id}`}
              className="flex items-center gap-3 rounded-xl border border-line p-3 text-left text-[14px] hover:border-ink">
              <Wrench className="h-5 w-5 text-ink/50" />{m.id} · {m.name}<span className="ml-auto text-[12px] text-ink/50">{m.location}</span>
            </button>
          ))}
          {!deptMachines.length && <p className="text-[14px] text-ink/55">No machines listed for this department.</p>}
        </div>
      </Sheet>
    </div>
  );
}

function JobList({ jobs, now, action, empty, picks, dept }: {
  jobs: Job[]; now: number; action: (j: Job) => React.ReactNode; empty: string; picks: Record<string, Record<string, { taken: number; qty: number; missing?: boolean; code: string }>>; dept: Dept;
}) {
  const openTp = useTechPack((s) => s.open);
  if (!jobs.length) return <p className="text-[14px] text-ink/55">{empty}</p>;
  return (
    <ul className="divide-y divide-[#eeece7]">
      {jobs.map((j) => {
        const d = daysToDue(j.dueDate, new Date());
        const p = Object.values(picks[j.id] ?? {});
        const fabricIn = p.filter((x) => x.code.startsWith('FAB-')).every((x) => x.taken >= x.qty);
        return (
          <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-testid={`job-${j.id}`}>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                <span className="tabular-nums">{j.id}</span>
                {j.rework && <Pill tone="brand"><RotateCcw className="mr-1 h-3 w-3" />{j.alteration ? 'Alteration' : 'Rework'}</Pill>}
              </div>
              <div className="mt-0.5 text-[13px] text-ink/65">{garmentLabel(j)} · {j.colourName} · {j.customerName.split(' ')[0]}</div>
              {j.alteration && (
                <ul className="mt-1.5 rounded-lg bg-[#fff0e6] px-3 py-1.5 text-[13px] text-[#8a3a0c]" data-testid={`alter-${j.id}`}>
                  <li className="text-[11px] font-medium uppercase tracking-[0.06em]">Alteration from the fitting</li>
                  {j.alteration.lines.map((l, i) => <li key={i}>• {l.area}: {ALTER_NAME[l.action].toLowerCase()}{l.cm ? ` ${l.cm} cm` : ''}{l.note ? ` (${l.note})` : ''}</li>)}
                  {j.alteration.note && <li className="text-[#8a3a0c]/80">{j.alteration.note}</li>}
                </ul>
              )}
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
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Btn variant="solid" size="lg" className="!bg-[#0a9a20] hover:!bg-[#087d1a]" testId="qc-pass" onClick={async () => { const r = await scan(job, 'qc', worker, user.name); onDone({ ok: r.ok, text: r.ok ? `${job.id} passed. Ready for the customer.` : r.message }); }}>
            <CircleCheck className="h-5 w-5" />Pass
          </Btn>
          <Btn size="lg" variant="danger" testId="qc-fail" onClick={() => setFail(true)}><RotateCcw className="h-5 w-5" />Send back</Btn>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <label className="block text-[13px] text-ink/70">Send back to
            <select value={to} onChange={(e) => setTo(e.target.value as Dept)} className={cx(inputCls, 'mt-1.5')} data-testid="qc-to">
              {DEPTS.filter((d) => d !== 'qc').map((d) => <option key={d} value={d}>{DEPT_NAME[d]}</option>)}
            </select>
          </label>
          <label className="block text-[13px] text-ink/70">What needs fixing
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={cx(textareaCls, 'mt-1.5')} data-testid="qc-note" />
          </label>
          <Btn variant="danger" disabled={!note.trim()} testId="qc-send" onClick={async () => { await qcFail(job, to, note.trim(), user.name); onDone({ ok: true, text: `${job.id} sent back to ${DEPT_NAME[to].toLowerCase()}: ${note.trim()}` }); }}>
            Send back
          </Btn>
        </div>
      )}
    </Sheet>
  );
}
