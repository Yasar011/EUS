// Messages, tasks and floor requests. Anyone can message the roles the rules
// allow (e.g. merchandising to the founder, marked urgent); the founder, admin,
// merchandising and planning can also give tasks with a due date. Requests
// raised on the floor (machine down, needle, leave, complaint) land with the
// role the routing rules name, who accepts, finishes or refuses them.
import {
  CalendarDays, CheckCircle2, CircleAlert, ClipboardCheck, Hammer, Inbox as InboxIcon, MessageSquarePlus, Plane, Send, Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { handleRequest, markRead, raiseRequest, reply, setThreadDone, startThread, threadIsMine } from '../actions';
import { CAN_ASSIGN, DEPT_COLOUR, MESSAGE_RULES, REQUEST_NAME, ROLE_NAME, type FloorRequest, type RequestType, type Role, type Thread } from '../model';
import { useFactory } from '../live';
import { Avatar, Btn, Field, PageHead, Pill, Section, Sheet, cx, day, inputCls, time, textareaCls } from './kit';
import { useDashMotion } from './motion';
import { useNav } from './Workspace';

type View = 'messages' | 'tasks' | 'requests';

export const REQUEST_ICON: Record<RequestType, typeof Wrench> = { machine: Wrench, needle: Hammer, supplies: Hammer, leave: Plane, complaint: CircleAlert, other: InboxIcon };
export const REQUEST_COLOUR: Record<RequestType, string> = { machine: '#dc3c3d', needle: '#257de0', supplies: '#257de0', leave: '#6a4ce2', complaint: '#f47230', other: '#6b6b6b' };

const roleColour = (r: Role) => (r in DEPT_COLOUR ? DEPT_COLOUR[r as keyof typeof DEPT_COLOUR] : r === 'founder' ? '#f2a600' : r === 'admin' ? '#262626' : r === 'merch' ? '#6a4ce2' : r === 'planning' ? '#257de0' : r === 'stores' ? '#008a17' : r === 'maintenance' ? '#dc3c3d' : '#8a8a8a');

export default function Inbox() {
  const me = useAuth((s) => s.user)!;
  const { threads, requests, reads } = useFactory();
  const [view, setView] = useState<View>('messages');
  const [open, setOpen] = useState<string | null>(null);
  const [compose, setCompose] = useState<null | 'message' | 'task'>(null);
  const [asking, setAsking] = useState(false);
  const [filter, setFilter] = useState<'open' | 'urgent' | 'done'>('open');

  const mine = Object.values(threads).filter((t) => threadIsMine(t, me)).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  const list = mine.filter((t) => (view === 'tasks' ? t.kind === 'task' : t.kind === 'message'))
    .filter((t) => (filter === 'done' ? t.status === 'done' : t.status === 'open' && (filter !== 'urgent' || t.urgent)));
  const reqs = Object.values(requests)
    .filter((r) => r.to === me.role || me.role === 'admin' || me.role === 'founder' || r.fromUid === me.uid)
    .filter((r) => (filter === 'done' ? r.status === 'done' || r.status === 'rejected' : (r.status === 'open' || r.status === 'accepted') && (filter !== 'urgent' || r.urgent)))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.createdAt.localeCompare(a.createdAt));
  const unread = (t: Thread) => t.status === 'open' && (!reads[t.id] || reads[t.id] < t.lastAt);
  const count = {
    messages: mine.filter((t) => t.kind === 'message' && unread(t)).length,
    tasks: mine.filter((t) => t.kind === 'task' && t.status === 'open' && (t.to.uid === me.uid || t.to.role === me.role)).length,
    requests: Object.values(requests).filter((r) => r.status === 'open' && (r.to === me.role || me.role === 'admin')).length,
  };
  const current = open ? threads[open] : undefined;
  const canTask = CAN_ASSIGN.includes(me.role);

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  return (
    <div data-testid="inbox" ref={root}>
      <PageHead title="Messages" sub="Messages, tasks and requests from the floor."
        actions={<>
          <Btn onClick={() => setAsking(true)} testId="new-request"><Plane className="h-4 w-4" />Leave or request</Btn>
          {canTask && <Btn onClick={() => setCompose('task')} testId="new-task"><ClipboardCheck className="h-4 w-4" />New task</Btn>}
          <Btn variant="brand" onClick={() => setCompose('message')} testId="new-message"><MessageSquarePlus className="h-4 w-4" />New message</Btn>
        </>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['messages', 'tasks', 'requests'] as View[]).map((v) => (
          <button key={v} type="button" onClick={() => { setView(v); setOpen(null); }} aria-pressed={view === v} data-testid={`inbox-${v}`}
            className={cx('inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px]', view === v ? 'bg-ink text-white' : 'bg-white text-ink/75 ring-1 ring-[#e4e2dc]')}>
            {{ messages: 'Messages', tasks: 'Tasks', requests: 'Floor requests' }[v]}
            {count[v] > 0 && <span className={cx('rounded-full px-1.5 text-[11px] leading-[18px]', view === v ? 'bg-brand text-ink' : 'bg-[#dc3c3d] text-white')}>{count[v]}</span>}
          </button>
        ))}
        <span className="mx-2 h-6 w-px bg-[#e4e2dc]" aria-hidden />
        {(['open', 'urgent', 'done'] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} data-testid={`inbox-filter-${f}`}
            className={cx('h-9 rounded-full px-3 text-[13px]', filter === f ? 'bg-brand text-ink' : 'text-ink/65 hover:text-ink')}>
            {{ open: 'Open', urgent: 'Urgent', done: 'Done' }[f]}
          </button>
        ))}
      </div>

      {view === 'requests' ? (
        <RequestList reqs={reqs} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
          <Section className="!p-2">
            <ul data-testid="thread-list">
              {list.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => { setOpen(t.id); void markRead(me.uid, t.id); }} data-testid={`thread-${t.id}`}
                    className={cx('flex w-full items-start gap-3 rounded-lg p-3 text-left', open === t.id ? 'bg-[#fff6d6]' : 'hover:bg-[#f6f5f2]')}>
                    <Avatar name={t.from.name} color={roleColour(t.from.role)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={cx('truncate text-[14px]', unread(t) ? 'font-semibold text-ink' : 'text-ink')}>{t.subject}</span>
                        {t.urgent && <span className="shrink-0 rounded-full bg-[#dc3c3d] px-2 text-[11px] leading-[18px] text-white">Urgent</span>}
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-ink/60">{t.from.name} → {t.to.name}{t.due ? ` · due ${day(t.due)}` : ''}</div>
                      <div className="mt-0.5 truncate text-[13px] text-ink/70">{t.lastText}</div>
                    </div>
                    <div className="shrink-0 text-right text-[11px] text-ink/50">
                      {day(t.lastAt)}
                      {unread(t) && <span className="ml-auto mt-1.5 block h-2.5 w-2.5 rounded-full bg-[#257de0]" aria-label="Unread" />}
                    </div>
                  </button>
                </li>
              ))}
              {!list.length && <li className="p-6 text-center text-[14px] text-ink/55">Nothing here.</li>}
            </ul>
          </Section>
          {current ? <ThreadView t={current} /> : (
            <Section className="grid min-h-[260px] place-items-center text-center">
              <div className="text-[14px] text-ink/55"><InboxIcon className="mx-auto mb-2 h-8 w-8 text-ink/25" />Choose a conversation, or start a new one.</div>
            </Section>
          )}
        </div>
      )}

      <Compose kind={compose} onClose={() => setCompose(null)} onSent={(id) => { setCompose(null); setView(compose === 'task' ? 'tasks' : 'messages'); setFilter('open'); setOpen(id); }} />
      <RequestSheet open={asking} onClose={() => setAsking(false)} who={{ name: me.name, uid: me.uid, dept: 'office' }} />
    </div>
  );
}

