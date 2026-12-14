// Procedural fabric weaves. Each is a near-white greyscale tile; the garment colour
// multiplies it, so one tile works for every colour of that fabric.
import type { TextureKey } from '../types';

const SIZE = 256;

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function paint(key: TextureKey, ctx: CanvasRenderingContext2D) {
  const rand = rng(key.length * 9973 + 7);
  const img = ctx.createImageData(SIZE, SIZE);
  const set = (x: number, y: number, v: number) => {
    const i = (((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4;
    v = Math.max(0, Math.min(255, v));
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  };
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = (rand() - 0.5) * 2;
      let v = 240;
      switch (key) {
        case 'poplin': v = 242 + n * 5 - (y % 2) * 4; break;
        case 'oxford': v = ((x >> 1) + (y >> 1)) % 2 ? 250 + n * 3 : 226 + n * 6; break;
        case 'knit': {
          const cx = (x % 6) - 3, cy = (y % 6) - 3;
          v = cx * cx + cy * cy < 4 ? 222 + n * 5 : 248 + n * 3;
          break;
        }
        case 'tropical': v = 238 + n * 9 - ((x + y) % 4 === 0 ? 6 : 0); break;
        case 'flannel': v = 236 + n * 4; break;
        case 'seersucker': {
          const wave = Math.sin(y / 6) * 1.5;
          v = Math.floor((x + wave) / 16) % 2 ? 252 + n * 2 : 214 + n * 7;
          break;
        }
        case 'denim': v = ((x + y) % 6 < 3 ? 214 : 236) + n * 10 + (rand() > 0.985 ? 25 : 0); break;
        case 'twill': v = (x + y) % 8 < 3 ? 222 + n * 4 : 246 + n * 3; break;
        case 'linen': v = 240 + n * 6; break;
      }
      set(x, y, v);
    }
  }
  // Linen slubs: uneven thick threads.
  if (key === 'linen') {
    for (let k = 0; k < 90; k++) {
      const horizontal = rand() > 0.35;
      const len = 20 + rand() * 80, a = rand() * SIZE, b = rand() * SIZE;
      const v = rand() > 0.5 ? 212 : 252;
      for (let t = 0; t < len; t++) {
        if (horizontal) set(Math.floor(b + t), Math.floor(a), v);
        else set(Math.floor(a), Math.floor(b + t), v);
      }
    }
  }
  // Flannel: soft mottled blur.
  if (key === 'flannel') {
    for (let k = 0; k < 220; k++) {
      const cx = rand() * SIZE, cy = rand() * SIZE, r = 4 + rand() * 10, d = (rand() - 0.5) * 14;
      for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) {
        if (x * x + y * y > r * r) continue;
        const i = ((((Math.floor(cy + y)) % SIZE + SIZE) % SIZE) * SIZE + (((Math.floor(cx + x)) % SIZE + SIZE) % SIZE)) * 4;
        const v = Math.max(0, Math.min(255, img.data[i] + d * (1 - Math.hypot(x, y) / r)));
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

const urlCache = new Map<string, string>();
/** The weave as an image URL, for 2D swatches in the UI. */
export function weaveDataUrl(key: TextureKey): string {
  let url = urlCache.get(key);
  if (!url) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    paint(key, canvas.getContext('2d')!);
    url = canvas.toDataURL('image/png');
    urlCache.set(key, url);
  }
  return url;
}
