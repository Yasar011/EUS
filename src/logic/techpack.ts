// Tech pack: everything each department needs to make one order, derived
// from the order, its measurement record and the catalogue. Pure functions,
// so the printed pack and the tests always agree.
import type { Catalogue, Ease, FitKey, GarmentTypeId, MeasurementRecord, MeasurementSet, OrderItem, TrimStock } from '../types';

export type Department = 'pattern' | 'cutting' | 'sewing' | 'stores' | 'qc';

export const DEPARTMENTS: { key: Department; label: string }[] = [
  { key: 'pattern', label: 'Pattern' },
  { key: 'cutting', label: 'Fabric & cutting' },
  { key: 'sewing', label: 'Sewing' },
  { key: 'stores', label: 'Stores (BOM)' },
  { key: 'qc', label: 'Quality check' },
];

// ── Measurement spec ───────────────────────────────────────────────

/** Girths get ease; lengths and shoulder are taken as finished garment measurements. */
const GIRTHS = new Set(['neck', 'chest', 'waist', 'seat', 'bicep', 'wrist', 'thigh', 'knee']);

/** Ease added to the body measurement for each fit (cm). */
const FIT_EASE: Record<GarmentTypeId, Record<string, Record<FitKey, number>>> = {
  shirt: {
    neck: { slim: 1.5, regular: 1.5, relaxed: 2 },
    chest: { slim: 8, regular: 12, relaxed: 16 },
    waist: { slim: 6, regular: 10, relaxed: 16 },
    seat: { slim: 6, regular: 10, relaxed: 14 },
    bicep: { slim: 5, regular: 7, relaxed: 9 },
    wrist: { slim: 3, regular: 4, relaxed: 4.5 },
  },
  jacket: {
    chest: { slim: 10, regular: 14, relaxed: 18 },
    waist: { slim: 8, regular: 12, relaxed: 16 },
    seat: { slim: 8, regular: 12, relaxed: 16 },
    bicep: { slim: 6, regular: 8, relaxed: 10 },
  },
  trouser: {
    waist: { slim: 1, regular: 2, relaxed: 3 },
    seat: { slim: 4, regular: 6, relaxed: 9 },
    thigh: { slim: 4, regular: 6, relaxed: 8 },
    knee: { slim: 6, regular: 8, relaxed: 10 },
  },
};

/** The customer's preference moves girth ease by this much (cm). */
const PREFERENCE: Record<Ease, number> = { snug: -2, regular: 0, easy: 2 };

const TOLERANCE: Record<string, number> = {
  neck: 0.5, chest: 1, waist: 1, seat: 1, shoulder: 0.5, sleeve: 0.5, bicep: 0.5, wrist: 0.5,
  length: 1, thigh: 0.5, knee: 0.5, bottom: 0.5, rise: 0.5, outseam: 1, inseam: 1,
};

