import { useState } from 'react';
import { useAuth } from './auth';
import { useWide } from './useWide';
import { PrimaryButton } from './components/ui';
import { catalogue } from './data/catalogue';

/** Staff sign-in, in the shop's look: one photograph, the wordmark, two fields. */
export function Login() {
  const signIn = useAuth((s) => s.signIn);
  const wide = useWide();
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const photo = catalogue.styles.find((s) => s.id === 'jacket-nomad')?.image ?? catalogue.styles[0].image;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.trim() || !password) { setError('Enter your username and password.'); return; }
    if (!signIn(user, password)) { setError('That username or password isn’t right.'); setPassword(''); }
  };

  const field = 'mt-2 h-12 w-full border px-3 text-[15px] outline-none';
  return (
    <div className="flex h-[100dvh] bg-white">
      {wide && (
        <div className="relative w-1/2 bg-studio">
          <img src={photo} alt="" className="absolute inset-0 h-full w-full object-contain" />
        </div>
      )}
      <div className="flex flex-1 flex-col items-center justify-center px-6">
        <form onSubmit={submit} className="w-full max-w-[360px]" data-testid="login">
          <div className="text-center text-[30px] font-semibold leading-none tracking-[0.08em] text-ink">EUDAEMON</div>
          <div className="mt-3 text-center font-serif text-[22px] italic text-ink/70">Sales studio</div>
          <label className="mt-12 block">
            <span className="text-[12px] uppercase tracking-[0.14em] text-ink/60">Username</span>
            <input value={user} onChange={(e) => { setUser(e.target.value); setError(''); }} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              className={field} data-testid="login-user" />
          </label>
          <label className="mt-6 block">
            <span className="flex items-baseline justify-between">
              <span className="text-[12px] uppercase tracking-[0.14em] text-ink/60">Password</span>
              <button type="button" onClick={() => setShow((v) => !v)} className="min-h-[32px] text-[13px] text-ink/60 underline-offset-4 hover:underline">{show ? 'Hide' : 'Show'}</button>
            </span>
            <input value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} type={show ? 'text' : 'password'} autoComplete="current-password"
              className={field} data-testid="login-pass" />
          </label>
          <p className="mt-3 min-h-[20px] text-[13px] text-[#7a2e25]" role="alert" data-testid="login-error">{error}</p>
          <div className="mt-4 [&>button]:w-full"><PrimaryButton type="submit" testId="login-submit">Sign in</PrimaryButton></div>
          <p className="mt-8 text-center text-[12px] text-ink/45">For Eudaemon studio staff</p>
        </form>
      </div>
    </div>
  );
}
