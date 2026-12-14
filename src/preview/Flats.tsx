// Technical flats: front and back line drawings in the style of the Eudaemon
// printed catalogue. Every detail is drawn from the current selection, so the
// sketch always matches what will be cut.
//
// Coordinates: each garment lives in a 300 × 360 box, centre front at x = 150.
// Most details are drawn once for the viewer's left half and mirrored.
import type { ReactNode } from 'react';
import { catalogue } from '../data/catalogue';
import type { Selection } from '../types';

export type View = 'front' | 'back';

interface Pen {
  ink: string;
  fill: string;
  inner: string; // shirt / lining seen inside the neck
  button: string;
}

const W = 300;
const Hbox = 360;

function Mirror({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform={`matrix(-1 0 0 1 ${W} 0)`}>{children}</g>
    </>
  );
}

const line = (p: Pen, width = 1.3) => ({ fill: 'none', stroke: p.ink, strokeWidth: width, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const });
const shape = (p: Pen, width = 1.3) => ({ ...line(p, width), fill: p.fill });
const stitch = (p: Pen) => ({ fill: 'none', stroke: p.ink, strokeWidth: 0.7, strokeDasharray: '2.4 1.8', opacity: 0.85 });

function Btn({ x, y, p, r = 2.6 }: { x: number; y: number; p: Pen; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={p.button} stroke={p.ink} strokeWidth={0.8} />
      <circle cx={x - r * 0.3} cy={y} r={0.35} fill={p.ink} />
      <circle cx={x + r * 0.3} cy={y} r={0.35} fill={p.ink} />
    </g>
  );
}

const fitOf = (sel: Selection) => {
  const id = sel.options.fit ?? '';
  return id.endsWith('slim') ? 'slim' : id.endsWith('relaxed') ? 'relaxed' : 'regular';
};

// ───────────────────────── Shirt ─────────────────────────

