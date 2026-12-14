import type { GarmentTypeId } from '../types';

// A simple front figure (viewBox 200 × 420). Every measurement line can be
// tapped to jump to its box; the active one is drawn as a tape with end points.
type Line = [number, number, number, number];
const LINES: Record<string, Line> = {
  neck: [86, 68, 114, 68],
  chest: [56, 118, 144, 118],
  waist: [64, 192, 136, 192],
  seat: [60, 246, 140, 246],
  shoulder: [52, 84, 148, 84],
  sleeve: [150, 86, 174, 248],
  bicep: [146, 122, 170, 126],
  wrist: [164, 244, 184, 244],
  length: [100, 72, 100, 268],
  thigh: [62, 282, 98, 282],
  knee: [70, 334, 96, 334],
  bottom: [72, 400, 96, 400],
  rise: [104, 200, 104, 262],
  outseam: [140, 196, 128, 404],
  inseam: [100, 266, 100, 404],
};
const TROUSER_WAIST: Line = [68, 200, 132, 200];

/** Where to put the tape, said the way a cutter would say it. */
export const TAPE_TIPS: Record<string, string> = {
  neck: 'Tape around the base of the neck, one finger inside the tape.',
  chest: 'Arms relaxed. Tape level under the arms, across the shoulder blades.',
  waist: 'Tape level and snug, not tight. Ask the customer to breathe normally.',
  seat: 'Feet together. Tape around the fullest part of the seat.',
  shoulder: 'From one shoulder point to the other, across the back, following the curve.',
  sleeve: 'Arm slightly bent. Shoulder point, over the elbow, to the wrist bone.',
  bicep: 'Arm relaxed. Around the fullest part of the upper arm.',
  wrist: 'Around the wrist bone, with room for a watch if they wear one.',
  length: 'From the base of the collar at the back, straight down to the chosen length.',
  thigh: 'Around the fullest part of the thigh, just below the crotch.',
  knee: 'Leg straight. Around the middle of the knee.',
  bottom: 'Lay the tape flat at the hem: the width they like, all round.',
  rise: 'From the crotch seam up to where the waistband will sit, at the front.',
  outseam: 'From the waist down the side of the leg to the floor, without shoes.',
  inseam: 'From the crotch down the inside of the leg to the floor.',
};

export function BodyDiagram({ garment, active, keys, filled, next, onPick }: {
  garment: GarmentTypeId;
  active: string;
  /** Measurements used by this garment, in order. */
  keys: string[];
  filled: Set<string>;
  next?: string;
  onPick: (key: string) => void;
}) {
  const all: Record<string, Line> = garment === 'trouser' ? { ...LINES, waist: TROUSER_WAIST } : LINES;
  // Lengthwise lines (length, rise, inseam) go underneath, so a tap across the body
  // lands on the girth line (chest, waist) rather than the line running through it.
  const lines = keys.filter((k) => all[k]).map((k) => [k, all[k]] as const)
    .sort(([, a], [, b]) => Number(Math.abs(b[2] - b[0]) < Math.abs(b[3] - b[1])) - Number(Math.abs(a[2] - a[0]) < Math.abs(a[3] - a[1])));
  return (
    <svg viewBox="0 0 200 420" className="h-full max-h-[460px] w-full" role="group" aria-label="Tap a line to measure it">
      <g fill="#f1f1f0" stroke="#bdbcb9" strokeWidth="1.2" strokeLinejoin="round">
        <circle cx="100" cy="36" r="22" />
        <path d="M90 56 h20 v14 h-20z" />
        <path d="M60 80 Q100 70 140 80 L150 86 L178 246 L164 250 L142 140 L136 196 L142 250 L124 404 L102 404 L100 272 L98 404 L76 404 L58 250 L64 196 L58 140 L36 250 L22 246 L50 86 Z" />
      </g>
      {lines.map(([k, [x1, y1, x2, y2]]) => {
        const on = k === active;
        const done = filled.has(k);
        const colour = on ? '#3f3f3f' : k === next ? '#a07a02' : done ? '#7d8b6a' : '#b9b0a3';
        return (
          <g key={k} role="button" tabIndex={-1} aria-label={k} onClick={() => onPick(k)} className="cursor-pointer" data-testid={`body-${k}`}>
            {/* wide invisible stroke so a fingertip can hit it */}
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="14" strokeLinecap="butt" />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colour} strokeWidth={on ? 3 : 1.6} strokeLinecap="round" strokeDasharray={on || done ? undefined : '3 3'} />
            <circle cx={x1} cy={y1} r={on ? 4 : 2.6} fill={colour} />
            <circle cx={x2} cy={y2} r={on ? 4 : 2.6} fill={colour} />
          </g>
        );
      })}
    </svg>
  );
}
