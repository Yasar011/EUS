// Models: what Eos has learned from its own data (and public data), how good
// it is against simple baselines, and a button to train again on this computer.
import { Brain, Cpu, Gauge, MessageCircle, Timer, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { saveStepModel } from '../actions';
import { answer, chatModel, classify, type ChatModel, type ChatSnap } from '../ml/chat';
import { lineModel, lineRisk, type LineModel } from '../ml/line';
import { predictStep, stepRows, trainSteps, validStepModel, workerEffects } from '../ml/steps';
import { useFactory } from '../live';
import { DEFAULT_CALENDAR, DEPTS, DEPT_COLOUR, DEPT_NAME, garmentLabel, type Dept } from '../model';
import { buildPlan, workdays } from '../schedule';
import { Btn, PageHead, Section, Stat, cx, day, inputCls, time } from './kit';
import { useForecasts } from './forecast';
import { useDashMotion } from './motion';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export default function Models() {
  const user = useAuth((s) => s.user)!;
  const { jobs, events, sam, workers, mlModels, mlHistory, chats, lines, assign, calendar } = useFactory();
  const live = useMemo(() => (sam ? stepRows(jobs, events, sam) : []), [jobs, events, sam]);
  const archived = useMemo(() => Object.values(mlHistory), [mlHistory]);
  const rows = useMemo(() => [...live, ...archived], [live, archived]);
  const m = validStepModel(mlModels.steps) ? mlModels.steps : undefined;
  const [busy, setBusy] = useState(false);
  const [took, setTook] = useState<string | null>(null);
  const [lm, setLm] = useState<LineModel | null>(null);
  const [cm, setCm] = useState<ChatModel | null>(null);
  const forecasts = useForecasts();
  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);
  useEffect(() => { void lineModel().then(setLm).catch(() => undefined); void chatModel().then(setCm).catch(() => undefined); }, []);
  const canTrain = user.role === 'admin' || user.role === 'planning' || user.role === 'founder';
  const chatMsgs = Object.values(chats).reduce((s, c) => s + Object.keys(c.msgs ?? {}).length, 0);
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;

  const train = async () => {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    const t0 = performance.now();
    const model = trainSteps(rows, user.name);
    const ms = Math.round(performance.now() - t0);
    if (model) { await saveStepModel(model); setTook(`Trained on this computer in ${ms} ms${cores ? ` (${cores} CPU threads available)` : ''} from ${model.rows} steps.`); }
    else setTook('Not enough finished steps yet: at least 8 are needed.');
    setBusy(false);
  };

  const risky = Object.values(forecasts).filter((f) => f.risk != null).sort((a, b) => (b.risk ?? 0) - (a.risk ?? 0)).slice(0, 8);
  const pace = m ? workerEffects(m, Object.values(workers), rows) : [];
  const better = m ? Math.round((1 - m.cv[m.chosen] / m.cv['Standard minutes (no model)']) * 100) : 0;

  // Tomorrow, per sewing line, for the bad-day model.
  const lineRows = useMemo(() => {
    if (!lm || !sam) return [];
    const cal = calendar ?? DEFAULT_CALENDAR;
    const today = new Date();
    const plan = buildPlan(Object.values(jobs), Object.values(lines), sam, assign, today, 3, cal);
    const tomorrow = workdays(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1), 1, cal)[0];
    return Object.values(lines).filter((l) => l.dept === 'sewing').map((l) => {
      const bars = plan.bars.filter((b) => b.line === l.id && b.start < 2 && b.end > 1);
      const smv = bars.length ? bars.reduce((s, b) => s + (sam[jobs[b.jobId].garment]?.sewing ?? 0), 0) / bars.length : 0;
      // The line's real efficiency on its last days, from the sewing scans of its orders.
      const byDay = new Map<string, { earned: number; worked: number }>();
      Object.entries(events).forEach(([id, evs]) => {
        if (assign[id]?.line !== l.id || !jobs[id]) return;
        Object.values(evs).forEach((e) => {
          if (e.dept !== 'sewing' || e.action !== 'end' || !e.minutes) return;
          const k = e.at.slice(0, 10);
          const d = byDay.get(k) ?? { earned: 0, worked: 0 };
          d.earned += sam[jobs[id].garment]?.sewing ?? 0; d.worked += e.minutes; byDay.set(k, d);
        });
      });
      const days = Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([, d]) => Math.min(1.2, d.earned / d.worked));
      const r = lineRisk(lm, {
        target: l.efficiency / 100, smv, wip: plan.bars.filter((b) => b.line === l.id).length, overtimeMin: l.overtime ?? 0,
        styleChanges: bars.filter((b) => b.learning).length, workers: l.people, date: tomorrow,
        lastEff: days.length ? days[days.length - 1] : undefined, avg5: days.length ? days.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, days.length) : undefined,
      });
      return { l, tomorrow, smv, days: days.length, ...r };
    });
  }, [lm, sam, jobs, lines, assign, calendar, events]);

  return (
    <div data-testid="models" ref={root}>
      <PageHead title="Models" sub="What Eos has learned from its own scans and from public factory data, how good it is, and the button to train it again." />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Finished steps collected" value={rows.length} icon={Timer} color="#257de0" note={`${live.length} from current orders, ${archived.length} from closed orders${archived.length ? ' (demo archive)' : ''}`} testId="ml-rows" />
        <Stat label="Step-time model" value={m ? `${better}% closer` : 'Not trained'} icon={Brain} color="#6a4ce2" tone={m ? (better > 0 ? 'good' : 'warning') : undefined} note={m ? 'than standard minutes, on orders it did not see' : 'Press Train now'} testId="ml-better" />
        <Stat label="Line bad-day model" value={lm ? `AUC ${lm.file.test.auc}` : '…'} icon={Gauge} color="#00b894" note="Ranks risky days right 81% of the time (public data)" />
        <Stat label="Customer messages" value={chatMsgs} icon={MessageCircle} color="#f47230" note={cm ? `chat model answers ${pct(cm.file.test.answered_share)} itself, ${pct(cm.file.test.accuracy_when_answered)} of those right` : ''} />
      </div>

      <Section title="Step time: how long each department really takes" className="mt-5" icon={<Timer className="h-4 w-4 text-[#257de0]" />}
        aside={canTrain ? <Btn variant="solid" onClick={train} disabled={busy} testId="ml-train"><Cpu className="h-4 w-4" />{busy ? 'Training…' : 'Train now on this computer'}</Btn> : undefined}>
        <p className="text-[13px] text-ink/70">Learns from every finished step (who did it, which garment, rework, alterations) how actual time compares with standard minutes. Several versions are tested on orders held back from training, and the best is kept. Training runs on the computer that presses the button and is shared with every device.</p>
        {took && <p className="mt-2 text-[13px] text-[#0a5d17]" role="status" data-testid="ml-took">{took}</p>}
        {m ? (
          <div className="mt-3 grid gap-5 lg:grid-cols-2">
            <table className="w-full text-[13px]" data-testid="ml-cv">
              <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1.5 font-normal">Version</th><th className="text-right font-normal">Average error, minutes</th></tr></thead>
              <tbody>{Object.entries(m.cv).sort((a, b) => a[1] - b[1]).map(([k, v]) => (
                <tr key={k} className={cx('border-b border-[#f1efea]', k === m.chosen && 'font-semibold')}><td className="py-1.5">{k}{k === m.chosen && <span className="ml-2 rounded-full bg-[#e4f6e7] px-2 text-[11px] text-[#0a6b1a]">in use</span>}</td><td className="text-right tabular-nums">{v}</td></tr>
              ))}</tbody>
            </table>
            <div className="text-[13px] text-ink/75">
              <p>{m.params} numbers learned from {m.rows} steps on {m.orders} orders. Trained {time(m.trainedAt)} by {m.trainedBy}.</p>
              <p className="mt-2">Typical spread: actual time is within ×{Math.exp(1.28 * m.sigma).toFixed(2)} of the forecast 80% of the time.</p>
              <table className="mt-3 w-full text-[12px]" data-testid="ml-expected">
                <thead className="text-left text-ink/55"><tr><th className="font-normal">Expected minutes</th>{(['shirt', 'trouser', 'jacket'] as const).map((g) => <th key={g} className="text-right font-normal capitalize">{g}</th>)}</tr></thead>
                <tbody>{sam && DEPTS.map((d) => (
                  <tr key={d} className="border-t border-[#f1efea]"><td className="py-1"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: DEPT_COLOUR[d] }} />{DEPT_NAME[d]}</td>
                    {(['shirt', 'trouser', 'jacket'] as const).map((g) => <td key={g} className="text-right tabular-nums">{Math.round(predictStep(m, sam, g, d).minutes)} <span className="text-ink/40">/ {sam[g][d]}</span></td>)}</tr>
                ))}</tbody>
              </table>
              <p className="mt-1 text-[11px] text-ink/50">Forecast / standard minutes.</p>
            </div>
          </div>
        ) : <p className="mt-3 text-[13px] text-ink/60">No model yet. {rows.length >= 8 ? 'Press Train now.' : `It needs at least 8 finished steps; there are ${rows.length}.`}</p>}
      </Section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Orders most at risk of missing their promise" icon={<TriangleAlert className="h-4 w-4 text-[#dc3c3d]" />}>
          {m ? (
            <table className="w-full text-[13px]" data-testid="ml-risk">
              <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1.5 font-normal">Order</th><th className="font-normal">Promised</th><th className="font-normal">Forecast ready</th><th className="text-right font-normal">Risk</th></tr></thead>
              <tbody>{risky.map((f) => { const j = jobs[f.jobId]; return (
                <tr key={f.jobId} className="border-b border-[#f1efea]"><td className="py-1.5">{j.orderId}<div className="text-[11px] text-ink/55">{j.customerName} · {garmentLabel(j)}</div></td><td>{day(j.dueDate)}</td><td>{day(f.expected)}</td>
                  <td className="text-right"><span className={cx('rounded-full px-2 text-[12px] tabular-nums', (f.risk ?? 0) >= 0.5 ? 'bg-[#fdeeee] text-[#b3261e]' : (f.risk ?? 0) >= 0.2 ? 'bg-[#fff1c2] text-[#7a5a00]' : 'bg-[#e4f6e7] text-[#0a6b1a]')}>{pct(f.risk ?? 0)}</span></td></tr>
              ); })}</tbody>
            </table>
          ) : <p className="text-[13px] text-ink/60">Train the step-time model to see late risk.</p>}
          <p className="mt-2 text-[12px] text-ink/55">Risk = how often the order misses its promised date in 400 simulated runs of the plan, each step taking the model's forecast give or take its usual spread.</p>
        </Section>
        <Section title="Worker pace" icon={<Users className="h-4 w-4 text-[#00b894]" />} aside="Against the average for the same work">
          {pace.length ? (
            <table className="w-full text-[13px]" data-testid="ml-pace">
              <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1.5 font-normal">Worker</th><th className="font-normal">Department</th><th className="text-right font-normal">Steps</th><th className="text-right font-normal">Pace</th></tr></thead>
              <tbody>{pace.map((p) => (
                <tr key={p.worker.id} className="border-b border-[#f1efea]"><td className="py-1.5">{p.worker.name}</td><td>{DEPT_NAME[p.worker.dept as Dept] ?? p.worker.dept}</td><td className="text-right tabular-nums">{p.steps}</td>
                  <td className={cx('text-right tabular-nums', p.factor < 0.97 ? 'text-[#0a6b1a]' : p.factor > 1.03 ? 'text-[#b3261e]' : 'text-ink/60')}>{p.factor < 0.97 ? `${Math.round((1 - p.factor) * 100)}% faster` : p.factor > 1.03 ? `${Math.round((p.factor - 1) * 100)}% slower` : 'average'}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="text-[13px] text-ink/60">Train the step-time model to see each worker's pace.</p>}
          <p className="mt-2 text-[12px] text-ink/55">With few steps the model keeps a worker close to average until there is evidence. Use it to balance lines and plan training, not to judge one day.</p>
        </Section>
      </div>

      <Section title="Sewing lines: risk of a bad day tomorrow" className="mt-5" icon={<Gauge className="h-4 w-4 text-[#00b894]" />} aside={lm ? `${lm.file.params} numbers · trained ${day(lm.file.trainedAt)}` : ''}>
        {lm && (
          <>
            <p className="text-[13px] text-ink/70">{lm.file.question} Learned from {lm.file.trainedOn}. On the newest fifth of those days, kept back from training, it ranked a bad day above a normal one {pct(lm.file.test.auc)} of the time, and its probabilities beat always guessing the average ({lm.file.test.brier} against {lm.file.test.brier_if_always_average}, lower is better).</p>
            <table className="mt-3 w-full text-[13px]" data-testid="ml-lines">
              <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1.5 font-normal">Line</th><th className="font-normal">Tomorrow</th><th className="text-right font-normal">Risk</th><th className="pl-3 font-normal">Note</th></tr></thead>
              <tbody>{lineRows.map((r) => (
                <tr key={r.l.id} className="border-b border-[#f1efea]" data-testid={`ml-line-${r.l.id}`}><td className="py-1.5">{r.l.name.split(' ·')[0]}</td><td>{day(r.tomorrow)}</td>
                  <td className="text-right"><span className={cx('rounded-full px-2 text-[12px] tabular-nums', r.risk >= 0.4 ? 'bg-[#fdeeee] text-[#b3261e]' : r.risk >= 0.2 ? 'bg-[#fff1c2] text-[#7a5a00]' : 'bg-[#e4f6e7] text-[#0a6b1a]')}>{pct(r.risk)}</span></td>
                  <td className="pl-3 text-[12px] text-ink/60">{r.days ? `${r.days} day${r.days === 1 ? '' : 's'} of this line's own results used` : 'No results of its own yet'}{r.outside.length ? `. Treat with care: ${r.outside.join('; ')}.` : ''}</td></tr>
              ))}</tbody>
            </table>
          </>
        )}
      </Section>

      <ChatTry cm={cm} />
    </div>
  );
}

function ChatTry({ cm }: { cm: ChatModel | null }) {
  const [q, setQ] = useState('mera shirt kab ready hoga?');
  const demo: ChatSnap = { first: 'Arjun', orderId: 'EUD-0000', garment: 'shirt', garmentLabel: 'Cut Away Collar Shirt', colour: 'Strong White', stage: 'sewing', stageLabel: 'Sewing', steps: [{ label: 'Pattern made', done: true }, { label: 'Cut', done: true }, { label: 'Sewn', done: false }, { label: 'Finished', done: false }, { label: 'Passed QC', done: false }], promised: new Date(Date.now() + 6 * 864e5).toISOString().slice(0, 10), expected: new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10), total: 12000, paid: 6000, mode: 'pickup', hours: { start: '09:30', end: '18:30', weeklyOff: [0] }, updatedAt: '' };
  const r = cm && q.trim() ? classify(cm, q) : null;
  const a = r ? answer(r.intent, demo, r.sure) : null;
  return (
    <Section title="Customer chat model" className="mt-5" icon={<MessageCircle className="h-4 w-4 text-[#f47230]" />} aside={cm ? `${cm.file.params.toLocaleString('en-IN')} numbers · trained ${day(cm.file.trainedAt)}` : ''}>
      {cm && (
        <>
          <p className="text-[13px] text-ink/70">It works out what the customer is asking ({cm.file.labels.length} kinds of question, English and Hinglish); the reply is then written from the order's own data, never made up. Trained on {cm.file.trainedOn}. On questions kept back from training: it answered {pct(cm.file.test.answered_share)} itself and got {pct(cm.file.test.accuracy_when_answered)} of those right; it caught {pct(cm.file.test.off_topic_caught)} of off-topic questions; on wordings it had never seen it was right {pct(cm.file.test.unseen_wordings)} of the time. When it is not sure, a person answers.</p>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <label className="text-[13px] text-ink/70">Try a customer question<input value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputCls, 'mt-1')} data-testid="ml-chat-try" /></label>
              {r && <p className="mt-2 text-[13px]" data-testid="ml-chat-intent">Understood as <b>{r.intent.replace(/_/g, ' ')}</b> ({pct(r.confidence)} sure){r.sure ? '' : ': not sure enough, a person answers'}. Next: {r.top.slice(1).map((t) => `${t.intent.replace(/_/g, ' ')} ${pct(t.p)}`).join(', ')}.</p>}
            </div>
            {a && <div className="rounded-xl bg-[#f6f5f2] p-3 text-[14px]" data-testid="ml-chat-answer"><div className="text-[12px] text-ink/55">Reply for a sample order</div>{a.text}{a.needsPerson && <div className="mt-1 text-[12px] text-[#b3261e]">Sent to the merchandiser too.</div>}</div>}
          </div>
        </>
      )}
    </Section>
  );
}
