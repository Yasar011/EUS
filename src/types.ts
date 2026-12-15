// Shared types. Shapes follow the Eos data model (spec §8) so the demo data
// can later be replaced by Firebase Realtime Database without changing screens.

export type GarmentTypeId = 'shirt' | 'jacket' | 'trouser';
export type FitKey = 'slim' | 'regular' | 'relaxed';

export interface GarmentType {
  id: GarmentTypeId;
  name: string;
  tagline: string;
  image: string;
  active: boolean;
  order: number;
  measurementSetId: GarmentTypeId;
  /** Ordered list of customisation step keys between colour and review. */
  steps: { key: string; label: string }[];
}

export interface Style {
  id: string;
  /** Catalogue code, e.g. SH01. */
  code: string;
  /** Catalogue line under the name, e.g. "Transitional / Formal". */
  occasion: string;
  garmentTypeId: GarmentTypeId;
  name: string;
  description: string;
  details: string;
  basePrice: number;
  image: string;
  popular?: boolean;
  active: boolean;
  /** Option chosen automatically when this style is picked (groupKey -> optionId). */
  defaults: Record<string, string>;
  /** Option ids this style needs; within one group, any of the listed ids is allowed. */
  requires?: string[];
  incompatibleWith?: string[];
  /** Buttons used by the style itself (e.g. front closure). */
  buttons?: number;
  /** Drawing hints (length, belt). */
  model: Record<string, string | number | boolean>;
}

export interface Fabric {
  id: string;
  name: string;
  composition: string;
  gsm: number;
  tags: string[];
  garmentTypes: GarmentTypeId[];
  priceAddon: Partial<Record<GarmentTypeId, number>>;
  textureKey: TextureKey;
  active: boolean;
}

export type TextureKey =
  | 'poplin' | 'oxford' | 'linen' | 'knit' | 'tropical' | 'flannel' | 'seersucker' | 'denim' | 'twill';

export interface Colour {
  id: string;
  fabricId: string;
  name: string;
  hex: string;
  active: boolean;
}

export interface OptionGroup {
  id: string;
  garmentTypeId: GarmentTypeId;
  key: string;
  label: string;
  step: string;
  order: number;
  required: boolean;
}

export interface Option {
  id: string;
  groupId: string;
  name: string;
  description?: string;
  priceAddon: number;
  /** For colour-like options (buttons): swatch shown on the card. */
  swatch?: string;
  /** Links the option to an inventory trim (buttons). */
  trimId?: string;
  /** Buttons this option adds (cuffs, collar tips, pocket flaps...). */
  buttons?: number;
  /** For fit options. */
  fitKey?: FitKey;
  requires?: string[];
  incompatibleWith?: string[];
  active: boolean;
}

export interface FabricStock {
  availableM: number;
  reservedM: number;
  lowStockM: number;
}

export interface TrimStock {
  name: string;
  type: 'button';
  available: number;
  reserved: number;
  lowStock: number;
}

export interface Catalogue {
  garmentTypes: GarmentType[];
  styles: Style[];
  fabrics: Fabric[];
  colours: Colour[];
  optionGroups: OptionGroup[];
  options: Option[];
}

export interface Settings {
  standardLeadDays: number;
  monogramPrice: number;
  /** Metres of fabric per garment and fit. */
  fabricConsumption: Record<GarmentTypeId, Record<FitKey, number>>;
}

export interface Selection {
  garmentTypeId?: GarmentTypeId;
  styleId?: string;
  fabricId?: string;
  colourId?: string;
  /** groupKey -> optionId */
  options: Record<string, string>;
  monogram?: { text: string; thread: string };
}

export type StockLevel = 'in' | 'low' | 'out';

export interface MeasurementField {
  key: string;
  label: string;
  hint: string;
  /** cm; outside min/max shows a warning (never blocks). */
  min: number;
  max: number;
}

export interface MeasurementSet {
  id: GarmentTypeId;
  fields: MeasurementField[];
  postureNotes: string[];
  /** size -> field -> cm */
  sizeChart: Record<string, Record<string, number>>;
}

export type Ease = 'snug' | 'regular' | 'easy';

/** Everything taken at a measuring session; the optional parts were added later. */
export interface MeasurementExtras {
  /** How the customer likes each area to feel (missing = regular). */
  ease?: Record<string, Ease>;
  /** Body shape picks, e.g. shoulders: 'sloping'. */
  shape?: Record<string, string>;
  /** Small JPEG data URLs. */
  photos?: { front?: string; side?: string };
  measuredBy?: string;
  /** Customer's signature (PNG data URL) and when they signed. */
  signature?: string;
  signedAt?: string;
}

export interface MeasurementRecord extends MeasurementExtras {
  id: string;
  garmentTypeId: GarmentTypeId;
  valuesCm: Record<string, number>;
  posture: string[];
  notes: string;
  baseSize?: string;
  takenAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  createdAt: string;
  measurements: MeasurementRecord[];
}

export type OrderStatus =
  | 'CONFIRMED' | 'PATTERN' | 'CUTTING' | 'SEWING' | 'FINISHING' | 'QC' | 'READY' | 'DISPATCHED' | 'DELIVERED';

export interface OrderEvent {
  type: string;
  by: string;
  at: string;
  note?: string;
}

export interface OrderItem {
  garmentTypeId: GarmentTypeId;
  styleId: string;
  fabricId: string;
  colourId: string;
  options: Record<string, string>;
  monogram?: { text: string; thread: string };
  measurementId: string;
  fabricM: number;
  buttons: number;
  price: number;
}

export interface Order {
  id: string;
  customerId: string;
  createdBy: string;
  createdAt: string;
  items: OrderItem[];
  pricing: { subtotal: number; discount: number; total: number; advancePaid: number };
  delivery: { mode: 'pickup' | 'delivery'; promisedDate: string; address?: string };
  notes?: string;
  status: OrderStatus;
  events: OrderEvent[];
}
