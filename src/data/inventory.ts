// DEMO DATA: starting stock. Later replaced by Firebase /inventory.
import type { FabricStock, TrimStock } from '../types';
import { catalogue } from './catalogue';

// A repeating pattern so every fabric has healthy, low and out-of-stock colours.
// 1.9 m is enough for trousers (1.3 m) but not for jackets (2.4 m).
const pattern = [22, 4.2, 0, 31, 12, 1.9, 48, 8];

export function initialFabricStock(): Record<string, FabricStock> {
  const out: Record<string, FabricStock> = {};
  catalogue.colours.forEach((c, i) => {
    out[c.id] = { availableM: pattern[i % pattern.length], reservedM: 0, lowStockM: 5 };
  });
  return out;
}

export function initialTrimStock(): Record<string, TrimStock> {
  return {
    'btn-mop': { name: 'Mother of pearl', type: 'button', available: 400, reserved: 0, lowStock: 40 },
    'btn-smoked': { name: 'Smoked mother of pearl', type: 'button', available: 60, reserved: 0, lowStock: 40 },
    'btn-horn': { name: 'Bull horn', type: 'button', available: 16, reserved: 0, lowStock: 20 },
    'btn-corozo': { name: 'Navy corozo', type: 'button', available: 0, reserved: 0, lowStock: 20 },
    'btn-metal': { name: 'Antique brass', type: 'button', available: 120, reserved: 0, lowStock: 20 },
  };
}
