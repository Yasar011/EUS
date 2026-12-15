import { describe, expect, it } from 'vitest';
import { catalogue, measurementSets } from '../data/catalogue';
import type { MeasurementRecord, OrderItem } from '../types';
import { billOfMaterials, construction, cuttingList, measurementSpec, patternAlterations } from './techpack';

const shirt: OrderItem = {
  garmentTypeId: 'shirt', styleId: 'shirt-cutaway', fabricId: 'f-poplin', colourId: 'poplin-ice-blue',
  options: { collar: 'shirt-collar-cutaway', sleeve: 'shirt-sleeve-full', cuff: 'shirt-cuff-french', placket: 'shirt-placket-regular', pocket: 'shirt-pocket-flap', back: 'shirt-back-box', buttons: 'shirt-btn-mop', fit: 'shirt-fit-slim' },
  monogram: { text: 'YH', thread: '#22324f' }, measurementId: 'm1', fabricM: 1.55, buttons: 8, price: 13000,
};
const rec: MeasurementRecord = {
  id: 'm1', garmentTypeId: 'shirt', takenAt: '2026-12-01T10:00:00Z', posture: ['Belly'], notes: '', baseSize: 'M',
  valuesCm: { neck: 39, chest: 106, waist: 92, seat: 102, shoulder: 45, sleeve: 63.5, bicep: 35, wrist: 17, length: 76 },
  ease: { chest: 'easy', waist: 'snug' }, shape: { shoulders: 'sloping', stance: 'regular', stomach: 'full' },
};

describe('tech pack', () => {
  it('finished measurement = body + fit ease + preference; lengths unchanged', () => {
    const spec = measurementSpec(measurementSets.shirt, rec, 'slim');
    const by = Object.fromEntries(spec.map((r) => [r.key, r]));
    expect(by.chest.finished).toBe(106 + 8 + 2);
    expect(by.waist.finished).toBe(92 + 6 - 2);
    expect(by.length.finished).toBe(76);
    expect(by.length.ease).toBe(0);
    expect(by.chest.diff).toBe(4);
    expect(by.chest.tolerance).toBe(1);
  });

  it('turns body shape into pattern instructions and keeps stylist notes', () => {
    const a = patternAlterations(rec);
    expect(a.some((l) => l.startsWith('Sloping shoulders'))).toBe(true);
    expect(a.some((l) => l.startsWith('Full stomach'))).toBe(true);
    expect(a.some((l) => l.includes('regular'))).toBe(false);
    expect(a).toContain('Noted by stylist: Belly.');
  });

  it('bill of materials has fabric rounded up, buttons with spares, collar stays and monogram thread', () => {
    const bom = billOfMaterials(catalogue, shirt, { 'btn-mop': { name: 'MOP', type: 'button', available: 400, reserved: 0, lowStock: 50 } });
    const by = Object.fromEntries(bom.map((r) => [r.item, r]));
    expect(by['Shell fabric'].qty).toBe(1.6);
    expect(by.Buttons.qty).toBe(10);
    expect(by.Buttons.stock).toBe('400 on hand');
    expect(by['Collar stays']).toBeTruthy();
    expect(by['Monogram thread'].colour).toBe('#22324f');
  });

  it('construction covers every option group except buttons and fit', () => {
    const rows = construction(catalogue, shirt);
    expect(rows.map((r) => r.area)).not.toContain('Fit');
    expect(rows.find((r) => r.area === 'Cuff')?.spec).toMatch(/French/);
    expect(rows.every((r) => r.spec.length > 5)).toBe(true);
  });

  it('cutting list follows the options', () => {
    const pieces = cuttingList(shirt);
    expect(pieces.find((p) => p.piece === 'Double cuff')?.qty).toBe(4);
    expect(pieces.find((p) => p.piece === 'Pocket flap')?.qty).toBe(2);
    const half = cuttingList({ ...shirt, options: { ...shirt.options, sleeve: 'shirt-sleeve-half' } });
    expect(half.find((p) => p.piece === 'Cuff' || p.piece === 'Double cuff')).toBeUndefined();
    expect(half.find((p) => p.from === 'Interlining')?.qty).toBe(2);
    expect(pieces.find((p) => p.from === 'Interlining')?.qty).toBe(4);
    expect(half.find((p) => p.piece === 'Sleeve placket')).toBeUndefined();
  });
});
