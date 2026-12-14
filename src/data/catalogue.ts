// DEMO DATA. Styles, prices, colour names and construction details come from
// eudaclothing.com (Dec 2026). Colour hex values are estimates from the names.
// Later this file is replaced by Firebase /catalogue and /settings.
import type {
  Catalogue, Colour, Fabric, FitKey, GarmentTypeId, MeasurementSet, Option, OptionGroup, Settings, Style,
} from '../types';

// ---------- Garment types ----------
const garmentTypes: Catalogue['garmentTypes'] = [
  {
    id: 'shirt', name: 'Shirt', tagline: 'Hand-finished, tail-cut shirts', image: 'styles/shirt-cutaway.jpg',
    active: true, order: 1, measurementSetId: 'shirt',
    steps: [
      { key: 'collar', label: 'Collar' },
      { key: 'sleeves', label: 'Sleeves' },
      { key: 'details', label: 'Details' },
      { key: 'fit', label: 'Fit' },
    ],
  },
  {
    id: 'jacket', name: 'Jacket', tagline: 'Unstructured jackets & overshirts', image: 'styles/jacket-nomad.jpg',
    active: true, order: 2, measurementSetId: 'jacket',
    steps: [
      { key: 'front', label: 'Front' },
      { key: 'pockets', label: 'Pockets' },
      { key: 'details', label: 'Details' },
      { key: 'fit', label: 'Fit' },
    ],
  },
  {
    id: 'trouser', name: 'Trouser', tagline: 'High-waisted, made to move', image: 'styles/trouser-worko.jpg',
    active: true, order: 3, measurementSetId: 'trouser',
    steps: [
      { key: 'waist', label: 'Waist' },
      { key: 'pockets', label: 'Pockets' },
      { key: 'finish', label: 'Finish' },
      { key: 'fit', label: 'Fit' },
    ],
  },
];

// ---------- Option groups & options ----------
const groups: OptionGroup[] = [];
const options: Option[] = [];

function group(g: GarmentTypeId, key: string, label: string, step: string, opts: Omit<Option, 'groupId' | 'active'>[]) {
  const id = `${g}-${key}`;
  groups.push({ id, garmentTypeId: g, key, label, step, order: groups.length, required: true });
  for (const o of opts) options.push({ ...o, groupId: id, active: true });
}

const fitOptions = (g: GarmentTypeId): Omit<Option, 'groupId' | 'active'>[] => [
  { id: `${g}-fit-slim`, name: 'Slim', description: 'Close to the body, tapered waist', priceAddon: 0, fitKey: 'slim' },
  { id: `${g}-fit-regular`, name: 'Regular', description: 'Classic ease, our house cut', priceAddon: 0, fitKey: 'regular' },
  { id: `${g}-fit-relaxed`, name: 'Relaxed', description: 'Easy and roomy, drapes softly', priceAddon: 0, fitKey: 'relaxed' },
];

