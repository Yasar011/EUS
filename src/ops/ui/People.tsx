// Admin: login accounts for each department, and the people on the floor with
// their badge QR (scanned at the department screen to start and end work).
import { Printer, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth';
import { addMachine, addWorker, saveRouting, setMachine, setUserActive, setUserRole, setWorker } from '../actions';
import { auth, db, LocalDb } from '../db';
import { CAN_ASSIGN, DEFAULT_ROUTING, DEPTS, DEPT_COLOUR, DEPT_NAME, MESSAGE_RULES, REQUEST_NAME, ROLE_NAME, qrText, type Dept, type Machine, type RequestType, type Role, type Routing, type Worker } from '../model';
import { ROLE_TABS, TAB_NAME } from './Workspace';
import { useFactory } from '../live';
import { localSeed } from '../seed';
import { Btn, Field, PageHead, PrintPortal, Qr, Section, cx, inputAuto, inputCls, inputSmall } from './kit';

const ROLES = Object.keys(ROLE_NAME) as Role[];
const WDEPTS: Worker['dept'][] = [...DEPTS, 'stores', 'maintenance'];

export default function People() {
  const me = useAuth((s) => s.user)!;
  const { users, workers } = useFactory();
  const [f, setF] = useState({ username: '', password: '', name: '', role: 'sewing' as Role });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [w, setW] = useState({ name: '', dept: 'sewing' as Worker['dept'] });
  const [badges, setBadges] = useState<Worker[] | null>(null);
  const staff = Object.values(users).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  const floor = Object.values(workers).sort((a, b) => a.dept.localeCompare(b.dept) || a.name.localeCompare(b.name));

  return (
    <div data-testid="people-admin">
      <PageHead title="People and rules" sub="Who can sign in, who works on the floor, the machines, and where requests and messages go." />
      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Sign-in accounts">
          <form className="grid gap-3 border border-rule p-4 sm:grid-cols-2" onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true); setMsg(null);
            try {
              const u = await auth().createStaff(f);
              setMsg({ ok: true, text: `${u.name} can now sign in as “${u.username}”.` });
              setF({ username: '', password: '', name: '', role: f.role });
            } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
            setBusy(false);
          }}>
            <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} data-testid="new-name" /></Field>
            <Field label="Department or role">
              <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} className={inputCls} data-testid="new-role">
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
              </select>
            </Field>
            <Field label="Username" hint="Letters, numbers, dots"><input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoCapitalize="none" className={inputCls} data-testid="new-username" /></Field>
            <Field label="Password" hint="At least 6 characters; share it in person"><input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" className={inputCls} data-testid="new-password" /></Field>
            <div className="sm:col-span-2 flex items-center gap-3">
              <Btn variant="solid" type="submit" disabled={busy || !f.username || !f.password} testId="new-save"><UserPlus className="h-4 w-4" />Add account</Btn>
              {msg && <span role="status" className={cx('text-[13px]', msg.ok ? 'text-[#0a5d17]' : 'text-[#9b2c1f]')} data-testid="new-msg">{msg.text}</span>}
            </div>
          </form>
          <table className="mt-5 w-full text-[14px]" data-testid="staff-table">
            <tbody>
              {staff.map((u) => (
                <tr key={u.uid} className="border-b border-rule">
                  <td className="py-2.5"><div className={cx(!u.active && 'text-ink/40 line-through')}>{u.name}</div><div className="text-[12px] text-ink/55">{u.username}</div></td>
                  <td>
                    <select value={u.role} disabled={u.uid === me.uid} onChange={(e) => setUserRole(u.uid, e.target.value)} className={inputSmall} aria-label={`Role of ${u.name}`}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
                    </select>
                  </td>
                  <td className="text-right">
                    {u.uid !== me.uid && <Btn size="sm" variant="text" onClick={() => setUserActive(u.uid, !u.active)} testId={`toggle-${u.username}`}>{u.active ? 'Turn off' : 'Turn on'}</Btn>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-ink/55">Turning an account off signs it out on every device. To change a password in the live system, use Firebase console → Authentication.</p>
        </Section>

        <Section title="People on the floor" aside={<Btn size="sm" onClick={() => setBadges(floor.filter((x) => x.active))} testId="print-badges"><Printer className="h-3.5 w-3.5" />Print badges</Btn>}>
          <form className="flex flex-wrap gap-2 border border-rule p-4" onSubmit={async (e) => { e.preventDefault(); if (!w.name.trim()) return; await addWorker(w.name, w.dept); setW({ ...w, name: '' }); }}>
            <input value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} placeholder="Name" className={cx(inputAuto, 'min-w-0 flex-1')} data-testid="worker-name" aria-label="Worker name" />
            <select value={w.dept} onChange={(e) => setW({ ...w, dept: e.target.value as Worker['dept'] })} className={inputAuto} aria-label="Department" data-testid="worker-dept">
              {WDEPTS.map((d) => <option key={d} value={d}>{d === 'stores' ? 'Stores' : d === 'maintenance' ? 'Maintenance' : DEPT_NAME[d]}</option>)}
            </select>
            <Btn variant="solid" type="submit" testId="worker-save">Add</Btn>
          </form>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2" data-testid="worker-list">
            {floor.map((x) => (
              <li key={x.id} className={cx('flex items-center gap-3 border border-rule p-3', !x.active && 'opacity-45')}>
                <Qr text={qrText.worker(x.id)} size={56} />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] text-ink">{x.name}</div>
                  <div className="text-[12px] text-ink/55">{x.id} · {x.dept === 'stores' ? 'Stores' : x.dept === 'maintenance' ? 'Maintenance' : DEPT_NAME[x.dept]}</div>
                </div>
                <Btn size="sm" variant="text" onClick={() => setWorker(x.id, { active: !x.active })}>{x.active ? 'Remove' : 'Bring back'}</Btn>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <Machines />
      <Rules />

      {db().mode === 'local' && (
        <Section title="Demo data" className="mt-5">
          <p className="mb-3 text-[14px] text-ink/65">This copy runs on this device only. Start again with the sample orders and stock:</p>
          <Btn onClick={() => { (db() as LocalDb).reset(localSeed()); }} testId="reset-demo">Reset demo data</Btn>
        </Section>
      )}

      {badges && (
        <PrintPortal onDone={() => setBadges(null)}>
          <div className="grid grid-cols-3 gap-[5mm] font-sans text-black">
            {badges.map((x) => (
              <div key={x.id} className="flex h-[54mm] flex-col items-center justify-center border border-[#999] p-[4mm] text-center" style={{ breakInside: 'avoid' }}>
                <div className="text-[8pt] tracking-[0.3em]">EUDAEMON</div>
                <Qr text={qrText.worker(x.id)} size={110} className="mt-[2mm]" />
                <div className="mt-[2mm] text-[13pt] font-medium">{x.name}</div>
                <div className="text-[8pt]">{x.id} · {x.dept}</div>
              </div>
            ))}
          </div>
        </PrintPortal>
      )}
    </div>
  );
}

function Machines() {
  const machines = useFactory((s) => s.machines);
  const [f, setF] = useState({ name: '', dept: 'sewing' as Dept, location: '' });
  const [print, setPrint] = useState<Machine[] | null>(null);
  const list = Object.values(machines).sort((a, b) => a.id.localeCompare(b.id));
  return (
    <Section title={`Machines · ${list.length}`} className="mt-5" aside={<Btn size="sm" onClick={() => setPrint(list)} testId="print-machines"><Printer className="h-3.5 w-3.5" />Print machine stickers</Btn>}>
      <p className="mb-3 text-[13px] text-ink/60">Stick the QR on each machine. A worker scans it to report a problem or ask for a needle; the machine shows as stopped until it is fixed.</p>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (!f.name.trim()) return; await addMachine({ name: f.name.trim(), dept: f.dept, ...(f.location.trim() ? { location: f.location.trim() } : {}) }); setF({ ...f, name: '' }); }}>
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Machine, e.g. Juki lockstitch (4)" className={cx(inputAuto, 'min-w-0 flex-1')} aria-label="Machine name" data-testid="machine-name" />
        <select value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value as Dept })} className={inputAuto} aria-label="Department">{DEPTS.map((d) => <option key={d} value={d}>{DEPT_NAME[d]}</option>)}</select>
        <input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Where" className={cx(inputAuto, 'w-32')} aria-label="Where" />
        <Btn variant="solid" type="submit" testId="machine-save">Add</Btn>
      </form>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="machine-list">
        {list.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-xl border border-[#ebe9e4] p-3" style={{ borderLeft: `4px solid ${DEPT_COLOUR[m.dept]}` }}>
            <Qr text={qrText.machine(m.id)} size={48} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] text-ink">{m.name}</div>
              <div className="text-[12px] text-ink/55">{m.id} · {DEPT_NAME[m.dept]}{m.location ? ` · ${m.location}` : ''}</div>
            </div>
            {m.status === 'down'
              ? <Btn size="sm" onClick={() => setMachine(m.id, { status: 'ok', downSince: null })}>Mark fixed</Btn>
              : <span className="inline-flex items-center gap-1.5 text-[12px] text-[#0a7d1d]"><span className="h-2 w-2 rounded-full bg-[#0aac23]" />Running</span>}
          </li>
        ))}
      </ul>
      {print && (
        <PrintPortal onDone={() => setPrint(null)}>
          <div className="grid grid-cols-4 gap-[4mm] font-sans text-black">
            {print.map((m) => (
              <div key={m.id} className="flex h-[48mm] flex-col items-center justify-center border border-[#999] p-[3mm] text-center" style={{ breakInside: 'avoid' }}>
                <Qr text={qrText.machine(m.id)} size={100} />
                <div className="mt-[1.5mm] text-[12pt] font-medium">{m.id}</div>
                <div className="text-[7.5pt] leading-tight">{m.name}</div>
                <div className="mt-[1mm] text-[6.5pt] tracking-[0.2em]">SCAN TO REPORT A PROBLEM</div>
              </div>
            ))}
          </div>
        </PrintPortal>
      )}
    </Section>
  );
}