export function ThreadView({ t, onBack }: { t: Thread; onBack?: () => void }) {
  const me = useAuth((s) => s.user)!;
  const msgs = useFactory((s) => s.threadMsgs[t.id]);
  const go = useNav((s) => s.go);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const list = useMemo(() => Object.values(msgs ?? {}).sort((a, b) => a.at.localeCompare(b.at)), [msgs]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); void markRead(me.uid, t.id); }, [list.length, me.uid, t.id]);
  const isTaskForMe = t.kind === 'task' && (t.to.uid === me.uid || t.to.role === me.role || me.role === 'admin' || t.from.uid === me.uid);
  return (
    <Section className="flex min-h-[420px] flex-col" accent={t.urgent ? '#dc3c3d' : t.kind === 'task' ? '#257de0' : '#f9c405'}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eeece7] pb-4">
        <div>
          {onBack && <button type="button" onClick={onBack} className="mb-1 text-[13px] text-ink/60 hover:text-ink" data-testid="thread-back">← All messages</button>}
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-sans font-semibold tracking-[-0.02em] text-[22px] leading-tight text-ink">{t.subject}</h2>
            {t.urgent && <Pill tone="dark">Urgent</Pill>}
            {t.kind === 'task' && <Pill tone="brand">Task{t.due ? ` · due ${day(t.due)}` : ''}</Pill>}
            {t.status === 'done' && <span className="inline-flex items-center gap-1 text-[12px] text-[#0a7d1d]"><CheckCircle2 className="h-4 w-4" />Done{t.doneBy ? ` by ${t.doneBy}` : ''}</span>}
          </div>
          <div className="mt-1 text-[13px] text-ink/60">{t.from.name} ({ROLE_NAME[t.from.role]}) → {t.to.name}</div>
          {t.orderId && <button type="button" className="mt-1 text-[13px] text-ink underline underline-offset-4" onClick={() => go('orders', t.orderId)}>Open order {t.orderId}</button>}
        </div>
        <Btn size="sm" variant={t.status === 'done' ? 'line' : 'solid'} onClick={() => setThreadDone(t, t.status !== 'done', me.name)} disabled={t.kind === 'task' && !isTaskForMe} testId="thread-done">
          <CheckCircle2 className="h-4 w-4" />{t.status === 'done' ? 'Reopen' : t.kind === 'task' ? 'Mark task done' : 'Close'}
        </Btn>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto py-4" data-testid="thread-msgs">
        {list.map((m, i) => {
          const own = m.by === me.uid;
          return (
            <div key={i} className={cx('flex', own ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[78%] rounded-2xl px-4 py-2.5 text-[14px]', own ? 'rounded-br-md bg-ink text-white' : 'rounded-bl-md bg-[#f3f1ec] text-ink')}>
                {!own && <div className="mb-0.5 text-[12px] font-medium text-ink/70">{m.name}</div>}
                <div className="whitespace-pre-wrap">{m.text}</div>
                <div className={cx('mt-1 text-[11px]', own ? 'text-white/60' : 'text-ink/45')}>{time(m.at)}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t border-[#eeece7] pt-4" onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; await reply(t, me, text.trim()); setText(''); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply" className={inputCls} data-testid="reply-text" aria-label="Reply" />
        <Btn variant="solid" type="submit" disabled={!text.trim()} testId="reply-send"><Send className="h-4 w-4" />Send</Btn>
      </form>
    </Section>
  );
}

export function Compose({ kind, onClose, onSent }: { kind: null | 'message' | 'task'; onClose: () => void; onSent: (id: string) => void }) {
  const me = useAuth((s) => s.user)!;
  const users = useFactory((s) => s.users);
  const allowed = MESSAGE_RULES[me.role];
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [due, setDue] = useState('');
  const [orderId, setOrderId] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTo(''); setSubject(''); setText(''); setUrgent(false); setDue(''); setOrderId(''); }, [kind]);
  if (!kind) return null;
  // Whole roles, then the people in them, as the rules allow.
  const people = Object.values(users).filter((u) => u.active && u.uid !== me.uid && allowed.includes(u.role));
  const target = (): Thread['to'] => {
    if (to.startsWith('role:')) { const r = to.slice(5) as Role; return { role: r, name: ROLE_NAME[r] }; }
    const u = users[to.slice(5)];
    return { uid: u.uid, name: u.name };
  };
  return (
    <Sheet open onClose={onClose} title={kind === 'task' ? 'New task' : 'New message'} testId="compose">
      <div className="space-y-4">
        <Field label="To" hint={`As ${ROLE_NAME[me.role]} you can write to: ${allowed.map((r) => ROLE_NAME[r]).join(', ')}.`}>
          <select value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} data-testid="compose-to">
            <option value="">Choose…</option>
            <optgroup label="Departments and teams">{allowed.map((r) => <option key={r} value={`role:${r}`}>{ROLE_NAME[r]}</option>)}</optgroup>
            {people.length > 0 && <optgroup label="A person">{people.map((u) => <option key={u.uid} value={`user:${u.uid}`}>{u.name} · {ROLE_NAME[u.role]}</option>)}</optgroup>}
          </select>
        </Field>
        <Field label="Subject"><input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls} data-testid="compose-subject" /></Field>
        <Field label={kind === 'task' ? 'What needs doing' : 'Message'}><textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className={textareaCls} data-testid="compose-text" /></Field>
        {kind === 'task' && <Field label="Due by"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} data-testid="compose-due" /></Field>}
        <Field label="About an order (optional)"><input value={orderId} onChange={(e) => setOrderId(e.target.value.toUpperCase())} placeholder="EUD-2612-0006" className={inputCls} /></Field>
        <label className={cx('flex cursor-pointer items-center gap-3 rounded-lg border p-3', urgent ? 'border-[#dc3c3d] bg-[#fdeeee]' : 'border-line')}>
          <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-5 w-5 accent-[#dc3c3d]" data-testid="compose-urgent" />
          <span className="text-[14px] text-ink"><b className="font-medium">Urgent</b><span className="block text-[12px] text-ink/60">Shown in red at the top of their dashboard until it is read.</span></span>
        </label>
        <Btn variant="brand" size="lg" className="w-full" disabled={!to || !subject.trim() || !text.trim() || busy} testId="compose-send" onClick={async () => {
          setBusy(true);
          const id = await startThread({ kind, subject: subject.trim(), from: { uid: me.uid, name: me.name, role: me.role }, to: target(), urgent, ...(due ? { due } : {}), ...(orderId.trim() ? { orderId: orderId.trim() } : {}) }, text.trim());
          setBusy(false);
          onSent(id);
        }}><Send className="h-4 w-4" />{kind === 'task' ? 'Give task' : 'Send'}</Btn>
      </div>
    </Sheet>
  );
}

export function RequestList({ reqs, compact }: { reqs: FloorRequest[]; compact?: boolean }) {
  const me = useAuth((s) => s.user)!;
  const machines = useFactory((s) => s.machines);
  const [answer, setAnswer] = useState<Record<string, string>>({});
  if (!reqs.length) return <Section><p className="text-center text-[14px] text-ink/55">No requests here.</p></Section>;
  return (
    <div className={cx('grid gap-3', !compact && 'md:grid-cols-2')} data-testid="request-list">
      {reqs.map((r) => {
        const Icon = REQUEST_ICON[r.type];
        const mine = r.to === me.role || me.role === 'admin';
        return (
          <div key={r.id} className={cx('rounded-xl border bg-white p-4', r.urgent && r.status === 'open' ? 'border-[#f2b8b8]' : 'border-[#ebe9e4]')} data-testid={`request-${r.id}`}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: `${REQUEST_COLOUR[r.type]}1c` }}>
                <Icon className="h-5 w-5" style={{ color: REQUEST_COLOUR[r.type] }} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] text-ink">{REQUEST_NAME[r.type]}</span>
                  {r.urgent && <span className="rounded-full bg-[#dc3c3d] px-2 text-[11px] leading-[18px] text-white">Urgent</span>}
                  <span className={cx('rounded-full px-2 text-[11px] leading-[18px]', { open: 'bg-[#fff1c2] text-[#7a5a00]', accepted: 'bg-[#e3efff] text-[#1d5fb0]', done: 'bg-[#e4f6e7] text-[#0a6b1a]', rejected: 'bg-[#f1f0ee] text-ink/60' }[r.status])}>
                    {{ open: 'New', accepted: 'On it', done: 'Done', rejected: 'Refused' }[r.status]}
                  </span>
                </div>
                <div className="mt-0.5 text-[13px] text-ink/65">
                  {r.fromName} · {r.dept === 'office' ? 'Office' : r.dept} · {time(r.createdAt)} · goes to {ROLE_NAME[r.to]}
                </div>
                {r.machineId && <div className="mt-1 text-[13px] text-ink"><Wrench className="mr-1 inline h-3.5 w-3.5" />{r.machineId} · {machines[r.machineId]?.name ?? ''}{machines[r.machineId]?.status === 'down' ? <span className="text-[#c22f30]"> · stopped</span> : ''}</div>}
                {r.leave && <div className="mt-1 text-[13px] text-ink"><CalendarDays className="mr-1 inline h-3.5 w-3.5" />{day(r.leave.from)} to {day(r.leave.to)} · {r.leave.days} {r.leave.days === 1 ? 'day' : 'days'}</div>}
                {r.text && <div className="mt-1 text-[14px] text-ink/85">{r.text}</div>}
                {r.reply && <div className="mt-2 rounded-lg bg-[#f6f5f2] px-3 py-2 text-[13px] text-ink/80">{r.handledBy}: {r.reply}</div>}
              </div>
            </div>
            {mine && (r.status === 'open' || r.status === 'accepted') && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eeece7] pt-3">
                <input value={answer[r.id] ?? ''} onChange={(e) => setAnswer((a) => ({ ...a, [r.id]: e.target.value }))} placeholder="Reply (optional)" className="h-9 min-w-[160px] flex-1 rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none focus:border-ink" aria-label="Reply" />
                {r.status === 'open' && <Btn size="sm" onClick={() => handleRequest(r, 'accepted', me.name, answer[r.id])} testId={`req-accept-${r.id}`}>{r.type === 'leave' ? 'Approve' : 'On it'}</Btn>}
                <Btn size="sm" variant="solid" onClick={() => handleRequest(r, 'done', me.name, answer[r.id])} testId={`req-done-${r.id}`}>{r.type === 'machine' ? 'Fixed' : r.type === 'leave' ? 'Approve and close' : 'Done'}</Btn>
                <Btn size="sm" variant="text" onClick={() => handleRequest(r, 'rejected', me.name, answer[r.id])} testId={`req-reject-${r.id}`}>Refuse</Btn>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Raise a request: from the floor (a worker) or from the office (a signed-in account). */
export function RequestSheet({ open, onClose, who, type: preset, machineId, onDone }: {
  open: boolean; onClose: () => void; who: { name: string; uid?: string; workerId?: string; dept: FloorRequest['dept'] };
  type?: RequestType; machineId?: string; onDone?: (r: FloorRequest) => void;
}) {
  const routing = useFactory((s) => s.routing);
  const machines = useFactory((s) => s.machines);
  const [type, setType] = useState<RequestType>(preset ?? 'leave');
  const [text, setText] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setType(preset ?? 'leave'); setText(''); setFrom(''); setTo(''); setUrgent(preset === 'machine'); } }, [open, preset]);
  if (!open) return null;
  const days = from && to ? Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1) : 0;
  const ok = type === 'leave' ? from && to && to >= from : type === 'machine' ? !!machineId : true;
  const types: RequestType[] = machineId ? ['machine', 'needle', 'supplies', 'other'] : ['leave', 'complaint', 'needle', 'supplies', 'other'];
  return (
    <Sheet open onClose={onClose} title={machineId ? `Machine ${machineId}` : 'Leave or request'} testId="request-sheet">
      {machineId && <p className="mb-4 text-[14px] text-ink/70">{machines[machineId]?.name} · {machines[machineId]?.location}</p>}
      <div className="grid grid-cols-2 gap-2">
        {types.map((t) => {
          const Icon = REQUEST_ICON[t];
          return (
            <button key={t} type="button" onClick={() => setType(t)} aria-pressed={type === t} data-testid={`rq-type-${t}`}
              className={cx('flex h-14 items-center gap-2 rounded-xl border px-3 text-left text-[14px]', type === t ? 'border-ink bg-ink text-white' : 'border-line')}>
              <Icon className="h-5 w-5 shrink-0" style={{ color: type === t ? '#fff' : REQUEST_COLOUR[t] }} />{t === 'machine' ? 'Not working' : REQUEST_NAME[t]}
            </button>
          );
        })}
      </div>
      <div className="mt-5 space-y-4">
        {type === 'leave' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} data-testid="rq-from" /></Field>
            <Field label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} data-testid="rq-to" /></Field>
          </div>
        )}
        <Field label={type === 'leave' ? 'Reason' : type === 'needle' ? 'Which needle, how many' : 'What is wrong'}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={textareaCls} data-testid="rq-text" />
        </Field>
        <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-5 w-5 accent-[#dc3c3d]" data-testid="rq-urgent" />Urgent</label>
        <p className="text-[12px] text-ink/55">Goes to {ROLE_NAME[(routing ?? {})[type] ?? 'admin']}.</p>
        <Btn variant="brand" size="lg" className="w-full" disabled={!ok || busy} testId="rq-send" onClick={async () => {
          setBusy(true);
          const r = await raiseRequest({
            type, text: text.trim(), fromName: who.name, dept: who.dept, urgent,
            ...(who.uid ? { fromUid: who.uid } : {}), ...(who.workerId ? { fromWorkerId: who.workerId } : {}),
            ...(machineId && type !== 'leave' ? { machineId } : {}), ...(type === 'leave' ? { leave: { from, to, days } } : {}),
          }, routing ?? ({} as never));
          setBusy(false);
          onDone?.(r);
          onClose();
        }}><Send className="h-4 w-4" />Send request</Btn>
      </div>
    </Sheet>
  );
}