// Shirt
group('shirt', 'collar', 'Collar', 'collar', [
  { id: 'shirt-collar-cutaway', name: 'Cut-away', description: 'Wide spread, made for a tie knot or open neck', priceAddon: 0 },
  { id: 'shirt-collar-spread', name: 'Spread', description: 'The everyday classic', priceAddon: 0 },
  { id: 'shirt-collar-buttondown', name: 'Button-down', description: 'Points buttoned to the shirt, relaxed polish', priceAddon: 300, buttons: 2 },
  { id: 'shirt-collar-band', name: 'Band (Mandarin)', description: 'Eastern stand collar, no points', priceAddon: 0 },
  { id: 'shirt-collar-club', name: 'Club', description: 'Rounded points, vintage charm', priceAddon: 300 },
]);
group('shirt', 'sleeve', 'Sleeve', 'sleeves', [
  { id: 'shirt-sleeve-full', name: 'Full sleeve', priceAddon: 0 },
  { id: 'shirt-sleeve-half', name: 'Half sleeve', priceAddon: -500 },
]);
group('shirt', 'cuff', 'Cuff', 'sleeves', [
  { id: 'shirt-cuff-curved', name: 'Curved cuff', description: 'Single button, rounded corners', priceAddon: 0, buttons: 2, requires: ['shirt-sleeve-full'] },
  { id: 'shirt-cuff-french', name: 'French (double) cuff', description: 'Folded back, worn with cufflinks', priceAddon: 800, requires: ['shirt-sleeve-full'] },
  { id: 'shirt-cuff-convertible', name: 'Convertible cuff', description: 'Button or cufflink, your choice', priceAddon: 400, buttons: 2, requires: ['shirt-sleeve-full'] },
  { id: 'shirt-cuff-none', name: 'Hemmed sleeve', description: 'Clean turned hem for half sleeves', priceAddon: 0, requires: ['shirt-sleeve-half'] },
]);
group('shirt', 'placket', 'Placket', 'details', [
  { id: 'shirt-placket-regular', name: 'Regular placket', priceAddon: 0, buttons: 7 },
  { id: 'shirt-placket-french', name: 'French (no placket)', description: 'Clean folded front', priceAddon: 0, buttons: 7 },
  { id: 'shirt-placket-concealed', name: 'Concealed', description: 'Buttons hidden under a fly', priceAddon: 500, buttons: 7 },
]);
group('shirt', 'pocket', 'Pocket', 'details', [
  { id: 'shirt-pocket-none', name: 'No pocket', priceAddon: 0 },
  { id: 'shirt-pocket-patch', name: 'One patch pocket', priceAddon: 0 },
  { id: 'shirt-pocket-flap', name: 'Pocket with flap', priceAddon: 400, buttons: 1 },
]);
group('shirt', 'back', 'Back', 'details', [
  { id: 'shirt-back-plain', name: 'Plain back', priceAddon: 0 },
  { id: 'shirt-back-box', name: 'Box pleat', priceAddon: 0 },
  { id: 'shirt-back-side', name: 'Side pleats', priceAddon: 0 },
]);
group('shirt', 'buttons', 'Buttons', 'details', [
  { id: 'shirt-btn-mop', name: 'Mother of pearl', priceAddon: 0, swatch: '#f3efe6', trimId: 'btn-mop' },
  { id: 'shirt-btn-smoked', name: 'Smoked mother of pearl', priceAddon: 300, swatch: '#8d8780', trimId: 'btn-smoked' },
  { id: 'shirt-btn-horn', name: 'Bull horn', priceAddon: 600, swatch: '#3b2a20', trimId: 'btn-horn' },
  { id: 'shirt-btn-corozo', name: 'Navy corozo', priceAddon: 200, swatch: '#1f2a44', trimId: 'btn-corozo' },
]);
group('shirt', 'fit', 'Fit', 'fit', fitOptions('shirt'));