const TYPES = Object.keys(REQUEST_NAME) as RequestType[];
const ROLES_ALL = Object.keys(ROLE_NAME) as Role[];

function Rules() {
  const routing = useFactory((s) => s.routing) ?? DEFAULT_ROUTING;
  const [draft, setDraft] = useState<Routing | null>(null);
  const r = draft ?? routing;
  return (
    <div className="mt-5 grid gap-5 xl:grid-cols-2" data-testid="rules">
      <Section title="Where floor requests go">
        <table className="w-full text-[14px]">
          <tbody>
            {TYPES.map((t) => (
              <tr key={t} className="border-b border-[#f1efea]">
                <td className="py-2">{REQUEST_NAME[t]}</td>
                <td className="py-2 text-right">
                  <select value={r[t]} onChange={(e) => setDraft({ ...r, [t]: e.target.value as Role })} className={inputSmall} aria-label={`${REQUEST_NAME[t]} goes to`} data-testid={`route-${t}`}>
                    {ROLES_ALL.map((x) => <option key={x} value={x}>{ROLE_NAME[x]}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex items-center gap-3">
          <Btn variant="solid" size="sm" disabled={!draft} onClick={async () => { if (draft) { await saveRouting(draft); setDraft(null); } }} testId="route-save">Save</Btn>
          <span className="text-[12px] text-ink/55">The admin and the founder see every request as well.</span>
        </div>
      </Section>
      <Section title="Who can message whom">
        <div className="max-h-[380px] overflow-y-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">From</th><th className="font-normal">Can write to</th><th className="font-normal">Tasks</th></tr></thead>
            <tbody>
              {ROLES_ALL.map((x) => (
                <tr key={x} className="border-t border-[#f1efea] align-top">
                  <td className="py-2 pr-3 text-ink">{ROLE_NAME[x]}</td>
                  <td className="py-2 pr-3 text-ink/70">{MESSAGE_RULES[x].map((y) => ROLE_NAME[y]).join(', ')}</td>
                  <td className="py-2">{CAN_ASSIGN.includes(x) ? 'Can give' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] text-ink/55">Anyone can mark a message urgent. Urgent messages show in red at the top of the reader’s dashboard.</p>
      </Section>
      <Section title="What each role can open" className="xl:col-span-2">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <tbody>
              {ROLES_ALL.map((x) => (
                <tr key={x} className="border-b border-[#f1efea]">
                  <td className="w-40 py-2 text-ink">{ROLE_NAME[x]}</td>
                  <td className="py-2 text-ink/70">{ROLE_TABS[x].map((t) => (t === 'overview' && x === 'sales' ? 'My dashboard' : TAB_NAME[t])).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
