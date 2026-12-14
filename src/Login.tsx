import { useState } from 'react';
import { useAuth } from './auth';
import { PrimaryButton } from './components/ui';

/** Staff sign-in on the brand yellow: the EUDAEMON wordmark, EOS, two fields. */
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

  const field = 'mt-2 h-12 w-full border border-transparent bg-white px-3 text-[15px] outline-none focus:border-ink';
  const label = 'text-[12px] uppercase tracking-[0.14em] text-ink/80';
  return (
    <div className="flex h-[100dvh] flex-col items-center justify-center bg-brand px-6" data-testid="login-screen">
      <form onSubmit={submit} className="w-full max-w-[360px]" data-testid="login">
        <h1 className="text-center leading-none text-ink">
          <span className="block text-[46px] font-semibold tracking-[0.05em]">EUDAEMON</span>
          <span className="mt-4 block text-[14px] font-semibold tracking-[0.6em] [margin-right:-0.6em]">EOS</span>
        </h1>
        <div className="mt-2 text-center font-serif text-[20px] italic text-ink/80">Sales studio</div>
        <label className="mt-12 block">
          <span className={label}>Username</span>
          <input value={user} onChange={(e) => { setUser(e.target.value); setError(''); }} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            className={field} data-testid="login-user" />
        </label>
        <label className="mt-6 block">
          <span className="flex items-baseline justify-between">
            <span className={label}>Password</span>
            <button type="button" onClick={() => setShow((v) => !v)} className="min-h-[32px] text-[13px] text-ink/80 underline-offset-4 hover:underline">{show ? 'Hide' : 'Show'}</button>
          </span>
          <input value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} type={show ? 'text' : 'password'} autoComplete="current-password"
            className={field} data-testid="login-pass" />
        </label>
        <p className="mt-3 min-h-[20px] text-[13px] font-semibold text-[#5c1f18]" role="alert" data-testid="login-error">{error}</p>
        <div className="mt-4 [&>button]:w-full"><PrimaryButton type="submit" testId="login-submit">Sign in</PrimaryButton></div>
        <p className="mt-8 text-center text-[12px] text-ink/70">For Eudaemon studio staff</p>
      </form>
    </div>
  );
}