// Jacket
group('jacket', 'closure', 'Closure', 'front', [
  { id: 'jacket-closure-sb2', name: 'Single breasted, 2 button', priceAddon: 0, buttons: 2 },
  { id: 'jacket-closure-db6', name: 'Double breasted, 6×2', priceAddon: 4000, buttons: 6 },
  { id: 'jacket-closure-sb5', name: 'Five-button front', priceAddon: 0, buttons: 5 },
  { id: 'jacket-closure-sb4', name: 'Four-button front', priceAddon: 0, buttons: 4 },
]);
group('jacket', 'lapel', 'Lapel / collar', 'front', [
  { id: 'jacket-lapel-notch', name: 'Notch lapel', priceAddon: 0, requires: ['jacket-closure-sb2', 'jacket-closure-db6'] },
  { id: 'jacket-lapel-peak', name: 'Peak lapel', priceAddon: 1500, requires: ['jacket-closure-sb2', 'jacket-closure-db6'] },
  { id: 'jacket-lapel-band', name: 'Band collar', description: 'Eastern stand collar', priceAddon: 0, requires: ['jacket-closure-sb5', 'jacket-closure-sb4'] },
  { id: 'jacket-lapel-shirt', name: 'Shirt collar', description: 'One-piece safari collar', priceAddon: 0, requires: ['jacket-closure-sb5', 'jacket-closure-sb4'] },
]);
group('jacket', 'chestPocket', 'Chest pocket', 'pockets', [
  { id: 'jacket-chest-barchetta', name: 'Barchetta', description: 'Curved, boat-shaped welt', priceAddon: 0, requires: ['jacket-closure-sb2', 'jacket-closure-db6'] },
  { id: 'jacket-chest-patch', name: 'Patch', priceAddon: 0 },
  { id: 'jacket-chest-flap', name: 'Patch with flap', priceAddon: 800, buttons: 2 },
  { id: 'jacket-chest-none', name: 'None', priceAddon: 0 },
]);
group('jacket', 'waistPocket', 'Waist pockets', 'pockets', [
  { id: 'jacket-waist-patch', name: 'Patch pockets', priceAddon: 0 },
  { id: 'jacket-waist-flap', name: 'Patch with flap', priceAddon: 800, buttons: 2 },
  { id: 'jacket-waist-bellows', name: 'Bellows (safari)', description: 'Expanding pockets for travel', priceAddon: 2500, buttons: 2, requires: ['jacket-closure-sb4', 'jacket-closure-sb5'] },
]);
group('jacket', 'vent', 'Vent', 'details', [
  { id: 'jacket-vent-double', name: 'Double vent', priceAddon: 0 },
  { id: 'jacket-vent-single', name: 'Single vent', priceAddon: 0 },
  { id: 'jacket-vent-none', name: 'No vent', priceAddon: 0 },
]);
group('jacket', 'lining', 'Lining', 'details', [
  { id: 'jacket-lining-none', name: 'Unlined', description: 'Lightest, best for heat', priceAddon: 0 },
  { id: 'jacket-lining-half', name: 'Half cupro lining', priceAddon: 3000 },
  { id: 'jacket-lining-full', name: 'Full cupro lining', priceAddon: 5000 },
]);
group('jacket', 'buttons', 'Buttons', 'details', [
  { id: 'jacket-btn-mop', name: 'Mother of pearl', priceAddon: 0, swatch: '#f3efe6', trimId: 'btn-mop' },
  { id: 'jacket-btn-horn', name: 'Bull horn', priceAddon: 1500, swatch: '#3b2a20', trimId: 'btn-horn' },
  { id: 'jacket-btn-metal', name: 'Antique brass', priceAddon: 2000, swatch: '#b08d57', trimId: 'btn-metal' },
  { id: 'jacket-btn-corozo', name: 'Navy corozo', priceAddon: 500, swatch: '#1f2a44', trimId: 'btn-corozo' },
]);
group('jacket', 'fit', 'Fit', 'fit', fitOptions('jacket'));

// Trouser
group('trouser', 'waistband', 'Waistband', 'waist', [
  { id: 'trouser-wb-worko', name: 'Worko high waist', description: 'Curved, with a "dinner split" for comfort', priceAddon: 0 },
  { id: 'trouser-wb-bahadur', name: 'Extended straight', description: 'Floating canvas, wide extension', priceAddon: 0 },
  { id: 'trouser-wb-gurkha', name: 'Gurkha buckle', description: 'Broad crossover band with buckles', priceAddon: 1500 },
]);
group('trouser', 'pleats', 'Front', 'waist', [
  { id: 'trouser-pleat-flat', name: 'Flat front', priceAddon: 0 },
  { id: 'trouser-pleat-single', name: 'Single pleat', priceAddon: 0 },
  { id: 'trouser-pleat-pintuck', name: 'Pin tuck', priceAddon: 0 },
  { id: 'trouser-pleat-double', name: 'Double pleat', priceAddon: 500, incompatibleWith: ['trouser-fit-slim'] },
]);
group('trouser', 'backPocket', 'Back pockets', 'pockets', [
  { id: 'trouser-back-weltflap', name: 'Welt with flap', priceAddon: 0, buttons: 2 },
  { id: 'trouser-back-welt', name: 'Jetted welt', priceAddon: 0, buttons: 2 },
  { id: 'trouser-back-patch', name: 'American patch', priceAddon: 0 },
]);
group('trouser', 'legPocket', 'Leg pocket', 'pockets', [
  { id: 'trouser-leg-none', name: 'None', priceAddon: 0 },
  { id: 'trouser-leg-cargo', name: 'Cargo', description: 'Hidden-flap utility pocket', priceAddon: 3000 },
]);
group('trouser', 'hem', 'Hem', 'finish', [
  { id: 'trouser-hem-turnup', name: 'Turn-ups', priceAddon: 0 },
  { id: 'trouser-hem-plain', name: 'Plain hem', priceAddon: 0 },
  { id: 'trouser-hem-tabs', name: 'Adjustable tabs', priceAddon: 800 },
]);
group('trouser', 'buttons', 'Buttons', 'finish', [
  { id: 'trouser-btn-mop', name: 'Mother of pearl', priceAddon: 0, swatch: '#f3efe6', trimId: 'btn-mop' },
  { id: 'trouser-btn-horn', name: 'Bull horn', priceAddon: 600, swatch: '#3b2a20', trimId: 'btn-horn' },
  { id: 'trouser-btn-corozo', name: 'Navy corozo', priceAddon: 200, swatch: '#1f2a44', trimId: 'btn-corozo' },
]);
group('trouser', 'fit', 'Fit', 'fit', fitOptions('trouser'));

