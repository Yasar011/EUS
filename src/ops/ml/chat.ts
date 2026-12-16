// Customer chat: the trained intent model says what is being asked; every
// fact in the reply comes from Eos's own data (never from the model).
// Anything that needs a decision goes to the merchandiser.
import { catalogue } from '../../data/catalogue';
import type { GarmentTypeId } from '../../types';
import { features } from './text';
import { forwardSparse, loadMlp, type ExportedMlp, type Layer } from './nn';

export interface ChatModelFile { labels: string[]; hashDim: number; lexicon: Record<string, string[]>; threshold: number; oosFactor: number; model: ExportedMlp; params: number; test: Record<string, number>; perIntent: Record<string, number>; trainedOn: string; trainedAt: string; rows: Record<string, number>; chosen: string }
export interface ChatModel { file: ChatModelFile; layers: Layer[] }

export function loadChatModel(file: ChatModelFile): ChatModel { return { file, layers: loadMlp(file.model) }; }

let cached: Promise<ChatModel> | null = null;
/** The model file ships with the app (public/ml), so it works offline too. */
export function chatModel(): Promise<ChatModel> {
  cached ??= fetch('ml/chat-intents.json').then((r) => { if (!r.ok) throw new Error('model'); return r.json(); }).then(loadChatModel).catch((e) => { cached = null; throw e; });
  return cached;
}

export interface Intent { intent: string; confidence: number; sure: boolean; top: { intent: string; p: number }[] }

export function classify(m: ChatModel, text: string): Intent {
  const { labels, hashDim, lexicon, threshold, oosFactor } = m.file;
  const p = forwardSparse(m.layers, features(text, hashDim, lexicon));
  const oi = labels.indexOf('out_of_scope');
  if (oi >= 0) { p[oi] *= oosFactor; const s = p.reduce((a, b) => a + b, 0); for (let i = 0; i < p.length; i++) p[i] /= s; }
  const top = labels.map((l, i) => ({ intent: l, p: p[i] })).sort((a, b) => b.p - a.p);
  return { intent: top[0].intent, confidence: top[0].p, sure: top[0].p >= threshold && top[0].intent !== 'out_of_scope', top: top.slice(0, 3) };
}

/** What the customer's page knows about their order (written by the studio's system). */
export interface ChatSnap {
  first: string;
  orderId: string;
  garment: GarmentTypeId;
  garmentLabel: string;
  colour: string;
  stage: string;
  stageLabel: string;
  steps: { label: string; done: boolean }[];
  promised: string; // yyyy-mm-dd
  expected?: string; // yyyy-mm-dd, the plan's (and model's) best estimate
  lateRisk?: number; // 0-1
  fitting?: { type: string; at: string };
  total: number;
  paid: number;
  mode: 'pickup' | 'delivery';
  hours: { start: string; end: string; weeklyOff: number[] };
  updatedAt: string;
}

export interface Reply { text: string; needsPerson: boolean; intent: string }

const inr = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const dayName = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const GARMENT_NAME: Record<GarmentTypeId, string> = { shirt: 'Shirts', trouser: 'Trousers', jacket: 'Jackets' };

export function startingPrices(): string {
  return (['shirt', 'trouser', 'jacket'] as GarmentTypeId[]).map((g) => {
    const min = Math.min(...catalogue.styles.filter((s) => s.garmentTypeId === g && s.active).map((s) => s.basePrice));
    return `${GARMENT_NAME[g]} from ${inr(min)}`;
  }).join(', ');
}

export function fabricsFor(g: GarmentTypeId): string[] {
  return catalogue.fabrics.filter((f) => f.active && f.garmentTypes.includes(g)).map((f) => f.name);
}