function ShirtFlat({ sel, view, p }: { sel: Selection; view: View; p: Pen }) {
  const o = sel.options;
  const fit = fitOf(sel);
  const sx = fit === 'slim' ? 90 : fit === 'relaxed' ? 74 : 82; // side seam at the hem
  const half = o.sleeve === 'shirt-sleeve-half';
  const outer = `M130,38 L88,56 Q83,90 84,122 L${sx},282 C${sx + 14},298 128,306 150,306`;
  const bodyFill = `${outer} L150,38 Z`;
  const hemStitch = `M${sx + 3},278 C${sx + 16},293 128,301 150,301`;

  const sleeve = half ? (
    <>
      <path d="M88,56 L60,136 L86,148 L92,120 Z" {...shape(p)} />
      <path d="M62,130 L85,141" {...stitch(p)} />
    </>
  ) : (
    <>
      <path d="M88,56 L52,250 L74,253 L88,122 Z" {...shape(p)} />
      {view === 'back' && <path d="M68,252 L71,226" {...line(p, 0.9)} />}
    </>
  );

  const cuffId = o.cuff;
  const cuff = half ? null : cuffId === 'shirt-cuff-french' ? (
    <>
      <path d="M52,250 L74,253 L73,284 Q62,287 51,282 Z" {...shape(p)} />
      <path d="M51.5,266 L73.5,268" {...line(p, 0.9)} />
    </>
  ) : (
    <>
      <path d={cuffId === 'shirt-cuff-convertible' ? 'M52,250 L74,253 L73,276 L51,274 Z' : 'M52,250 L74,253 L73,272 Q72,277 66,277 L56,276 Q51,275 51,270 Z'} {...shape(p)} />
      <path d="M53,254 L72.5,256.5 M52,271 L72,273" {...stitch(p)} />
      {view === 'back' && <Btn x={67} y={264} p={p} r={2} />}
      {view === 'back' && cuffId === 'shirt-cuff-convertible' && <Btn x={59} y={263} p={p} r={2} />}
    </>
  );

  const body = (
    <Mirror>
      {sleeve}
      {cuff}
      <path d={bodyFill} fill={p.fill} stroke="none" />
      <path d={outer} {...line(p)} />
      <path d={hemStitch} {...stitch(p)} />
      <path d="M128,42 L90,59" {...stitch(p)} />
    </Mirror>
  );

  if (view === 'back') {
    return (
      <g>
        {body}
        <path d="M128,36 Q150,30 172,36 L172,46 Q150,41 128,46 Z" {...shape(p)} />
        <path d="M86,86 Q150,92 214,86" {...line(p)} />
        <path d="M87,89 Q150,95 213,89" {...stitch(p)} />
        {o.back === 'shirt-back-box' && <path d="M142,90 L142,108 M158,90 L158,108 M142,98 L150,94 L158,98" {...line(p, 0.9)} />}
        {o.back === 'shirt-back-side' && <Mirror><path d="M104,89 L104,104" {...line(p, 0.9)} /></Mirror>}
      </g>
    );
  }

  // Collar wings (viewer-left; mirrored).
  const collar = o.collar;
  const wing =
    collar === 'shirt-collar-cutaway' ? 'M128,34 L112,58 L150,54 Q140,46 131,40 Z'
    : collar === 'shirt-collar-buttondown' ? 'M128,34 L134,80 L150,54 Q140,46 131,40 Z'
    : collar === 'shirt-collar-club' ? 'M128,34 L124,64 Q126,72 134,70 L150,54 Q140,46 131,40 Z'
    : 'M128,34 L124,70 L150,54 Q140,46 131,40 Z';
  const band = collar === 'shirt-collar-band';

  const placket = o.placket;
  return (
    <g>
      {body}
      {/* back of the collar band, seen inside the neck */}
      <path d="M128,36 Q150,26 172,36 L169,41 Q150,34 131,41 Z" fill={p.inner} stroke={p.ink} strokeWidth={1} />
      {placket === 'shirt-placket-french'
        ? <path d="M153,52 L153,306" {...line(p, 0.9)} />
        : (
          <>
            <path d="M144,52 L144,305 M156,52 L156,305" {...line(p, 1)} />
            <path d="M145.6,54 L145.6,304 M154.4,54 L154.4,304" {...stitch(p)} />
          </>
        )}
      {placket !== 'shirt-placket-concealed' && [66, 98, 130, 162, 194, 226, 258].map((y) => <Btn key={y} x={150} y={y} p={p} />)}
      {band ? (
        <>
          <Mirror><path d="M128,34 Q131,50 150,55 L150,47 Q138,45 131,40 Z" {...shape(p)} /></Mirror>
          <Btn x={150} y={51} p={p} r={2} />
        </>
      ) : (
        <>
          <Btn x={150} y={50} p={p} r={2} />
          <Mirror>
            <path d={wing} {...shape(p)} />
          </Mirror>
          {collar === 'shirt-collar-buttondown' && <Mirror><Btn x={134} y={74} p={p} r={1.8} /></Mirror>}
        </>
      )}
      {o.pocket === 'shirt-pocket-patch' && (
        <>
          <path d="M162,104 L188,104 L188,136 L175,142 L162,136 Z" {...shape(p)} />
          <path d="M162,108 L188,108" {...stitch(p)} />
        </>
      )}
      {o.pocket === 'shirt-pocket-flap' && (
        <>
          <path d="M162,104 L188,104 L188,136 L175,142 L162,136 Z" {...shape(p)} />
          <path d="M161,102 L189,102 L189,114 L175,119 L161,114 Z" {...shape(p)} />
          <Btn x={175} y={112} p={p} r={1.9} />
        </>
      )}
      {sel.monogram?.text.trim() && !half && (
        <text x={237} y={266} textAnchor="middle" fontSize={6.5} fontFamily="Cormorant Garamond, serif" fontWeight={700} fill={sel.monogram.thread}>
          {sel.monogram.text.trim().toUpperCase()}
        </text>
      )}
    </g>
  );
}

// ───────────────────────── Jacket ─────────────────────────