// ---------- Styles (10, from eudaclothing.com) ----------
const styles: Style[] = [
  {
    id: 'shirt-cutaway', code: 'SH01', occasion: 'Everyday / Formal', garmentTypeId: 'shirt', name: 'Cut Away Collar Shirt', basePrice: 12000, popular: true,
    image: 'styles/shirt-cutaway.jpg', active: true,
    description: 'Versatile and classic, with a neat cut-away collar and signature initials at the left cuff.',
    details: 'Cotton · cut-away collar · regular placket · curved cuff · mother of pearl buttons · tail-cut hem',
    defaults: { collar: 'shirt-collar-cutaway', sleeve: 'shirt-sleeve-full', cuff: 'shirt-cuff-curved', placket: 'shirt-placket-regular', pocket: 'shirt-pocket-none', back: 'shirt-back-plain', buttons: 'shirt-btn-mop', fit: 'shirt-fit-regular' },
    model: {},
  },
  {
    id: 'shirt-buttondown', code: 'SH02', occasion: 'Everyday / Casual', garmentTypeId: 'shirt', name: 'Button Down Collar Shirt', basePrice: 18000,
    image: 'styles/shirt-buttondown.jpg', active: true,
    description: 'Soft and breathable, slightly easy through the body, finished with hand-embroidered initials.',
    details: 'Linen or knit · button-down collar · single pleat sleeve placket · curved cuff · tail-cut hem',
    defaults: { collar: 'shirt-collar-buttondown', sleeve: 'shirt-sleeve-full', cuff: 'shirt-cuff-curved', placket: 'shirt-placket-regular', pocket: 'shirt-pocket-patch', back: 'shirt-back-box', buttons: 'shirt-btn-mop', fit: 'shirt-fit-regular' },
    model: {},
  },
  {
    id: 'jacket-nomad', code: 'J01', occasion: 'Transitional / Formal', garmentTypeId: 'jacket', name: 'Two Button Nomad Jacket', basePrice: 54000, popular: true,
    image: 'styles/jacket-nomad.jpg', active: true,
    description: 'Semi-structured and unlined: everyday workwear or the go-to travel jacket. One of our most loved.',
    details: 'Milanese buttonhole · barchetta chest pocket · patch waist pockets · notch lapel · double vent · working sleeve buttons',
    requires: ['jacket-closure-sb2'], buttons: 8,
    defaults: { closure: 'jacket-closure-sb2', lapel: 'jacket-lapel-notch', chestPocket: 'jacket-chest-barchetta', waistPocket: 'jacket-waist-patch', vent: 'jacket-vent-double', lining: 'jacket-lining-half', buttons: 'jacket-btn-mop', fit: 'jacket-fit-regular' },
    model: { length: 'long' },
  },
  {
    id: 'jacket-rover-db', code: 'J01/DB', occasion: 'Transitional / Formal', garmentTypeId: 'jacket', name: 'Double Breasted Rover Jacket', basePrice: 59000,
    image: 'styles/jacket-rover-db.jpg', active: true,
    description: 'Soft, zero lining and free-flowing. Sharp without bulk; made for hot climates and leisure.',
    details: 'Unstructured · patch chest pocket · patch waist pockets · peak lapel · double vent',
    requires: ['jacket-closure-db6'], buttons: 8,
    defaults: { closure: 'jacket-closure-db6', lapel: 'jacket-lapel-peak', chestPocket: 'jacket-chest-patch', waistPocket: 'jacket-waist-patch', vent: 'jacket-vent-double', lining: 'jacket-lining-none', buttons: 'jacket-btn-mop', fit: 'jacket-fit-regular' },
    model: { length: 'long' },
  },
  {
    id: 'jacket-chore', code: 'J02', occasion: 'Travel / Casual', garmentTypeId: 'jacket', name: 'Chore Jacket', basePrice: 47000,
    image: 'styles/jacket-chore.jpg', active: true,
    description: 'Lightweight with a slim silhouette, a timeless eastern band collar and three bold pockets.',
    details: 'Unstructured · real bullhorn buttons · patch pockets on chest and waist · band collar · shirt cuff',
    requires: ['jacket-closure-sb5'], buttons: 2,
    defaults: { closure: 'jacket-closure-sb5', lapel: 'jacket-lapel-band', chestPocket: 'jacket-chest-patch', waistPocket: 'jacket-waist-patch', vent: 'jacket-vent-none', lining: 'jacket-lining-half', buttons: 'jacket-btn-horn', fit: 'jacket-fit-slim' },
    model: { length: 'short' },
  },
  {
    id: 'jacket-safari', code: 'J03', occasion: 'Travel / Casual', garmentTypeId: 'jacket', name: 'Tropical Safari Jacket', basePrice: 42000,
    image: 'styles/jacket-safari.jpg', active: true,
    description: 'The best travel jacket for the subcontinent. Bellows pockets and an adjustable back belt.',
    details: 'Lightweight · shirt collar · bellows pockets · adjustable back belt · mother of pearl buttons',
    requires: ['jacket-closure-sb4'], buttons: 2,
    defaults: { closure: 'jacket-closure-sb4', lapel: 'jacket-lapel-shirt', chestPocket: 'jacket-chest-flap', waistPocket: 'jacket-waist-bellows', vent: 'jacket-vent-single', lining: 'jacket-lining-none', buttons: 'jacket-btn-mop', fit: 'jacket-fit-regular' },
    model: { length: 'long', belt: true },
  },
  {
    id: 'jacket-desert', code: 'J04', occasion: 'Travel / Casual', garmentTypeId: 'jacket', name: 'Desert Shirt', basePrice: 39000,
    image: 'styles/jacket-desert.jpg', active: true,
    description: 'A four-pocket overshirt for layering. Wingtip flaps add old-world charm and quiet formality.',
    details: 'Unstructured · shirt collar · four flap pockets · shirt cuff · cupro lining',
    requires: ['jacket-closure-sb4'], buttons: 2,
    defaults: { closure: 'jacket-closure-sb4', lapel: 'jacket-lapel-shirt', chestPocket: 'jacket-chest-flap', waistPocket: 'jacket-waist-flap', vent: 'jacket-vent-none', lining: 'jacket-lining-half', buttons: 'jacket-btn-mop', fit: 'jacket-fit-regular' },
    model: { length: 'short' },
  },
  {
    id: 'trouser-worko', code: 'T01', occasion: 'Transitional / Formal', garmentTypeId: 'trouser', name: 'Worko Trouser', basePrice: 15000, popular: true,
    image: 'styles/trouser-worko.jpg', active: true,
    description: 'High on function, high on detail. Sits high with a "dinner split" for extra room. Made to be lived in.',
    details: 'Floating canvas waistband · dinner split · slant pockets · back welt pockets · turn-ups · half-moon stitching',
    buttons: 2,
    defaults: { waistband: 'trouser-wb-worko', pleats: 'trouser-pleat-single', backPocket: 'trouser-back-weltflap', legPocket: 'trouser-leg-none', hem: 'trouser-hem-turnup', buttons: 'trouser-btn-mop', fit: 'trouser-fit-regular' },
    model: {},
  },
  {
    id: 'trouser-bahadur', code: 'T02', occasion: 'Summer / Casual', garmentTypeId: 'trouser', name: 'Bahadur Trouser', basePrice: 15000,
    image: 'styles/trouser-bahadur.jpg', active: true,
    description: 'Technical, sartorial and practical. High waist and relaxed tailoring for rising temperatures.',
    details: 'Linen · extended straight waistband · front pin tuck · back welt pocket with flap · turn-ups',
    buttons: 2,
    defaults: { waistband: 'trouser-wb-bahadur', pleats: 'trouser-pleat-pintuck', backPocket: 'trouser-back-weltflap', legPocket: 'trouser-leg-none', hem: 'trouser-hem-turnup', buttons: 'trouser-btn-mop', fit: 'trouser-fit-relaxed' },
    model: {},
  },
  {
    id: 'trouser-gurkha', code: 'T03', occasion: 'Summer / Formal', garmentTypeId: 'trouser', name: 'Gurkha Trouser', basePrice: 15000,
    image: 'styles/trouser-gurkha.jpg', active: true,
    description: 'The epitome of summer tailoring: a broad, high waistband and single front pleats in soft linen.',
    details: 'Linen · broad Gurkha waistband with buckles · single pleat · slant pockets · turn-ups',
    buttons: 2,
    defaults: { waistband: 'trouser-wb-gurkha', pleats: 'trouser-pleat-single', backPocket: 'trouser-back-weltflap', legPocket: 'trouser-leg-none', hem: 'trouser-hem-turnup', buttons: 'trouser-btn-mop', fit: 'trouser-fit-regular' },
    model: {},
  },
];

