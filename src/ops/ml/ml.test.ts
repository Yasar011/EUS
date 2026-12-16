import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SAM } from '../seed';
import type { Job } from '../model';
import { answer, classify, loadChatModel, type ChatSnap } from './chat';
import { forward, loadMlp } from './nn';
import { lineRisk, type LineModelFile } from './line';
import { lateRisk, predictStep, ridge, trainSteps, workerEffects, type StepRow } from './steps';

const chatFile = JSON.parse(readFileSync('public/ml/chat-intents.json', 'utf8'));
const parity = JSON.parse(readFileSync('src/ops/ml/chat-parity.json', 'utf8')) as { text: string; label: string; p: number }[];
const lineFile = JSON.parse(readFileSync('public/ml/line-productivity.json', 'utf8')) as LineModelFile;

describe('chat model', () => {
  const m = loadChatModel(chatFile);
  it('reads the trained model the same way Python does', () => {
    parity.forEach((x) => {
      const r = classify(m, x.text);
      expect(r.intent, x.text).toBe(x.label);
      expect(Math.abs(r.confidence - x.p), x.text).toBeLessThan(0.05); // int8 weights in the app
    });
  });
  it('answers only from the order data', () => {
    const snap: ChatSnap = {
      first: 'Arjun', orderId: 'EUD-2612-0001', garment: 'shirt', garmentLabel: 'Cut Away Collar Shirt', colour: 'Strong White', stage: 'sewing', stageLabel: 'Sewing',
      steps: [{ label: 'Pattern made', done: true }, { label: 'Cut', done: true }, { label: 'Sewn', done: false }], promised: '2026-12-24', expected: '2026-12-22',
      total: 12000, paid: 6000, mode: 'pickup', hours: { start: '09:30', end: '18:30', weeklyOff: [0] }, updatedAt: '',
    };
    expect(answer('balance', snap).text).toContain('₹6,000 is left');
    expect(answer('ready_date', snap).text).toContain('in time');
    expect(answer('ready_date', { ...snap, expected: '2026-12-28' }).needsPerson).toBe(true);
    expect(answer('order_status', snap).text).toContain('sewing');
    expect(answer('studio_hours', snap).text).toContain('Sunday');
    expect(answer('cancel_order', snap).needsPerson).toBe(true);
    expect(answer('price', snap).text).toMatch(/Shirts from ₹/);
    expect(answer('balance', snap, false).needsPerson).toBe(true); // not sure: a person answers
  });
});

describe('step-time model', () => {
  it('ridge recovers a straight line', () => {
    const X = [[1, 0], [1, 1], [1, 2], [1, 3]];
    const b = ridge(X, [1, 3, 5, 7], 1e-6);
    expect(b[0]).toBeCloseTo(1, 3);
    expect(b[1]).toBeCloseTo(2, 3);
  });
  it('learns who is faster and beats standard minutes', () => {
    const rows: StepRow[] = [];
    let s = 1;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j < 40; j++) for (const [w, pace] of [['FAST', 0.8], ['SLOW', 1.25]] as const) {
      const sam = DEFAULT_SAM.shirt.sewing;
      rows.push({ jobId: `J${j}${w}`, dept: 'sewing', garment: 'shirt', workerId: w, minutes: sam * pace * (0.9 + 0.2 * r()), sam, rework: false, alteration: false, afternoon: false, at: '' });
    }
    const m = trainSteps(rows, 'test')!;
    expect(m.chosen).toMatch(/Ridge/);
    expect(m.cv[m.chosen]).toBeLessThan(m.cv['Standard minutes (no model)']);
    const eff = workerEffects(m, [{ id: 'FAST', name: 'F', dept: 'sewing', active: true }, { id: 'SLOW', name: 'S', dept: 'sewing', active: true }], rows);
    expect(eff[0].worker.id).toBe('FAST');
    expect(eff[1].factor / eff[0].factor).toBeGreaterThan(1.3);
    const fast = predictStep(m, DEFAULT_SAM, 'shirt', 'sewing', 'FAST');
    expect(fast.minutes).toBeLessThan(DEFAULT_SAM.shirt.sewing);
    expect(fast.low).toBeLessThan(fast.minutes);
    // Late risk grows as the promise gets closer.
    const job = { id: 'J', garment: 'shirt', stage: 'sewing' } as Job;
    expect(lateRisk(m, DEFAULT_SAM, job, 5, 4).risk).toBeGreaterThan(lateRisk(m, DEFAULT_SAM, job, 5, 7).risk);
  });
  it('needs some data first', () => { expect(trainSteps([], 'x')).toBeNull(); });
});

describe('line bad-day risk', () => {
  const m = { file: lineFile, nets: lineFile.models.map(loadMlp) };
  const day = { target: 0.75, smv: 30, wip: 8, overtimeMin: 0, styleChanges: 0, workers: 40, date: new Date(2026, 11, 17) };
  it('gives a probability, higher after bad recent days', () => {
    const good = lineRisk(m, { ...day, lastEff: 0.8, avg5: 0.78 }).risk;
    const bad = lineRisk(m, { ...day, lastEff: 0.5, avg5: 0.55 }).risk;
    expect(good).toBeGreaterThanOrEqual(0);
    expect(bad).toBeLessThanOrEqual(1);
    expect(bad).toBeGreaterThan(good);
  });
  it('says when a line is outside what it learned from', () => {
    const o = lineRisk(m, { ...day, smv: 180, workers: 6 }).outside;
    expect(o.length).toBe(1);
    expect(o[0]).toContain('180 standard minutes');
  });
  it('runs the exported network', () => { expect(forward(m.nets[0], new Array(lineFile.features.length).fill(0), true).length).toBe(2); });
});

describe('saved models', () => {
  it('ignores an incomplete model', async () => {
    const { validStepModel } = await import('./steps');
    expect(validStepModel({ chosen: 'Ridge', coef: [0] })).toBe(false);
    expect(validStepModel(undefined)).toBe(false);
    expect(validStepModel({ features: ['bias'], coef: [0], sigma: 0.1, cv: {}, chosen: 'x' })).toBe(true);
  });
});
