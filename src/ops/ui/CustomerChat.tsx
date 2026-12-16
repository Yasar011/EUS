// The customer's page for one order, opened from the link the studio sends on
// WhatsApp. No login: the long random token in the link is the key. The chat
// model understands the question; the answer comes from the order's data, and
// anything that needs a person is flagged for the merchandiser.
import { Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { connect, db } from '../db';
import { QUICK, answer, chatModel, classify, type ChatModel } from '../ml/chat';
import type { ChatDoc, ChatMsg } from '../model';
import { localSeed } from '../seed';

export default function CustomerChat({ token }: { token: string }) {
  const [doc, setDoc] = useState<ChatDoc | null | undefined>(undefined);
  const [cm, setCm] = useState<ChatModel | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let off: (() => void) | undefined;
    void connect(() => localSeed()).then(() => { off = db().watch<ChatDoc>(`chats/${token}`, (d) => setDoc(d ?? null)); }).catch(() => setDoc(null));
    void chatModel().then(setCm).catch(() => undefined);
    return () => off?.();
  }, [token]);
  const msgs = useMemo(() => Object.entries(doc?.msgs ?? {}).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), [doc]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  if (doc === undefined) return <div className="grid min-h-[100dvh] place-items-center bg-[#f4f1ea] text-[15px] text-ink/60">Opening your chat…</div>;
  if (doc === null || !doc.snap) return <div className="grid min-h-[100dvh] place-items-center bg-[#f4f1ea] p-6 text-center text-[15px] text-ink/70" data-testid="chat-invalid">This link is not valid. Please ask the Eudaemon studio for a new one.</div>;
  const s = doc.snap;

  async function ask(q: string, intent?: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setText('');
    const at = new Date().toISOString();
    await db().push(`chats/${token}/msgs`, { from: 'customer', text: q.trim().slice(0, 600), at } satisfies ChatMsg);
    const r = intent ? { intent, confidence: 1, sure: true } : cm ? classify(cm, q) : { intent: 'out_of_scope', confidence: 0, sure: false };
    const a = answer(r.intent, s, r.sure);
    await db().push(`chats/${token}/msgs`, { from: 'bot', text: a.text, at: new Date(Date.now() + 1).toISOString(), intent: r.intent, confidence: Math.round(r.confidence * 1000) / 1000, needsPerson: a.needsPerson } satisfies ChatMsg);
    setBusy(false);
  }
  const done = s.steps.filter((x) => x.done).length;

  return (
    <div className="mx-auto flex h-[100dvh] max-w-[560px] flex-col bg-[#f4f1ea] font-sans text-ink" data-testid="customer-chat">
      <header className="shrink-0 bg-[#2b2b2b] px-4 pb-3 pt-4 text-white">
        <div className="text-[13px] font-semibold tracking-[0.2em]">EUDAEMON</div>
        <div className="mt-1 text-[17px]">Hello {s.first}: your {s.garmentLabel.toLowerCase()}</div>
        <div className="text-[12px] text-white/65">{s.orderId} · {s.colour}</div>
        <ol className="mt-3 flex gap-1" aria-label="Progress" data-testid="chat-progress">
          {s.steps.map((x) => (
            <li key={x.label} className="flex-1"><span className={`block h-1.5 rounded-full ${x.done ? 'bg-[#f2c94c]' : 'bg-white/25'}`} /><span className="mt-1 block truncate text-[10px] text-white/70">{x.label}</span></li>
          ))}
        </ol>
        <div className="mt-1 text-[12px] text-white/80">{s.stage === 'ready' ? 'Ready' : s.stage === 'delivered' ? 'Handed over' : `${done} of ${s.steps.length} steps done · now: ${s.stageLabel}`}</div>
      </header>
      <main className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4" aria-live="polite">
        <Bubble m={{ from: 'bot', text: `Ask me about your order: where it is, when it will be ready, your fitting or what is left to pay. A person from the studio reads this chat too.`, at: doc.createdAt }} />
        {msgs.map((m) => <Bubble key={m.id} m={m} />)}
        <div ref={end} />
      </main>
      <div className="shrink-0 border-t border-black/10 bg-white px-3 pb-3 pt-2">
        <div className="mb-2 flex gap-1.5 overflow-x-auto" data-testid="chat-quick">
          {QUICK.map((q) => <button key={q.intent} type="button" disabled={busy} onClick={() => void ask(q.label, q.intent)} className="shrink-0 rounded-full border border-[#2b2b2b]/25 px-3 py-1.5 text-[13px] active:bg-black/5" data-testid={`chat-q-${q.intent}`}>{q.label}</button>)}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={600} placeholder="Type a message" className="h-11 min-w-0 flex-1 rounded-full border border-black/15 bg-[#fafaf8] px-4 text-[15px] outline-none focus:border-ink/40" aria-label="Message" data-testid="chat-input" />
          <button type="submit" disabled={busy || !text.trim()} className="grid h-11 w-11 place-items-center rounded-full bg-[#2b2b2b] text-white disabled:opacity-40" aria-label="Send" data-testid="chat-send"><Send className="h-5 w-5" /></button>
        </form>
      </div>
    </div>
  );
}

function Bubble({ m }: { m: ChatMsg }) {
  const mine = m.from === 'customer';
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`} data-testid={`chat-msg-${m.from}`}>
      <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm ${mine ? 'rounded-br-sm bg-[#dff0d0]' : 'rounded-bl-sm bg-white'}`}>
        {!mine && <div className="mb-0.5 text-[11px] font-semibold text-[#8a6d1f]">{m.from === 'staff' ? m.by ?? 'Eudaemon studio' : 'Eudaemon assistant'}</div>}
        {m.text}
        <div className="mt-0.5 text-right text-[10px] text-ink/45">{new Date(m.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</div>
      </div>
    </div>
  );
}