// ---------- Fabrics & colours ----------
const fabrics: Fabric[] = [
  { id: 'f-poplin', name: 'Cotton Poplin', composition: '100% cotton', gsm: 110, tags: ['Crisp', 'Smooth', 'Breathable'], garmentTypes: ['shirt'], priceAddon: { shirt: 0 }, textureKey: 'poplin', active: true },
  { id: 'f-oxford', name: 'Oxford Cotton', composition: '100% cotton', gsm: 140, tags: ['Soft', 'Textured', 'Everyday'], garmentTypes: ['shirt'], priceAddon: { shirt: 1500 }, textureKey: 'oxford', active: true },
  { id: 'f-linen', name: 'Pure Linen', composition: '100% linen', gsm: 160, tags: ['Breathable', 'Slubby', 'Summer'], garmentTypes: ['shirt', 'jacket', 'trouser'], priceAddon: { shirt: 3000, jacket: 8000, trouser: 3000 }, textureKey: 'linen', active: true },
  { id: 'f-knit', name: 'Cotton Knit', composition: '100% cotton', gsm: 180, tags: ['Stretch', 'Soft', 'Travel'], garmentTypes: ['shirt'], priceAddon: { shirt: 6000 }, textureKey: 'knit', active: true },
  { id: 'f-tropical', name: 'Tropical Wool', composition: '100% wool', gsm: 230, tags: ['Breathable', 'Crease-resistant'], garmentTypes: ['jacket', 'trouser'], priceAddon: { jacket: 0, trouser: 0 }, textureKey: 'tropical', active: true },
  { id: 'f-flannel', name: 'Wool Flannel', composition: '100% wool', gsm: 280, tags: ['Warm', 'Soft', 'Winter'], garmentTypes: ['jacket', 'trouser'], priceAddon: { jacket: 6000, trouser: 3000 }, textureKey: 'flannel', active: true },
  { id: 'f-seersucker', name: 'Seersucker', composition: '100% cotton', gsm: 150, tags: ['Airy', 'Puckered', 'Summer'], garmentTypes: ['jacket', 'trouser'], priceAddon: { jacket: 4000, trouser: 2000 }, textureKey: 'seersucker', active: true },
  { id: 'f-denim', name: 'Japanese Denim', composition: '100% cotton', gsm: 340, tags: ['Rugged', 'Ages well'], garmentTypes: ['jacket', 'trouser'], priceAddon: { jacket: 2000, trouser: 1000 }, textureKey: 'denim', active: true },
  { id: 'f-twill', name: 'Cotton Twill', composition: '100% cotton', gsm: 260, tags: ['Durable', 'Smooth'], garmentTypes: ['jacket', 'trouser'], priceAddon: { jacket: 0, trouser: 0 }, textureKey: 'twill', active: true },
];