/**
 * Messages in a panel down the side of any screen: unread and urgent first,
 * reply in place, or open the full Messages screen.
 */
export function QuickInbox({ onClose }: { onClose: () => void }) {
  const me = useAuth((s) => s.user)!;
  const { threads, requests, reads } = useFactory();
  const go = useNav((s) => s.go);
  const [open, setOpen] = useState<string | null>(null);
  const [compose, setCompose] = useState<null | 'message' | 'task'>(null);
  const unread = (t: Thread) => t.status === 'open' && (!reads[t.id] || reads[t.id] < t.lastAt);
  const list = Object.values(threads).filter((t) => threadIsMine(t, me) && t.status === 'open')
    .sort((a, b) => Number(unread(b)) - Number(unread(a)) || Number(b.urgent) - Number(a.urgent) || b.lastAt.localeCompare(a.lastAt));
  const reqs = Object.values(requests).filter((r) => r.status === 'open' && (r.to === me.role || me.role === 'admin')).sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.createdAt.localeCompare(a.createdAt));
  const current = open ? threads[open] : undefined;
  return (
    <div className="flex h-full flex-col" data-testid="quick-inbox">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#eeece7] px-5">
        <div className="text-[18px] font-semibold tracking-[-0.02em] text-ink">Messages</div>
        <div className="flex items-center gap-1">
          <Btn size="sm" variant="brand" onClick={() => setCompose('message')} testId="qi-new"><MessageSquarePlus className="h-4 w-4" />New</Btn>
          <button type="button" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-lg text-ink/60 hover:bg-[#f6f5f2]" aria-label="Close messages" data-testid="qi-close">×</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {current ? <ThreadView t={current} onBack={() => setOpen(null)} /> : (
          <>
            {reqs.length > 0 && (
              <div className="mb-3">
                <div className="px-2 pb-1 text-[12px] font-medium text-ink/55">Floor requests for you · {reqs.length}</div>
                {reqs.slice(0, 4).map((r) => {
                  const Icon = REQUEST_ICON[r.type];
                  return (
                    <button key={r.id} type="button" onClick={() => { onClose(); go('inbox'); }} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-[#f6f5f2]">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ background: `${REQUEST_COLOUR[r.type]}1c` }}><Icon className="h-4 w-4" style={{ color: REQUEST_COLOUR[r.type] }} /></span>
                      <span className="min-w-0 flex-1 text-[13px]"><span className="text-ink">{REQUEST_NAME[r.type]} · {r.fromName}</span>{r.urgent && <b className="ml-1 font-medium text-[#c22f30]">urgent</b>}<span className="block truncate text-ink/55">{r.text}</span></span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="px-2 pb-1 text-[12px] font-medium text-ink/55">Conversations and tasks</div>
            {list.map((t) => (
              <button key={t.id} type="button" onClick={() => { setOpen(t.id); void markRead(me.uid, t.id); }} data-testid={`qi-${t.id}`}
                className={cx('flex w-full items-start gap-3 rounded-lg p-2.5 text-left hover:bg-[#f6f5f2]', t.urgent && unread(t) && 'bg-[#fff1f1]')}>
                <Avatar name={t.from.name} color={roleColour(t.from.role)} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className={cx('truncate text-[13px]', unread(t) ? 'font-semibold text-ink' : 'text-ink')}>{t.subject}</span>
                    {t.urgent && <span className="shrink-0 rounded-full bg-[#dc3c3d] px-1.5 text-[10px] leading-[16px] text-white">Urgent</span>}
                    {t.kind === 'task' && <span className="shrink-0 rounded-full bg-brand px-1.5 text-[10px] leading-[16px] text-ink">Task</span>}
                  </span>
                  <span className="block truncate text-[12px] text-ink/60">{t.from.name}: {t.lastText}</span>
                </span>
                {unread(t) && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#257de0]" aria-label="Unread" />}
              </button>
            ))}
            {!list.length && <p className="p-4 text-center text-[13px] text-ink/55">No open messages.</p>}
          </>
        )}
      </div>
      <div className="border-t border-[#eeece7] p-3">
        <Btn className="w-full" onClick={() => { onClose(); go('inbox'); }} testId="qi-all">Open all messages, tasks and requests</Btn>
      </div>
      <Compose kind={compose} onClose={() => setCompose(null)} onSent={(id) => { setCompose(null); setOpen(id); }} />
    </div>
  );
}
