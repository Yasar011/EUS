// The merchandiser's side of customer chat: start a link for an order, send it
// on WhatsApp, read the conversation, and reply with a drafted answer built
// from the order's data. Also drafts replies to messages pasted from WhatsApp.
import { Copy, Link2, MessageCircle, Send, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth';
import { markChatHandled, saveChatSnap, sendChat, startChat } from '../actions';
import { answer, chatModel, classify, type ChatModel } from '../ml/chat';
import { useFactory } from '../live';
import { DEFAULT_CALENDAR, type ChatDoc, type ChatMsg, type Job } from '../model';
import { Btn, Section, cx, textareaCls, time } from './kit';
import { buildSnap, sameSnap, useChatSnap, useForecasts } from './forecast';
import { useNav } from './Workspace';

export const chatLink = (token: string) => `${window.location.origin}${window.location.pathname}#/chat/${token}`;

/** A chat is waiting when its last message needs a person and nobody has answered since. */
export function waiting(c: ChatDoc): boolean {
  const list = Object.values(c.msgs ?? {}).sort((a, b) => a.at.localeCompare(b.at));
  const lastStaff = list.filter((m) => m.from === 'staff').pop()?.at ?? '';
  const handled = c.handledAt ?? '';
  return list.some((m) => m.needsPerson && m.at > lastStaff && m.at > handled);
}

export function useChatModel() {
  const [cm, setCm] = useState<ChatModel | null>(null);
  useEffect(() => { void chatModel().then(setCm).catch(() => undefined); }, []);
  return cm;
}

/** Keeps every chat's snapshot in step with the order (runs on staff devices). */
export function ChatPublisher() {
  const { chats, jobs, orders, fittings, calendar } = useFactory();
  const forecasts = useForecasts();
  useEffect(() => {
    Object.entries(chats).forEach(([token, c]) => {
      const j = jobs[c.jobId];
      if (!j) return;
      const snap = buildSnap(j, orders[j.orderId], fittings[j.id], calendar ?? DEFAULT_CALENDAR, forecasts[j.id]);
      if (!sameSnap(snap, c.snap)) void saveChatSnap(token, { ...snap, updatedAt: new Date().toISOString() });
    });
  }, [chats, jobs, orders, fittings, calendar, forecasts]);
  return null;
}

/** Banner on the Orders page: customers waiting for a person. */
export function WaitingChats() {
  const chats = useFactory((s) => s.chats);
  const go = useNav((s) => s.go);
  const list = Object.values(chats).filter(waiting);
  if (!list.length) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#fff4e5] px-4 py-2.5 text-[14px] text-[#7a4a00]" data-testid="chats-waiting">
      <MessageCircle className="h-4 w-4" /><b>{list.length} customer{list.length > 1 ? 's' : ''} waiting for a reply</b>
      {list.map((c) => <button key={c.orderId} type="button" className="rounded-full bg-white px-2.5 py-0.5 text-[13px] underline-offset-2 hover:underline" onClick={() => go('orders', c.orderId)}>{c.orderId}</button>)}
    </div>
  );
}