function JacketFlat({ sel, view, p }: { sel: Selection; view: View; p: Pen }) {
  const o = sel.options;
  const style = catalogue.styles.find((s) => s.id === sel.styleId);
  const H = style?.model.length === 'short' ? 304 : 330;
  const fit = fitOf(sel);
  const sx = fit === 'slim' ? 88 : fit === 'relaxed' ? 74 : 81;
  const closure = o.closure ?? 'jacket-closure-sb2';
  // Band and shirt collars have no lapel to roll, so they are drawn as a straight front.
  const softCollar = o.lapel === 'jacket-lapel-band' || o.lapel === 'jacket-lapel-shirt';
  const tailored = (closure === 'jacket-closure-sb2' || closure === 'jacket-closure-db6') && !softCollar;
  const db = closure === 'jacket-closure-db6';
  const curvedFront = closure === 'jacket-closure-sb2';

  const outer = curvedFront
    ? `M132,36 L84,54 Q79,92 86,130 L${sx},${H} L126,${H} Q146,${H - 8} 150,${H - 60}`
    : `M132,36 L84,54 Q79,92 86,130 L${sx},${H} L150,${H}`;
  const bodyFill = `${outer} L150,36 Z`;

  const sleeve = (
    <>
      <path d={`M84,54 L46,${H - 34} L72,${H - 30} L90,130 Z`} {...shape(p)} />
      {tailored
        ? <path d={`M47.5,${H - 42} L72.5,${H - 38}`} {...stitch(p)} />
        : (
          <>
            <path d={`M47,${H - 46} L72.7,${H - 42}`} {...line(p, 1)} />
            <path d={`M47.6,${H - 42} L72.6,${H - 38}`} {...stitch(p)} />
          </>
        )}
      {view === 'back' && (tailored
        ? [0, 1, 2, 3].map((i) => <Btn key={i} x={55 + i * 0.9} y={H - 64 + i * 6} p={p} r={2} />)
        : <Btn x={64} y={H - 38} p={p} r={2} />)}
    </>
  );

  const body = (
    <Mirror>
      {sleeve}
      <path d={bodyFill} fill={p.fill} stroke="none" />
      <path d={outer} {...line(p)} />
      <path d={`M${sx + 1.5},${H - 4} L${curvedFront ? 126 : 150},${H - 4}`} {...stitch(p)} />
    </Mirror>
  );

  if (view === 'back') {
    const vent = o.vent;
    return (
      <g>
        {body}
        {tailored
          ? <path d="M132,34 Q150,28 168,34 L168,46 Q150,40 132,46 Z" {...shape(p)} />
          : <path d="M132,32 Q150,26 168,32 L168,42 Q150,37 132,42 Z" {...shape(p)} />}
        {tailored
          ? <path d={`M150,42 L150,${vent === 'jacket-vent-single' ? H - 62 : H}`} {...line(p, 1)} />
          : <><path d="M85,88 Q150,96 215,88" {...line(p)} /><path d="M86,91 Q150,99 214,91" {...stitch(p)} /></>}
        {vent === 'jacket-vent-double' && <Mirror><path d={`M100,${H - 60} L98,${H}`} {...line(p, 1)} /></Mirror>}
        {vent === 'jacket-vent-single' && <path d={`M150,${H - 62} L150,${H} M150,${H - 62} L156,${H - 66} L156,${H}`} {...line(p, 1)} />}
        {style?.model.belt && (
          <>
            <path d={`M86,${H - 118} L214,${H - 118} L214,${H - 104} L86,${H - 104} Z`} {...shape(p)} />
            <path d={`M88,${H - 115} L212,${H - 115} M88,${H - 107} L212,${H - 107}`} {...stitch(p)} />
            <Mirror><Btn x={98} y={H - 111} p={p} r={2.2} /></Mirror>
          </>
        )}
      </g>
    );
  }

  // Lapel, viewer-left, ending at break point (bx, by).
  const lapel = (bx: number, by: number) =>
    o.lapel === 'jacket-lapel-peak'
      ? `M132,36 L116,80 L122,84 L94,70 L${bx},${by} Q140,110 140,58 Q138,46 132,36 Z`
      : `M132,36 L114,80 L120,84 L102,88 L${bx},${by} Q140,110 140,58 Q138,46 132,36 Z`;
  const by = db ? 190 : 178;

  const waistY = H - 112;
  const pocket = (kind: string | undefined, x: number, y: number, w: number, h: number) => {
    if (!kind || kind.endsWith('-none')) return null;
    if (kind === 'jacket-chest-barchetta') {
      return <path d={`M${x},${y + 14} L${x + w},${y + 6} L${x + w + 1},${y + 14} L${x + 1},${y + 22} Z`} {...shape(p)} />;
    }
    const bellows = kind === 'jacket-waist-bellows';
    const flap = kind.endsWith('-flap') || bellows;
    return (
      <>
        <path d={`M${x},${y} L${x + w},${y} L${x + w},${y + h - 5} Q${x + w},${y + h} ${x + w - 5},${y + h} L${x + 5},${y + h} Q${x},${y + h} ${x},${y + h - 5} Z`} {...shape(p)} />
        {bellows && <path d={`M${x + 4},${y + 14} L${x + 4},${y + h - 2} M${x + w - 4},${y + 14} L${x + w - 4},${y + h - 2}`} {...line(p, 0.8)} />}
        {!flap && <path d={`M${x},${y + 4} L${x + w},${y + 4}`} {...stitch(p)} />}
        {flap && (
          <>
            <path d={`M${x - 1},${y - 2} L${x + w + 1},${y - 2} L${x + w + 1},${y + 11} L${x + w / 2},${y + 15} L${x - 1},${y + 11} Z`} {...shape(p)} />
            <Btn x={x + w / 2} y={y + 9} p={p} r={2} />
          </>
        )}
      </>
    );
  };
  const bothChest = closure === 'jacket-closure-sb4';

  return (
    <g>
      {body}
      {/* pockets first, so lapels lie over them */}
      <g>{tailored ? pocket(o.chestPocket, 174, 118, 28, 30) : pocket(o.chestPocket, 162, 106, 30, 34)}</g>
      {bothChest && <g transform={`matrix(-1 0 0 1 ${W} 0)`}>{pocket(o.chestPocket, 162, 106, 30, 34)}</g>}
      <Mirror>{pocket(o.waistPocket, db ? 90 : 96, waistY, db ? 33 : 38, o.waistPocket === 'jacket-waist-bellows' ? 54 : 44)}</Mirror>
      {tailored ? (
        <>
          <path d="M136,42 L164,42 L150,150 Z" fill={p.inner} stroke={p.ink} strokeWidth={0.8} />
          <path d="M132,36 Q150,30 168,36" {...line(p, 1)} />
          {!db && <path d={`M150,${by} L150,${H - 60}`} {...line(p)} />}
          <path d={lapel(150, by)} {...shape(p)} />
          <path d="M120,84 L136,64" {...line(p, 0.8)} />
          {db && (
            <>
              <path d={`M126,${by} L150,${by - 10} L150,${H} L126,${H} Z`} fill={p.fill} stroke="none" />
              <path d={`M126,${by} L126,${H}`} {...line(p)} />
            </>
          )}
          <g transform={`matrix(-1 0 0 1 ${W} 0)`}>
            <path d={lapel(db ? 174 : 150, by)} {...shape(p)} />
            <path d="M120,84 L136,64" {...line(p, 0.8)} />
          </g>
          {db
            ? [198, 226, 254].flatMap((y) => [<Btn key={`a${y}`} x={137} y={y} p={p} />, <Btn key={`b${y}`} x={163} y={y} p={p} />])
            : [by + 18, by + 58].map((y) => <Btn key={y} x={150} y={y} p={p} />)}
        </>
      ) : (
        <>
          <path d={`M150,46 L150,${H}`} {...line(p)} />
          <path d={`M156,50 L156,${H - 2}`} {...stitch(p)} />
          {o.lapel === 'jacket-lapel-shirt' ? (
            <>
              <path d="M132,30 Q150,24 168,30 L165,36 Q150,32 135,36 Z" fill={p.inner} stroke={p.ink} strokeWidth={1} />
              <Mirror><path d="M132,30 L112,74 L150,58 Q140,46 134,36 Z" {...shape(p)} /></Mirror>
            </>
          ) : (
            <>
              <path d="M132,30 Q150,24 168,30" {...line(p, 1)} />
              <Mirror><path d="M132,30 Q134,46 150,50 L150,42 Q138,40 132,30 Z" {...shape(p)} /></Mirror>
            </>
          )}
          {(() => {
            const two = closure === 'jacket-closure-sb2' || closure === 'jacket-closure-db6';
            const n = closure === 'jacket-closure-sb5' ? 5 : two ? 2 : 4;
            const top = two ? 150 : 62;
            const bottom = two ? 210 : H - 44;
            return Array.from({ length: n }, (_, i) => <Btn key={i} x={150} y={top + ((bottom - top) * i) / (n - 1)} p={p} />);
          })()}
        </>
      )}
    </g>
  );
}