/** The reply for an intent, built only from the order's data and the catalogue. */
export function answer(intent: string, s: ChatSnap, sure = true): Reply {
  const r = (text: string, needsPerson = false): Reply => ({ text, needsPerson, intent });
  const team = 'I have passed this to the Eudaemon team; they will reply here.';
  if (!sure || intent === 'out_of_scope') return r(`I am not sure I understood. ${team}`, true);
  const next = s.steps.find((x) => !x.done);
  const ready = s.stage === 'ready' || s.stage === 'delivered';
  switch (intent) {
    case 'greeting': return r(`Hello ${s.first}. I am Eudaemon's assistant. I can tell you where your ${s.garmentLabel.toLowerCase()} is, when it will be ready, your fitting and what is left to pay.`);
    case 'thanks': return r('You are welcome.');
    case 'bye': return r(`Goodbye, ${s.first}.`);
    case 'yes': case 'no': return r('Noted. Is there anything else about your order?');
    case 'bot': return r('I am an automatic assistant. A person from the Eudaemon team reads these messages and replies when needed.');
    case 'order_status':
      if (ready) return r(s.stage === 'delivered' ? `Your ${s.garmentLabel.toLowerCase()} has been handed over.` : `Your ${s.garmentLabel.toLowerCase()} is ready${s.mode === 'pickup' ? ' to collect from the studio' : '; we will arrange the delivery'}.`);
      return r(`Your ${s.garmentLabel.toLowerCase()} (${s.colour}) is now in ${s.stageLabel.toLowerCase()}. Done: ${s.steps.filter((x) => x.done).map((x) => x.label.toLowerCase()).join(', ') || 'nothing yet'}.${next ? ` Next: ${next.label.toLowerCase()}.` : ''}`);
    case 'ready_date': {
      if (ready) return r(`It is ready now${s.mode === 'pickup' ? ': you can collect it from the studio' : ''}.`);
      if (!s.expected) return r(`We promised it for ${dayName(s.promised)}.`);
      if (s.expected <= s.promised) return r(`We expect it ready on ${dayName(s.expected)}, in time for the ${dayName(s.promised)} we promised.`);
      const today = new Date().toISOString().slice(0, 10);
      if (s.promised < today) return r(`We are sorry: it is running late. We promised it for ${dayName(s.promised)}; it is now planned for ${dayName(s.expected)}. I have told the team, and someone will contact you.`, true);
      return r(`Our plan shows ${dayName(s.expected)}, after the ${dayName(s.promised)} we promised. I have told the team so they can look at it.`, true);
    }
    case 'rush': if (ready) return r(`Good news: it is ready now${s.mode === 'pickup' ? '; you can collect it from the studio' : ''}.`);
      return r(`Your ${s.garmentLabel.toLowerCase()} is planned for ${s.expected ? dayName(s.expected) : dayName(s.promised)}. Whether we can bring it forward depends on the workshop. ${team}`, true);
    case 'fitting_book':
      if (s.fitting) return r(`Your ${s.fitting.type} fitting is on ${new Date(s.fitting.at).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}.`);
      return r(`There is no fitting booked yet. ${team}`, true);
    case 'fitting_change': return r(`${s.fitting ? `Your fitting is on ${new Date(s.fitting.at).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}. ` : ''}${team}`, true);
    case 'alteration': return r(`Sorry it does not fit as it should. ${team}`, true);
    case 'balance': {
      const left = Math.max(0, s.total - s.paid);
      return r(left ? `Your order is ${inr(s.total)}. You have paid ${inr(s.paid)}, so ${inr(left)} is left to pay.` : `Your order of ${inr(s.total)} is fully paid. Thank you.`);
    }
    case 'payment_method': return r(`The team will send you the payment details. ${team}`, true);
    case 'price': return r(`${startingPrices()}. The fabric and options you choose can add to it; the studio gives the exact price.`);
    case 'fabric': {
      const f = fabricsFor(s.garment);
      return r(`For ${GARMENT_NAME[s.garment].toLowerCase()} we make in: ${f.join(', ')}. The studio can show you the swatches.`);
    }
    case 'delivery_pickup': return r(`Your order is set for ${s.mode === 'pickup' ? 'pick-up at the studio' : 'delivery'}. If you want to change that, ${team.charAt(0).toLowerCase()}${team.slice(1)}`, true);
    case 'studio_hours': return r(`The studio works ${s.hours.start} to ${s.hours.end}${s.hours.weeklyOff.length ? `, closed on ${s.hours.weeklyOff.map((d) => WEEK[d]).join(' and ')}` : ''}.`);
    case 'change_order': return r(`${['pattern', 'cutting'].includes(s.stage) ? `Your order is still at ${s.stageLabel.toLowerCase()}, so a change may still be possible.` : `It is already in ${s.stageLabel.toLowerCase()}, so a change may not be possible.`} ${team}`, true);
    case 'cancel_order': return r(`I have passed your request to the team; someone will call you.`, true);
    case 'complaint': return r(`I am sorry to hear that. ${team}`, true);
    case 'human': return r(`Of course. ${team}`, true);
    default: return r(team, true);
  }
}

export const QUICK: { label: string; intent: string }[] = [
  { label: 'Where is my order?', intent: 'order_status' },
  { label: 'When will it be ready?', intent: 'ready_date' },
  { label: 'My fitting', intent: 'fitting_book' },
  { label: 'What is left to pay?', intent: 'balance' },
  { label: 'Talk to a person', intent: 'human' },
];
