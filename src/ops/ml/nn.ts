// Runs the small networks trained in ml/ (Python) in the browser: unpacks the
// weights from the JSON files and does the forward pass. No libraries.

export interface Packed { shape: number[]; f32?: string; i8?: string; scale?: string }
export interface ExportedMlp { layers: { W: Packed; b: Packed }[]; task: 'softmax' | 'linear'; params: number }
export interface Layer { W: Float32Array; b: Float32Array; rows: number; cols: number }

const bytes = (b64: string) => {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

/** Float32 weights; int8 ones are scaled back per column. */
export function unpack(p: Packed): Float32Array {
  if (p.f32) return new Float32Array(bytes(p.f32).buffer);
  const q = new Int8Array(bytes(p.i8!).buffer);
  const scale = new Float32Array(bytes(p.scale!).buffer);
  const cols = p.shape[p.shape.length - 1];
  const out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = q[i] * scale[i % cols];
  return out;
}

export function loadMlp(m: ExportedMlp): Layer[] {
  return m.layers.map((l) => ({ W: unpack(l.W), b: unpack(l.b), rows: l.W.shape[0], cols: l.W.shape[1] }));
}

/** Dense input. */
export function forward(layers: Layer[], x: ArrayLike<number>, softmax = true): number[] {
  let h: number[] = Array.from(x);
  layers.forEach((L, li) => {
    const out = Array.from(L.b);
    for (let i = 0; i < L.rows; i++) {
      const v = h[i];
      if (!v) continue;
      const off = i * L.cols;
      for (let j = 0; j < L.cols; j++) out[j] += v * L.W[off + j];
    }
    h = li < layers.length - 1 ? out.map((v) => Math.max(0, v)) : out;
  });
  return softmax ? soft(h) : h;
}

/** Sparse input {index: value} (the hashed text features), for speed. */
export function forwardSparse(layers: Layer[], x: Map<number, number>, softmax = true): number[] {
  const [first, ...rest] = layers;
  const out = Array.from(first.b);
  x.forEach((v, i) => { const off = i * first.cols; for (let j = 0; j < first.cols; j++) out[j] += v * first.W[off + j]; });
  if (!rest.length) return softmax ? soft(out) : out;
  return forward(rest, out.map((v) => Math.max(0, v)), softmax);
}

export function soft(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}
