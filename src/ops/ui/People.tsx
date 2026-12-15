// Admin: login accounts for each department, and the people on the floor with
// their badge QR (scanned at the department screen to start and end work).
import { Printer, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth';
import { addWorker, setUserActive, setUserRole, setWorker } from '../actions';
import { auth, db, LocalDb } from '../db';
import { DEPTS, DEPT_NAME, ROLE_NAME, qrText, type Role, type Worker } from '../model';
import { useFactory } from '../live';
import { localSeed } from '../seed';
import { Btn, Field, PageHead, PrintPortal, Qr, Section, cx, inputAuto, inputCls } from './kit';

const ROLES = Object.keys(ROLE_NAME) as Role[];
const WDEPTS: Worker['dept'][] = [...DEPTS, 'stores'];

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
      <PageHead title="People" sub="Who can sign in, and who works on the floor." />
      <div className="grid gap-10 xl:grid-cols-2">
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
                    <select value={u.role} disabled={u.uid === me.uid} onChange={(e) => setUserRole(u.uid, e.target.value)} className={cx(inputAuto, 'h-9 text-[13px]')} aria-label={`Role of ${u.name}`}>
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
              {WDEPTS.map((d) => <option key={d} value={d}>{d === 'stores' ? 'Stores' : DEPT_NAME[d]}</option>)}
            </select>
            <Btn variant="solid" type="submit" testId="worker-save">Add</Btn>
          </form>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2" data-testid="worker-list">
            {floor.map((x) => (
              <li key={x.id} className={cx('flex items-center gap-3 border border-rule p-3', !x.active && 'opacity-45')}>
                <Qr text={qrText.worker(x.id)} size={56} />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] text-ink">{x.name}</div>
                  <div className="text-[12px] text-ink/55">{x.id} · {x.dept === 'stores' ? 'Stores' : DEPT_NAME[x.dept]}</div>
                </div>
                <Btn size="sm" variant="text" onClick={() => setWorker(x.id, { active: !x.active })}>{x.active ? 'Remove' : 'Bring back'}</Btn>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      {db().mode === 'local' && (
        <Section title="Demo data" className="mt-10">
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