const colourList: [string, [string, string][]][] = [
  ['f-poplin', [['Strong White', '#f5f4ef'], ['Ice Blue', '#cfdde9'], ['Prussian Blue', '#22324f'], ['Pale Green', '#c9d8c0'], ['Blush Pink', '#e9cfc8'], ['Bone Beige', '#e2d6c2'], ['Ash Grey', '#a9aaa6']]],
  ['f-oxford', [['Pearl White', '#efece4'], ['Cornflower Blue', '#8fa8d2'], ['Navy Blue', '#2a3550'], ['Sage Green', '#a7b39a'], ['Oat Yellow', '#e6d6a8'], ['Mauve', '#b79aa6']]],
  ['f-linen', [['Moon White', '#f1ede3'], ['Sand', '#d6c3a1'], ['Ocean Blue', '#3f6e8f'], ['Olive Green', '#6d6c45'], ['Burnt Sienna', '#a35a3b'], ['Light Green', '#b9c9a5'], ['Tobacco Tan', '#8c6239'], ['Charcoal Grey', '#45474a']]],
  ['f-knit', [['Navy Blue', '#24304a'], ['Galaxy Blue', '#2e3f6b'], ['Black', '#232323'], ['Off White', '#ece7dc'], ['Forest Green', '#2f4a3a']]],
  ['f-tropical', [['Frost Grey', '#8b8d92'], ['Space Navy', '#23293a'], ['Oxford Blue', '#2b3a55'], ['Bone Beige', '#d9ccb6'], ['Charcoal Grey', '#3d3f43'], ['Sage Green', '#8f9c86'], ['Prussian Blue', '#263552']]],
  ['f-flannel', [['Grey Flannel', '#8d8e8c'], ['Charcoal Grey', '#4a4b4d'], ['Beige Grey', '#b3aa98'], ['Chocolate Brown', '#5a3f2e'], ['Toast Brown', '#8a6446'], ['Rich Navy', '#252d43']]],
  ['f-seersucker', [['Navy Seersucker', '#4a5a7a'], ['Burgundy Seersucker', '#7c3a44'], ['Blue Grey', '#7d8ea3'], ['Sand', '#cdbb9b']]],
  ['f-denim', [['Denim Blue', '#3b5578'], ['Pale Indigo', '#6f86a8'], ['Midnight Blue', '#1f2940'], ['Ecru', '#e4dccb']]],
  ['f-twill', [['Olive Green', '#5f6440'], ['Cinnamon Brown', '#8a5636'], ['Bamboo Green', '#8b9466'], ['Latte Beige', '#c7ad8c'], ['Khaki', '#b39d73'], ['Navy Blue', '#26304a'], ['Mustard Yellow', '#c79a3a']]],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const colours: Colour[] = colourList.flatMap(([fabricId, list]) =>
  list.map(([name, hex]) => ({ id: `${fabricId.slice(2)}-${slug(name)}`, fabricId, name, hex, active: true })),
);

export const catalogue: Catalogue = { garmentTypes, styles, fabrics, colours, optionGroups: groups, options };

export const settings: Settings = {
  standardLeadDays: 14,
  monogramPrice: 500,
  fabricConsumption: {
    shirt: { slim: 1.5, regular: 1.6, relaxed: 1.8 },
    jacket: { slim: 2.2, regular: 2.4, relaxed: 2.7 },
    trouser: { slim: 1.2, regular: 1.3, relaxed: 1.4 },
  } satisfies Record<GarmentTypeId, Record<FitKey, number>>,
};

// ---------- Measurement sets (cm) ----------
export const measurementSets: Record<GarmentTypeId, MeasurementSet> = {
  shirt: {
    id: 'shirt',
    fields: [
      { key: 'neck', label: 'Neck', hint: 'Around the base of the neck, one finger inside the tape', min: 33, max: 50 },
      { key: 'chest', label: 'Chest', hint: 'Fullest part of the chest, under the arms', min: 80, max: 150 },
      { key: 'waist', label: 'Waist', hint: 'Around the navel', min: 65, max: 145 },
      { key: 'seat', label: 'Hip / seat', hint: 'Fullest part of the seat', min: 80, max: 150 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Shoulder point to shoulder point, across the back', min: 38, max: 56 },
      { key: 'sleeve', label: 'Sleeve length', hint: 'Shoulder point to the wrist bone', min: 55, max: 72 },
      { key: 'bicep', label: 'Bicep', hint: 'Fullest part of the upper arm', min: 25, max: 50 },
      { key: 'wrist', label: 'Wrist', hint: 'Around the wrist bone', min: 14, max: 22 },
      { key: 'length', label: 'Shirt length', hint: 'Base of the collar at the back to the hem', min: 66, max: 86 },
    ],
    postureNotes: ['Sloping shoulders', 'Square shoulders', 'Belly', 'Erect posture', 'Stooped posture'],
    sizeChart: {
      S: { neck: 37, chest: 96, waist: 84, seat: 96, shoulder: 43, sleeve: 62, bicep: 33, wrist: 16, length: 74 },
      M: { neck: 39, chest: 102, waist: 90, seat: 102, shoulder: 45, sleeve: 63.5, bicep: 35, wrist: 17, length: 76 },
      L: { neck: 41, chest: 108, waist: 97, seat: 108, shoulder: 47, sleeve: 65, bicep: 37, wrist: 17.5, length: 78 },
      XL: { neck: 43, chest: 116, waist: 105, seat: 114, shoulder: 49, sleeve: 66, bicep: 39, wrist: 18, length: 80 },
      XXL: { neck: 45, chest: 124, waist: 114, seat: 120, shoulder: 51, sleeve: 67, bicep: 41, wrist: 18.5, length: 82 },
    },
  },
  jacket: {
    id: 'jacket',
    fields: [
      { key: 'chest', label: 'Chest', hint: 'Fullest part of the chest, over the shirt', min: 80, max: 150 },
      { key: 'waist', label: 'Waist', hint: 'Around the navel, over the shirt', min: 65, max: 145 },
      { key: 'seat', label: 'Hip / seat', hint: 'Fullest part of the seat', min: 80, max: 150 },
      { key: 'shoulder', label: 'Shoulder', hint: 'Shoulder point to shoulder point, across the back', min: 38, max: 56 },
      { key: 'sleeve', label: 'Sleeve length', hint: 'Shoulder point to 1 cm above the wrist bone', min: 55, max: 70 },
      { key: 'bicep', label: 'Bicep', hint: 'Fullest part of the upper arm', min: 25, max: 50 },
      { key: 'length', label: 'Jacket length', hint: 'Base of the collar at the back to the hem', min: 64, max: 84 },
    ],
    postureNotes: ['Sloping shoulders', 'Square shoulders', 'Belly', 'Erect posture', 'Stooped posture', 'Prominent seat'],
    sizeChart: {
      S: { chest: 96, waist: 84, seat: 96, shoulder: 43, sleeve: 61, bicep: 33, length: 70 },
      M: { chest: 102, waist: 90, seat: 102, shoulder: 45, sleeve: 62.5, bicep: 35, length: 72 },
      L: { chest: 108, waist: 97, seat: 108, shoulder: 47, sleeve: 64, bicep: 37, length: 74 },
      XL: { chest: 116, waist: 105, seat: 114, shoulder: 49, sleeve: 65, bicep: 39, length: 76 },
      XXL: { chest: 124, waist: 114, seat: 120, shoulder: 51, sleeve: 66, bicep: 41, length: 78 },
    },
  },
  trouser: {
    id: 'trouser',
    fields: [
      { key: 'waist', label: 'Waist', hint: 'Where the trouser will sit (high waist: just above the navel)', min: 65, max: 140 },
      { key: 'seat', label: 'Hip / seat', hint: 'Fullest part of the seat', min: 80, max: 150 },
      { key: 'thigh', label: 'Thigh', hint: 'Fullest part of the thigh, just below the crotch', min: 45, max: 85 },
      { key: 'knee', label: 'Knee', hint: 'Around the knee', min: 34, max: 60 },
      { key: 'bottom', label: 'Bottom opening', hint: 'Hem width all round, as preferred', min: 32, max: 50 },
      { key: 'rise', label: 'Front rise', hint: 'Crotch seam to the waist, at the front', min: 22, max: 38 },
      { key: 'outseam', label: 'Length (outseam)', hint: 'Waist to the floor along the side, without shoes', min: 90, max: 120 },
      { key: 'inseam', label: 'Inseam', hint: 'Crotch to the floor along the inside leg', min: 65, max: 95 },
    ],
    postureNotes: ['Belly', 'Prominent seat', 'Flat seat', 'Muscular thighs', 'Bow legs'],
    sizeChart: {
      S: { waist: 78, seat: 96, thigh: 58, knee: 42, bottom: 38, rise: 28, outseam: 102, inseam: 76 },
      M: { waist: 84, seat: 102, thigh: 61, knee: 43, bottom: 39, rise: 29, outseam: 104, inseam: 78 },
      L: { waist: 90, seat: 108, thigh: 64, knee: 44.5, bottom: 40, rise: 30, outseam: 106, inseam: 79 },
      XL: { waist: 98, seat: 114, thigh: 67, knee: 46, bottom: 41, rise: 31, outseam: 107, inseam: 80 },
      XXL: { waist: 106, seat: 120, thigh: 70, knee: 47.5, bottom: 42, rise: 32, outseam: 108, inseam: 81 },
    },
  },
};
