// Line bad-day risk: the chance a sewing line finishes more than 5 points
// under its target tomorrow. Trained in ml/train_line.py on public factory
// data (UCI, CC BY 4.0); here it is fed Eos's own plan and scans.
import { forward, loadMlp, type ExportedMlp, type Layer } from './nn';

export interface LineModelFile { name: string; question: string; features: string[]; mean: number[]; std: number[]; models: ExportedMlp[]; chosen: string; params: number; validation: Record<string, { auc: number; brier: number }>; test: Record<string, number>; rows: Record<string, number>; range: { smv: [number, number]; workers: [number, number] }; trainedOn: string; trainedAt: string }
export interface LineModel { file: LineModelFile; nets: Layer[][] }

let cached: Promise<LineModel> | null = null;
export function lineModel(): Promise<LineModel> {
  cached ??= fetch('ml/line-productivity.json').then((r) => { if (!r.ok) throw new Error('model'); return r.json(); })
    .then((file: LineModelFile) => ({ file, nets: file.models.map(loadMlp) })).catch((e) => { cached = null; throw e; });
  return cached;
}

export interface LineDay {
  target: number; // 0-1
  smv: number; // average standard minutes of tomorrow's garments
  wip: number; // garments waiting for the line
  overtimeMin: number; // per person
  styleChanges: number;
  workers: number;
  date: Date; // tomorrow
  lastEff?: number; // yesterday's real efficiency, 0-1
  avg5?: number; // last five working days
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Sat', 'Sun'];

export function lineRisk(m: LineModel, d: LineDay): { risk: number; outside: string[] } {
  const f = m.file;
  const [smin, smax] = f.range.smv;
  const [wmin, wmax] = f.range.workers;
  const outside: string[] = [];
  if (d.smv > smax) outside.push(`its garments take ${Math.round(d.smv)} standard minutes; the data it learned from went up to ${Math.round(smax)}`);
  if (d.workers < wmin) outside.push(`${d.workers} operators; the data had lines of ${Math.round(wmin)} or more`);
  const smv = Math.min(smax, Math.max(smin, d.smv || smin));
  const day = d.date.toLocaleDateString('en-GB', { weekday: 'short' });
  const x = [
    1, d.target, Math.log(smv), Math.log1p(d.wip), 1, d.overtimeMin / 60, 0, 0, d.styleChanges,
    Math.log(Math.min(wmax, Math.max(wmin, d.workers))), Math.min(5, Math.ceil(d.date.getDate() / 7)),
    ...DAYS.map((x) => (x === day ? 1 : 0)),
    d.lastEff != null ? d.lastEff - d.target : 0, d.avg5 != null ? d.avg5 - d.target : 0, d.lastEff != null ? 1 : 0,
  ];
  const z = x.map((v, i) => Math.max(-4, Math.min(4, (v - f.mean[i]) / f.std[i])));
  const risk = m.nets.reduce((s, n) => s + forward(n, z, true)[1], 0) / m.nets.length;
  return { risk, outside };
}