// ───────────────────────── Trouser ─────────────────────────

function TrouserFlat({ sel, view, p }: { sel: Selection; view: View; p: Pen }) {
  const o = sel.options;
  const fit = fitOf(sel);
  const [k, h] = fit === 'slim' ? [22, 18] : fit === 'relaxed' ? [29, 25] : [25, 21];
  const c = 122; // leg centre
  const hemY = 342;
  const leg = `M96,44 Q87,82 90,118 L${c - k},246 L${c - h},${hemY} L${c + h},${hemY} L${c + k - 2},246 L148,152 Q150,146 150,44 Z`;
  const wb = o.waistband;
  const gurkha = wb === 'trouser-wb-gurkha';
  const top = gurkha ? 12 : 22;

  const hem = o.hem === 'trouser-hem-turnup'
    ? <path d={`M${c - h - 0.5},${hemY - 14} L${c + h + 0.4},${hemY - 14}`} {...line(p, 1)} />
    : <path d={`M${c - h},${hemY - 4} L${c + h},${hemY - 4}`} {...stitch(p)} />;
  const tab = o.hem === 'trouser-hem-tabs' && (
    <>
      <path d={`M${c - h + 1},${hemY - 22} L${c - h + 13},${hemY - 22} L${c - h + 13},${hemY - 14} L${c - h + 1},${hemY - 14} Z`} {...shape(p, 0.9)} />
      <Btn x={c - h + 9} y={hemY - 18} p={p} r={1.6} />
    </>
  );

  const legs = (
    <Mirror>
      <path d={leg} {...shape(p)} />
      {hem}
      {tab}
    </Mirror>
  );

  const bandPath = view === 'back' && wb === 'trouser-wb-worko'
    ? `M94,${top} L144,${top - 1} L150,${top + 9} L156,${top - 1} L206,${top} L205,44 L95,44 Z`
    : `M94,${top} Q150,${top - 4} 206,${top} L205,44 Q150,40 95,44 Z`;

  const band = (
    <>
      <path d={bandPath} {...shape(p)} />
      <path d={`M95,${top + 3} Q150,${top - 1} 205,${top + 3} M95,41 Q150,37 205,41`} {...stitch(p)} />
    </>
  );

  if (view === 'back') {
    const bp = o.backPocket;
    return (
      <g>
        {legs}
        {band}
        <Mirror>
          <path d="M120,44 L121,66" {...line(p, 0.9)} />
          {bp === 'trouser-back-patch' && (
            <>
              <path d="M104,70 L142,70 L140,108 L123,114 L106,108 Z" {...shape(p)} />
              <path d="M104.5,74 L141.5,74" {...stitch(p)} />
            </>
          )}
          {bp === 'trouser-back-welt' && (
            <>
              <path d="M108,74 L140,74 M108,78 L140,78" {...line(p, 1)} />
              <path d="M108,74 L108,78 M140,74 L140,78" {...line(p, 1)} />
              <Btn x={124} y={84} p={p} r={1.8} />
            </>
          )}
          {bp === 'trouser-back-weltflap' && (
            <>
              <path d="M107,72 L141,72 L141,84 L124,89 L107,84 Z" {...shape(p)} />
              <Btn x={124} y={82} p={p} r={1.8} />
            </>
          )}
        </Mirror>
        {gurkha && <Mirror><path d={`M96,${top + 6} L112,${top + 6} L112,${top + 16} L96,${top + 16}`} {...line(p, 0.9)} /></Mirror>}
      </g>
    );
  }

  const pl = o.pleats;
  return (
    <g>
      {legs}
      <Mirror>
        <path d="M108,44 L92,102" {...line(p, 1)} />
        {pl === 'trouser-pleat-single' && <path d="M128,44 L128,84" {...line(p, 1)} />}
        {pl === 'trouser-pleat-double' && <path d="M130,44 L130,86 M116,44 L116,72" {...line(p, 1)} />}
        {pl === 'trouser-pleat-pintuck' && <path d={`M126,44 L${c},${hemY - 16}`} {...stitch(p)} />}
        {o.legPocket === 'trouser-leg-cargo' && (
          <>
            <path d="M95,166 L123,166 L121,214 L97,214 Z" {...shape(p)} />
            <path d="M95,166 L123,166 L123,177 L95,177 Z" {...shape(p)} />
          </>
        )}
      </Mirror>
      <path d="M162,44 L162,124 Q162,138 150,144" {...stitch(p)} />
      {band}
      {wb === 'trouser-wb-worko' && (
        <>
          <Btn x={150} y={33} p={p} />
          <Mirror>
            <path d="M98,28 L112,28 L112,38 L98,38 Z" {...shape(p, 0.9)} />
            <path d="M104,27 L104,39" {...line(p, 0.9)} />
          </Mirror>
        </>
      )}
      {wb === 'trouser-wb-bahadur' && (
        <>
          <path d="M150,22 L178,21 L188,32 L178,43 L150,43" {...shape(p)} />
          <Btn x={179} y={32} p={p} />
        </>
      )}
      {gurkha && (
        <>
          <Btn x={150} y={28} p={p} />
          <Mirror>
            <path d={`M96,${top + 7} L132,${top + 12} L132,${top + 22} L96,${top + 17} Z`} {...shape(p, 1)} />
            <rect x={130} y={top + 9} width={8} height={16} rx={1.5} fill="none" stroke={p.ink} strokeWidth={1.2} />
          </Mirror>
        </>
      )}
    </g>
  );
}