export interface SpecRow {
  key: string;
  label: string;
  body: number;
  base?: number;
  diff?: number;
  ease: number;
  preference: Ease;
  finished: number;
  tolerance: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function measurementSpec(set: MeasurementSet, rec: MeasurementRecord, fit: FitKey): SpecRow[] {
  const base = rec.baseSize ? set.sizeChart[rec.baseSize] : undefined;
  return set.fields.map((f) => {
    const body = rec.valuesCm[f.key] ?? 0;
    const preference = rec.ease?.[f.key] ?? 'regular';
    const girth = GIRTHS.has(f.key);
    const fitEase = FIT_EASE[set.id][f.key]?.[fit] ?? 0;
    // Never let a "snug" request take ease below 0.5 cm on a girth.
    const ease = girth ? Math.max(fitEase ? 0.5 : 0, fitEase + PREFERENCE[preference]) : 0;
    const b = base?.[f.key];
    return {
      key: f.key, label: f.label, body, base: b, diff: b !== undefined && body ? r1(body - b) : undefined,
      ease: r1(ease), preference, finished: r1(body + ease), tolerance: TOLERANCE[f.key] ?? 0.5,
    };
  });
}

// ── Pattern alterations (made to measure) ──────────────────────────

const SHAPE_ALTERATIONS: Record<string, Record<string, string>> = {
  shoulders: {
    sloping: 'Sloping shoulders: lower the shoulder point 1 cm, re-true the armhole; thinner shoulder pad.',
    square: 'Square shoulders: raise the shoulder point 1 cm, re-true the armhole.',
  },
  stance: {
    upright: 'Erect posture: shorten front balance 1 cm, lengthen back balance 1 cm.',
    forward: 'Stooping posture: lengthen back balance 1–1.5 cm, shorten front balance 1 cm; add round-back ease at the yoke/back neck.',
  },
  stomach: {
    flat: 'Flat stomach: remove 1 cm from front waist suppression.',
    full: 'Full stomach: add 1.5–2 cm to front waist, extend front length 1 cm; reduce front dart.',
  },
  seat: {
    flat: 'Flat seat: reduce seat seam angle and back rise 1 cm.',
    prominent: 'Prominent seat: increase seat seam angle and back rise 1–1.5 cm.',
  },
};

export function patternAlterations(rec: MeasurementRecord): string[] {
  const out: string[] = [];
  for (const [group, value] of Object.entries(rec.shape ?? {})) {
    const line = SHAPE_ALTERATIONS[group]?.[value];
    if (line) out.push(line);
  }
  for (const p of rec.posture) out.push(`Noted by stylist: ${p}.`);
  return out;
}

// ── Construction ───────────────────────────────────────────────────

/** How each option is made. Keys are option ids. */
const CONSTRUCTION: Record<string, string> = {
  'shirt-collar-cutaway': 'Two-piece collar on band, wide cut-away points; fused top collar, removable collar stays.',
  'shirt-collar-spread': 'Two-piece collar on band, spread points; fused top collar, removable collar stays.',
  'shirt-collar-buttondown': 'Two-piece soft collar on band, unfused; button-down points with 2 small buttons on front.',
  'shirt-collar-band': 'Band (mandarin) collar only, 3.5 cm height, fused; one button at front.',
  'shirt-collar-club': 'Two-piece collar on band with rounded points; fused top collar.',
  'shirt-sleeve-full': 'Full-length sleeve with sleeve placket (tower placket) and 2 pleats into cuff.',
  'shirt-sleeve-half': 'Short sleeve, turned and stitched hem 2.5 cm.',
  'shirt-cuff-curved': 'Single cuff with rounded corners, fused; 1 button, 2 positions.',
  'shirt-cuff-french': 'Double (French) cuff, folded back, fused; 4 buttonholes for cufflinks, no buttons.',
  'shirt-cuff-convertible': 'Single cuff wearable with button or cufflink: 1 button + extra buttonhole.',
  'shirt-cuff-none': 'No cuff: clean turned sleeve hem 2.5 cm.',
  'shirt-placket-regular': 'Front placket 3.5 cm, topstitched both edges 6 mm.',
  'shirt-placket-french': 'French front: no placket, self-facing turned under twice, edge stitched.',
  'shirt-placket-concealed': 'Concealed placket (fly front): buttonholes hidden under a fly, bar-tack between buttons.',
  'shirt-pocket-none': 'No chest pocket.',
  'shirt-pocket-patch': 'One patch pocket on left chest, pointed base, 2.5 cm turned top.',
  'shirt-pocket-flap': 'Left chest patch pocket with pointed flap and 1 button.',
  'shirt-back-plain': 'Plain back from yoke, no pleats.',
  'shirt-back-box': 'Centre-back box pleat 4 cm under the yoke.',
  'shirt-back-side': 'Two side pleats under the yoke, 2 cm each, 8 cm from armhole.',
  'jacket-closure-sb2': 'Single breasted, 2 buttons; rolled lapel to top button.',
  'jacket-closure-db6': 'Double breasted 6×2; fasten on lower row; inside jigger button.',
  'jacket-closure-sb5': 'Five-button front, straight edge.',
  'jacket-closure-sb4': 'Four-button front, straight edge.',
  'jacket-lapel-notch': 'Notch lapel, 8 cm at widest; pick-stitched edge 6 mm; buttonhole on left lapel.',
  'jacket-lapel-peak': 'Peak lapel, 9 cm at widest; pick-stitched edge 6 mm; buttonhole on left lapel.',
  'jacket-lapel-band': 'Band (stand) collar, 3.5 cm, interfaced; no lapel.',
  'jacket-lapel-shirt': 'One-piece shirt collar, interfaced; worn open or closed.',
  'jacket-chest-barchetta': 'Barchetta (curved boat-shaped) welt pocket on left chest.',
  'jacket-chest-patch': 'Patch pocket on left chest, rounded corners.',
  'jacket-chest-flap': 'Patch pocket with flap and button on chest.',
  'jacket-chest-none': 'No chest pocket.',
  'jacket-waist-patch': 'Two patch pockets at hip, rounded corners, edge stitched.',
  'jacket-waist-flap': 'Two patch pockets with flaps and buttons.',
  'jacket-waist-bellows': 'Two bellows (expanding) pockets with flaps and buttons; side gussets 2 cm.',
  'jacket-vent-double': 'Two side vents, 22 cm.',
  'jacket-vent-single': 'Centre-back vent, 22 cm.',
  'jacket-vent-none': 'No vent; closed back.',
  'jacket-lining-none': 'Unlined: all inside seams bound with bias tape; facings clean finished.',
  'jacket-lining-half': 'Half lining (quarter back) in cupro; exposed seams bound.',
  'jacket-lining-full': 'Full cupro lining with jump pleat at centre back and sleeve heads.',
  'trouser-wb-worko': 'Worko high waist: curved waistband with "dinner split" at centre back; side adjusters.',
  'trouser-wb-bahadur': 'Extended straight waistband with floating canvas and wide extension tab.',
  'trouser-wb-gurkha': 'Gurkha waistband: broad crossover band fastened with 2 buckles each side.',
  'trouser-pleat-flat': 'Flat front, no pleats.',
  'trouser-pleat-single': 'Single forward pleat each side, 3.5 cm deep, pressed to crease.',
  'trouser-pleat-pintuck': 'Pin tuck each side, 8 cm long, stitched down.',
  'trouser-pleat-double': 'Double forward pleats each side, 3.5 cm and 2.5 cm.',
  'trouser-back-weltflap': 'Two back jetted welt pockets with flap and button.',
  'trouser-back-welt': 'Two back jetted welt pockets with button and loop.',
  'trouser-back-patch': 'Two back patch pockets (American).',
  'trouser-leg-none': 'No leg pocket.',
  'trouser-leg-cargo': 'Cargo pocket on right thigh with hidden flap.',
  'trouser-hem-turnup': 'Turn-ups 4 cm, tacked at side seams.',
  'trouser-hem-plain': 'Plain hem, blind stitched, slight break.',
  'trouser-hem-tabs': 'Plain hem with adjustable button tabs at the side.',
};

export const STANDARD_SPECS: Record<GarmentTypeId, string[]> = {
  shirt: [
    '16–18 stitches per inch (SPI), single-needle throughout.',
    'Side and sleeve seams: single-needle felled, 6 mm.',
    'Seam allowance 1 cm, hem 6 mm double-turned, curved shirt-tail.',
    'Buttonholes 12 mm: horizontal on collar band and cuffs, vertical on placket.',
    'Gauntlet button on sleeve placket for full sleeves.',
  ],
  jacket: [
    '10–12 SPI; seams pressed open.',
    'Seam allowance 1 cm; centre back and sleeve seams 2 cm inlay for future alteration.',
    'Hand-finished sleeve heads; sleeve hem 4 cm.',
    'Keyhole buttonholes on front; sleeve buttons as standard, 4 per sleeve kissing.',
    'Final press on a shaped buck; roll the lapel, do not flatten.',
  ],
  trouser: [
    '12–14 SPI; seams overlocked and pressed open.',
    'Seat seam 2.5 cm inlay; waistband 3 cm inlay at centre back for alteration.',
    'Fly: zip with button at waistband; bar-tacks at pocket mouths and fly base.',
    'Belt loops not fitted (side adjusters / waistband as ordered).',
    'Front crease pressed from the pleat to the hem.',
  ],
};

export interface ConstructionRow { area: string; choice: string; spec: string }

export function construction(cat: Catalogue, item: OrderItem): ConstructionRow[] {
  return cat.optionGroups
    .filter((g) => g.garmentTypeId === item.garmentTypeId && g.key !== 'buttons' && g.key !== 'fit')
    .sort((a, b) => a.order - b.order)
    .map((g) => {
      const o = cat.options.find((x) => x.id === item.options[g.key]);
      return { area: g.label, choice: o?.name ?? '—', spec: (o && CONSTRUCTION[o.id]) ?? 'As standard.' };
    });
}

// ── Bill of materials ─────────────────────────────────────────────

export interface BomRow {
  item: string;
  description: string;
  colour: string;
  placement: string;
  qty: number;
  unit: string;
  stock?: string;
}

const ceil1 = (n: number) => Math.ceil(n * 10 - 1e-9) / 10;

export function billOfMaterials(cat: Catalogue, item: OrderItem, trims: Record<string, TrimStock> = {}, fabricAvailableM?: number): BomRow[] {
  const fabric = cat.fabrics.find((f) => f.id === item.fabricId);
  const colour = cat.colours.find((c) => c.id === item.colourId);
  const btnOpt = cat.options.find((o) => o.id === item.options.buttons);
  const o = item.options;
  const rows: BomRow[] = [
    {
      item: 'Shell fabric', description: fabric ? `${fabric.name}, ${fabric.composition}, ${fabric.gsm} gsm` : '—',
      colour: colour?.name ?? '—', placement: 'Body', qty: ceil1(item.fabricM), unit: 'm',
      stock: fabricAvailableM !== undefined ? `${fabricAvailableM.toFixed(1)} m on hand` : undefined,
    },
  ];
  if (item.garmentTypeId === 'shirt') {
    rows.push({ item: 'Interlining', description: 'Fusible woven interlining, collar and cuffs', colour: 'White', placement: 'Collar, band, cuffs', qty: 0.3, unit: 'm' });
    if (['shirt-collar-cutaway', 'shirt-collar-spread', 'shirt-collar-club'].includes(o.collar)) {
      rows.push({ item: 'Collar stays', description: 'Removable brass collar stays', colour: '—', placement: 'Collar points', qty: 1, unit: 'pair' });
    }
  }
  if (item.garmentTypeId === 'jacket') {
    const tailored = ['jacket-lapel-notch', 'jacket-lapel-peak'].includes(o.lapel);
    rows.push(tailored
      ? { item: 'Canvas', description: 'Half canvas (horsehair chest piece) with fused facings', colour: 'Natural', placement: 'Fronts, lapels', qty: 0.8, unit: 'm' }
      : { item: 'Interfacing', description: 'Light fusible interfacing, unstructured', colour: 'To match', placement: 'Facings, collar, pocket flaps', qty: 0.6, unit: 'm' });
    rows.push({ item: 'Shoulder pads', description: tailored ? 'Soft 6 mm pads (thinner for sloping shoulders)' : 'None: unstructured shoulder', colour: '—', placement: 'Shoulders', qty: tailored ? 1 : 0, unit: 'pair' });
    if (o.lining === 'jacket-lining-half') rows.push({ item: 'Lining', description: 'Cupro (Bemberg), half lining', colour: 'To match or contrast, as advised', placement: 'Front, upper back, sleeves', qty: 1.1, unit: 'm' });
    if (o.lining === 'jacket-lining-full') rows.push({ item: 'Lining', description: 'Cupro (Bemberg), full lining', colour: 'To match or contrast, as advised', placement: 'Body and sleeves', qty: 1.6, unit: 'm' });
    if (o.lining !== 'jacket-lining-full') rows.push({ item: 'Bias binding', description: 'Cupro bias tape 2 cm', colour: 'To match lining', placement: 'Exposed inside seams', qty: 6, unit: 'm' });
  }
  if (item.garmentTypeId === 'trouser') {
    rows.push({ item: 'Waistband curtain', description: 'Curtained waistband with non-slip strip', colour: 'To match', placement: 'Waistband', qty: 1, unit: 'set' });
    rows.push({ item: 'Pocketing', description: 'Cotton pocketing', colour: 'To match', placement: 'Side and back pockets', qty: 0.5, unit: 'm' });
    rows.push({ item: 'Zip', description: 'Metal fly zip, 18 cm', colour: 'To match', placement: 'Fly', qty: 1, unit: 'pc' });
    if (o.waistband === 'trouser-wb-gurkha') rows.push({ item: 'Buckles', description: 'Gurkha waistband buckles', colour: 'Antique brass', placement: 'Waistband', qty: 2, unit: 'pcs' });
    else rows.push({ item: 'Hook and bar', description: 'Trouser hook and bar', colour: '—', placement: 'Waistband', qty: 1, unit: 'set' });
  }
  if (btnOpt) {
    const t = btnOpt.trimId ? trims[btnOpt.trimId] : undefined;
    rows.push({
      item: 'Buttons', description: btnOpt.name, colour: '—', placement: 'All buttons (count includes 2 spares)', qty: item.buttons + 2, unit: 'pcs',
      stock: t ? `${t.available} on hand` : undefined,
    });
  }
  rows.push({ item: 'Thread', description: 'Polyester core-spun, Tex 40; buttonhole thread Tex 60', colour: colour ? `Match ${colour.name.toLowerCase()}` : 'To match', placement: 'All seams', qty: 1, unit: 'cone' });
  if (item.monogram?.text) rows.push({ item: 'Monogram thread', description: `Embroidery thread for “${item.monogram.text}”`, colour: item.monogram.thread, placement: 'Left cuff', qty: 1, unit: 'spool' });
  rows.push({ item: 'Labels', description: 'EUDAEMON main label, care label, order label', colour: '—', placement: item.garmentTypeId === 'trouser' ? 'Waistband curtain' : 'Centre back neck / inside facing', qty: 3, unit: 'pcs' });
  rows.push({
    item: 'Packaging',
    description: item.garmentTypeId === 'shirt' ? 'Tissue, collar insert, shirt box' : item.garmentTypeId === 'jacket' ? 'Shaped wooden hanger, garment bag' : 'Clamp hanger, garment bag',
    colour: '—', placement: '—', qty: 1, unit: 'set',
  });
  return rows;
}

// ── Cutting ───────────────────────────────────────────────────────

export interface CutPiece { piece: string; qty: number; from: 'Shell' | 'Lining' | 'Interlining' | 'Pocketing' }

export function cuttingList(item: OrderItem): CutPiece[] {
  const o = item.options;
  const p: CutPiece[] = [];
  const add = (piece: string, qty: number, from: CutPiece['from'] = 'Shell') => { if (qty > 0) p.push({ piece, qty, from }); };
  if (item.garmentTypeId === 'shirt') {
    add('Front', 2); add('Back', 1); add('Yoke', 2); add(o.sleeve === 'shirt-sleeve-half' ? 'Short sleeve' : 'Sleeve', 2);
    if (o.collar !== 'shirt-collar-band') add('Collar', 2);
    add('Collar band', 2);
    if (o.sleeve !== 'shirt-sleeve-half' && o.cuff !== 'shirt-cuff-none') add(o.cuff === 'shirt-cuff-french' ? 'Double cuff' : 'Cuff', 4);
    if (o.sleeve !== 'shirt-sleeve-half') add('Sleeve placket', 2);
    if (o.placket !== 'shirt-placket-french') add('Front placket / facing', 1);
    if (o.pocket !== 'shirt-pocket-none') add('Pocket', 1);
    if (o.pocket === 'shirt-pocket-flap') add('Pocket flap', 2);
    const cuffs = o.sleeve !== 'shirt-sleeve-half' && o.cuff !== 'shirt-cuff-none';
    // Fused: top collar (not on soft button-down or band-only), both band pieces' outer, one per cuff.
    const fusedCollar = o.collar === 'shirt-collar-band' || o.collar === 'shirt-collar-buttondown' ? 0 : 1;
    add('Interlining (collar, band, cuffs)', fusedCollar + 1 + (cuffs ? 2 : 0), 'Interlining');
  }
  if (item.garmentTypeId === 'jacket') {
    add('Front', 2); add('Side body', 2); add('Back', 2); add('Top sleeve', 2); add('Under sleeve', 2);
    add('Front facing', 2);
    if (o.lapel === 'jacket-lapel-notch' || o.lapel === 'jacket-lapel-peak') add('Under collar (melton)', 1);
    else add(o.lapel === 'jacket-lapel-band' ? 'Band collar' : 'Shirt collar', 2);
    if (o.chestPocket === 'jacket-chest-barchetta') add('Chest welt', 1);
    if (o.chestPocket === 'jacket-chest-patch' || o.chestPocket === 'jacket-chest-flap') add('Chest pocket', 1);
    if (o.chestPocket === 'jacket-chest-flap') add('Chest pocket flap', 2);
    add(o.waistPocket === 'jacket-waist-bellows' ? 'Bellows pocket + gussets' : 'Hip pocket', 2);
    if (o.waistPocket !== 'jacket-waist-patch') add('Hip pocket flap', 4);
    if (o.lining === 'jacket-lining-full') { add('Front lining', 2, 'Lining'); add('Back lining', 2, 'Lining'); add('Sleeve lining', 4, 'Lining'); }
    if (o.lining === 'jacket-lining-half') { add('Front lining', 2, 'Lining'); add('Upper back lining', 1, 'Lining'); add('Sleeve lining', 4, 'Lining'); }
  }
  if (item.garmentTypeId === 'trouser') {
    add('Front', 2); add('Back', 2); add('Waistband', o.waistband === 'trouser-wb-gurkha' ? 4 : 2);
    add('Fly', 1); add('Fly guard', 1); add('Side pocket facing', 2);
    add('Back pocket', o.backPocket === 'trouser-back-patch' ? 2 : 4);
    if (o.backPocket === 'trouser-back-weltflap') add('Back pocket flap', 4);
    if (o.legPocket === 'trouser-leg-cargo') { add('Cargo pocket', 1); add('Cargo flap', 2); }
    if (o.hem === 'trouser-hem-tabs') add('Hem tab', 4);
    add('Pocket bags', 4, 'Pocketing');
  }
  return p;
}

export function cuttingNotes(textureKey: string | undefined, garment: GarmentTypeId): string[] {
  const n = ['Lay single ply, face side up; all pieces on the straight grain, parallel to the selvedge.'];
  if (textureKey === 'flannel' || textureKey === 'twill' || textureKey === 'denim') n.push('One-way lay: cut all pieces with the nap/twill running in the same direction.');
  if (textureKey === 'linen') n.push('Steam-shrink the fabric before cutting; linen relaxes 2–3%.');
  if (textureKey === 'knit') n.push('Let the knit relax flat for 24 hours before cutting; do not stretch on the table.');
  if (textureKey === 'seersucker') n.push('Match stripes at centre front, yoke, pockets and sleeves.');
  if (garment === 'jacket') n.push('Leave 2 cm inlays at centre back and sleeve seams.');
  if (garment === 'trouser') n.push('Leave 2.5 cm inlay at seat seam and 3 cm at centre-back waistband.');
  n.push('Mark notches, darts and pocket positions with tailor’s chalk; count pieces before bundling.');
  return n;
}

// ── Quality check ─────────────────────────────────────────────────

export function qcChecklist(garment: GarmentTypeId, monogram = false): string[] {
  const common = [
    'Finished measurements within tolerance (see measurement spec).',
    'Fabric and colour match the swatch; no shading between panels.',
    'All seams straight, even SPI, no skipped stitches or puckering.',
    'Buttons sewn with shank, aligned with buttonholes; buttonholes clean and cut.',
    'Labels: main, care and order label present and straight.',
    'Loose threads trimmed; no chalk marks; final press done.',
  ];
  const specific: Record<GarmentTypeId, string[]> = {
    shirt: ['Collar points symmetrical, stays inserted.', 'Cuffs equal length, placket lies flat.', ...(monogram ? ['Monogram: correct initials, position and thread colour.'] : [])],
    jacket: ['Lapels roll evenly, both sides symmetrical.', 'Sleeves pitched correctly, no dimples at sleeve head.', 'Vents hang closed and straight; lining does not pull.'],
    trouser: ['Crease centred on both legs.', 'Waistband closes flat; fly zip runs smoothly.', 'Hem/turn-ups equal on both legs.'],
  };
  return [...common, ...specific[garment]];
}