export function ChatPanel({ job, phone }: { job: Job; phone: string }) {
  const user = useAuth((s) => s.user)!;
  const chats = useFactory((s) => s.chats);
  const forecasts = useForecasts();
  const snap = useChatSnap(job, forecasts[job.id]);
  const cm = useChatModel();
  const entry = Object.entries(chats).find(([, c]) => c.jobId === job.id);
  const token = entry?.[0];
  const doc = entry?.[1];
  const msgs = useMemo(() => Object.entries(doc?.msgs ?? {}).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), [doc]);
  const [reply, setReply] = useState('');
  const [pasted, setPasted] = useState('');
  const [draft, setDraft] = useState<{ text: string; intent: string; sure: boolean } | null>(null);
  const [copied, setCopied] = useState('');
  const draftFor = (text: string) => {
    if (!cm || !snap) return null;
    const r = classify(cm, text);
    // A person checks every draft, so give the closest grounded answer even when the model is unsure.
    return { text: answer(r.intent, snap, true).text.replace(/ I have passed (this|your request) to the (Eudaemon )?team[^.]*\./, '').trim(), intent: r.intent, sure: r.sure };
  };
  const copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); setCopied(what); window.setTimeout(() => setCopied(''), 2000); } catch { setCopied('Copy did not work: select the text instead'); } };
  const lastCustomer = [...msgs].reverse().find((m) => m.from === 'customer');
  const wa = (text: string) => `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(text)}`;

  return (
    <Section title="Customer chat" className="mt-5" icon={<MessageCircle className="h-4 w-4 text-[#f47230]" />} aside={doc && waiting(doc) ? <span className="rounded-full bg-[#fff4e5] px-2 text-[12px] leading-[22px] text-[#7a4a00]">Waiting for you</span> : undefined}>
      <div data-testid="chat-panel">
        {!token ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[14px] text-ink/70">Give {job.customerName.split(' ')[0]} a link to ask about this order any time. The assistant answers from the order; you see everything and reply when it needs a person.</p>
            <Btn variant="solid" disabled={!snap} testId="chat-start" onClick={async () => { if (snap) await startChat(job.id, job.orderId, { ...snap, updatedAt: new Date().toISOString() }, user.name); }}><Link2 className="h-4 w-4" />Start a chat link</Btn>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-[#f6f5f2] px-2 py-1.5 text-[12px]" data-testid="chat-link">{chatLink(token)}</code>
              <Btn size="sm" onClick={() => copy(chatLink(token), 'Link copied')} testId="chat-copy"><Copy className="h-3.5 w-3.5" />Copy</Btn>
              {phone && <a className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1f8f4e] px-3 text-[13px] text-white" target="_blank" rel="noreferrer" href={wa(`Hi ${job.customerName.split(' ')[0]}, you can follow your Eudaemon order ${job.orderId} and ask us anything here: ${chatLink(token)}`)} data-testid="chat-wa">Send on WhatsApp</a>}
              {copied && <span className="text-[12px] text-[#0a5d17]" role="status">{copied}</span>}
            </div>
            <ul className="mt-3 max-h-[280px] space-y-1.5 overflow-y-auto rounded-xl bg-[#f6f5f2] p-3 text-[13px]" data-testid="chat-log">
              {!msgs.length && <li className="text-ink/55">No messages yet.</li>}
              {msgs.map((m: ChatMsg & { id: string }) => (
                <li key={m.id} className={cx('rounded-lg px-2.5 py-1.5', m.from === 'customer' ? 'bg-white' : m.from === 'staff' ? 'bg-[#eaf3e3]' : 'bg-[#efeeea]')}>
                  <span className="mr-1.5 text-[11px] font-semibold text-ink/55">{m.from === 'customer' ? job.customerName.split(' ')[0] : m.from === 'staff' ? m.by ?? 'Studio' : 'Assistant'}</span>{m.text}
                  <span className="ml-1.5 text-[11px] text-ink/40">{time(m.at)}{m.intent ? ` · ${m.intent.replace(/_/g, ' ')} ${Math.round((m.confidence ?? 0) * 100)}%` : ''}</span>
                  {m.needsPerson && <span className="ml-1.5 rounded-full bg-[#fff4e5] px-1.5 text-[11px] text-[#7a4a00]">needs a person</span>}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-start gap-2">
              <textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the customer" className={cx(textareaCls, 'min-w-[240px] flex-1')} data-testid="chat-reply" />
              <div className="flex flex-col gap-1.5">
                <Btn size="sm" disabled={!lastCustomer || !cm} onClick={() => { const d = lastCustomer && draftFor(lastCustomer.text); if (d) setReply(d.text); }} testId="chat-draft"><Sparkles className="h-3.5 w-3.5" />Draft reply</Btn>
                <Btn size="sm" variant="solid" disabled={!reply.trim()} testId="chat-send-staff" onClick={async () => { await sendChat(token, { from: 'staff', text: reply.trim().slice(0, 600), at: new Date().toISOString(), by: user.name }); await markChatHandled(token); setReply(''); }}><Send className="h-3.5 w-3.5" />Send</Btn>
              </div>
            </div>
          </>
        )}
        <details className="mt-4 rounded-xl border border-[#ebe9e4] p-3 text-[13px]">
          <summary className="cursor-pointer font-medium" data-testid="wa-helper-open">Draft a reply to a WhatsApp message</summary>
          <textarea rows={2} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste what the customer wrote on WhatsApp" className={cx(textareaCls, 'mt-2')} data-testid="wa-paste" />
          <div className="mt-2 flex gap-2"><Btn size="sm" disabled={!pasted.trim() || !cm} onClick={() => setDraft(draftFor(pasted))} testId="wa-draft"><Sparkles className="h-3.5 w-3.5" />Draft</Btn></div>
          {draft && (
            <div className="mt-2 rounded-lg bg-[#f6f5f2] p-2.5" data-testid="wa-draft-text">
              <div className="text-[11px] text-ink/55">Understood as {draft.intent.replace(/_/g, ' ')}{draft.sure ? '' : ' (not sure: check it)'}</div>
              <textarea rows={3} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} className={cx(textareaCls, 'mt-1')} />
              <div className="mt-2 flex gap-2">
                <Btn size="sm" onClick={() => copy(draft.text, 'Reply copied')}><Copy className="h-3.5 w-3.5" />Copy</Btn>
                {phone && <a className="inline-flex h-8 items-center rounded-full bg-[#1f8f4e] px-3 text-[13px] text-white" target="_blank" rel="noreferrer" href={wa(draft.text)}>Open in WhatsApp</a>}
              </div>
            </div>
          )}
        </details>
      </div>
    </Section>
  );
}