// ───────────────────────── Public API ─────────────────────────

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

export function penFor(sel: Selection, inColour: boolean): Pen {
  const btnId = sel.options.buttons;
  const btn = catalogue.options.find((x) => x.id === btnId)?.swatch ?? '#ffffff';
  if (!inColour) return { ink: '#2b2b2b', fill: '#ffffff', inner: '#d9d6d0', button: btn };
  const hex = catalogue.colours.find((c) => c.id === sel.colourId)?.hex ?? '#ffffff';
  const dark = lum(hex) < 0.42;
  return { ink: dark ? '#efe9df' : '#2b2b2b', fill: hex, inner: dark ? '#f3efe8' : '#b9b4ab', button: btn };
}

export function Flat({ sel, view, inColour = false, className, box, label: aria }: { sel: Selection; view: View; inColour?: boolean; className?: string; box?: string; label?: string }) {
  const p = penFor(sel, inColour);
  const g = sel.garmentTypeId;
  const label = aria ?? `${view === 'front' ? 'Front' : 'Back'} technical drawing`;
  return (
    <svg viewBox={box ?? `38 8 ${W - 76} ${Hbox - 12}`} className={className} role="img" aria-label={label} data-testid={box ? undefined : `flat-${view}`}>
      {g === 'shirt' && <ShirtFlat sel={sel} view={view} p={p} />}
      {g === 'jacket' && <JacketFlat sel={sel} view={view} p={p} />}
      {g === 'trouser' && <TrouserFlat sel={sel} view={view} p={p} />}
    </svg>
  );
}

