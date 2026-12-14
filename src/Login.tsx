import { ArrowRight, CircleAlert, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from './auth';

/** Staff sign-in: a white card on the brand yellow. */
export function Login() {
  const signIn = useAuth((s) => s.signIn);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.trim() || !password) { setError('Enter your username and password.'); return; }
    if (!signIn(user, password)) { setError('That username or password isn’t right.'); setPassword(''); }
  };

  const label = 'mb-2 block text-[12px] font-semibold uppercase tracking-[0.12em] text-ink/70';
  const box = 'flex h-[52px] items-center border border-line bg-white transition-colors focus-within:border-ink';
  const input = 'h-full min-w-0 flex-1 border-0 bg-transparent pr-3 text-[15px] text-ink outline-none !shadow-none placeholder:text-ink/35';
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-brand px-5 py-10" data-testid="login-screen">
      <form onSubmit={submit} noValidate data-testid="login"
        className="w-full max-w-[420px] bg-white px-8 pb-9 pt-11 shadow-[0_30px_70px_-20px_rgba(70,52,0,0.35)] sm:px-11">
        <div className="text-center leading-none text-ink">
          <div className="text-[32px] font-semibold tracking-[0.05em]">EUDAEMON</div>
          <div className="mt-3 text-[12px] font-semibold tracking-[0.55em] [margin-right:-0.55em] text-ink/70">EOS</div>
        </div>
        <div className="mx-auto mt-7 h-px w-10 bg-brand" aria-hidden />

        <h1 className="mt-7 font-serif text-[28px] leading-tight text-ink">Sign in</h1>
        <p className="mt-1 text-[14px] text-ink/60">Use your studio account to continue.</p>

        <div className="mt-7">
          <label htmlFor="login-user" className={label}>Username</label>
          <div className={box}>
            <User className="mx-3.5 h-[18px] w-[18px] shrink-0 text-ink/45" strokeWidth={1.5} aria-hidden />
            <input id="login-user" value={user} onChange={(e) => { setUser(e.target.value); setError(''); }} placeholder="Your name"
              autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={input} data-testid="login-user" />
          </div>
        </div>

        <div className="mt-5">
          <label htmlFor="login-pass" className={label}>Password</label>
          <div className={box}>
            <Lock className="mx-3.5 h-[18px] w-[18px] shrink-0 text-ink/45" strokeWidth={1.5} aria-hidden />
            <input id="login-pass" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} type={show ? 'text' : 'password'}
              placeholder="Your password" autoComplete="current-password" className={input} data-testid="login-pass" />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
              className="grid h-full w-12 shrink-0 place-items-center text-ink/50 transition-colors hover:text-ink" data-testid="login-show">
              {show ? <EyeOff className="h-[18px] w-[18px]" strokeWidth={1.5} /> : <Eye className="h-[18px] w-[18px]" strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        <p className="mt-3 flex min-h-[22px] items-center gap-2 text-[13px] text-[#9b2c1f]" role="alert" data-testid="login-error">
          {error && <><CircleAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />{error}</>}
        </p>

        <button type="submit" data-testid="login-submit"
          className="group mt-3 flex h-[52px] w-full items-center justify-center gap-2 bg-ink text-[15px] tracking-[0.06em] text-white transition-colors hover:bg-black">
          Sign in
          <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden />
        </button>
      </form>
      <p className="mt-6 flex items-center gap-2 text-[12px] tracking-[0.04em] text-ink/75">
        <ShieldCheck className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        For Eudaemon studio staff only
      </p>
    </div>
  );
}