/** Where to look for each option group: which side, and a close crop of the detail. */
const FULL = '38 8 224 348';
const DETAIL: Record<string, { view: View; box: string }> = {
  'shirt.collar': { view: 'front', box: '106 12 88 88' },
  'shirt.sleeve': { view: 'front', box: FULL },
  'shirt.cuff': { view: 'front', box: '34 226 64 64' },
  'shirt.placket': { view: 'front', box: '112 50 76 76' },
  'shirt.pocket': { view: 'front', box: '138 84 70 70' },
  'shirt.back': { view: 'back', box: '96 16 108 108' },
  'shirt.fit': { view: 'front', box: FULL },
  'jacket.closure': { view: 'front', box: '58 40 184 184' },
  'jacket.lapel': { view: 'front', box: '92 24 116 116' },
  'jacket.chestPocket': { view: 'front', box: '140 76 90 90' },
  'jacket.waistPocket': { view: 'front', box: '56 178 112 112' },
  'jacket.vent': { view: 'back', box: '90 226 120 120' },
    'jacket.fit': { view: 'front', box: FULL },
  'trouser.waistband': { view: 'front', box: '84 8 132 92' },
  'trouser.pleats': { view: 'front', box: '84 8 132 92' },
  'trouser.backPocket': { view: 'back', box: '84 20 132 92' },
  'trouser.legPocket': { view: 'front', box: '56 96 140 150' },
  'trouser.hem': { view: 'front', box: '84 280 132 76' },
  'trouser.fit': { view: 'front', box: FULL },
};

/** A small drawing of one option, cut in the customer's chosen cloth when they have one. */
export const hasOptionArt = (garment: string | undefined, groupKey: string) => !!DETAIL[`${garment}.${groupKey}`];

export function OptionArt({ sel, groupKey, optionId, name, className }: { sel: Selection; groupKey: string; optionId: string; name: string; className?: string }) {
  const d = DETAIL[`${sel.garmentTypeId}.${groupKey}`];
  if (!d) return null;
  const s: Selection = { ...sel, options: { ...sel.options, [groupKey]: optionId } };
  return <Flat sel={s} view={d.view} box={d.box} inColour={!!sel.colourId} className={className} label={`${name}, drawing`} />;
}
