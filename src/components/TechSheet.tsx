// Catalogue-style specification: the left page (front/back flats) and the
// right page (description, construction, materials, fit, care, size chart).
import { useState } from 'react';
import { catalogue, measurementSets } from '../data/catalogue';
import { Flat } from '../preview/Flats';
import { weaveDataUrl } from '../preview/textures';
import type { Selection } from '../types';
import { cx } from './ui';

const optionName = (id?: string) => catalogue.options.find((o) => o.id === id);

/** Zig-zag "pinking shears" edge, like the fabric swatches pinned in the catalogue. */
const pinked = (() => {
  const n = 14, d = 3.2, pts: string[] = [];
  for (let i = 0; i <= n; i++) pts.push(`${(i * 100) / n}% ${i % 2 ? d : 0}%`);
  for (let i = 0; i <= n; i++) pts.push(`${100 - (i % 2 ? d : 0)}% ${(i * 100) / n}%`);
  for (let i = n; i >= 0; i--) pts.push(`${(i * 100) / n}% ${100 - (i % 2 ? d : 0)}%`);
  for (let i = n; i >= 0; i--) pts.push(`${i % 2 ? d : 0}% ${(i * 100) / n}%`);
  return `polygon(${pts.join(',')})`;
})();

export function FabricSwatch({ sel, size = 96 }: { sel: Selection; size?: number }) {
  const colour = catalogue.colours.find((c) => c.id === sel.colourId);
  const fabric = catalogue.fabrics.find((f) => f.id === sel.fabricId);
  if (!colour || !fabric) return null;
  return (
    <span
      className="pinked block shrink-0"
      style={{
        width: size, height: size, clipPath: pinked, backgroundColor: colour.hex,
        backgroundImage: `url(${weaveDataUrl(fabric.textureKey)})`, backgroundSize: '64px', backgroundBlendMode: 'multiply',
      }}
      aria-label={`${fabric.name}, ${colour.name}`}
    />
  );
}

/** Left page: name, code and the two flats. */
export function TechDrawings({ sel }: { sel: Selection }) {
  const [inColour, setInColour] = useState(false);
  const style = catalogue.styles.find((s) => s.id === sel.styleId);
  if (!style) return null;
  return (
    <div className="flex h-full flex-col bg-paper px-5 pb-3 pt-4 md:px-8 md:pt-6" data-testid="tech-drawings">
      <div className="flex items-start justify-between gap-4 border-b border-rule pb-2">
        <div className="min-w-0">
          <div className="truncate font-serif text-2xl font-medium leading-tight md:text-3xl">{style.name}</div>
          <div className="font-serif text-base italic text-ink/75">{style.occasion}</div>
        </div>
        <div className="shrink-0 font-serif text-4xl leading-none tracking-tight md:text-5xl [font-variant-numeric:lining-nums]" data-testid="style-code">{style.code}</div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 py-2">
        {(['front', 'back'] as const).map((v) => (
          <figure key={v} className="flex min-h-0 flex-col items-center">
            <Flat sel={sel} view={v} inColour={inColour} className="min-h-0 w-full flex-1" />
            <figcaption className="text-sm text-ink/75">{v === 'front' ? 'Front' : 'Back'}</figcaption>
          </figure>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-rule pt-2">
        <span className="text-sm font-medium tracking-[0.2em]">EUDAEMON<span className="text-amber-500">.</span></span>
        <div className="flex rounded-tag bg-cream p-1 ring-1 ring-rule" role="radiogroup" aria-label="Drawing">
          {[false, true].map((c) => (
            <button key={String(c)} type="button" role="radio" aria-checked={inColour === c} onClick={() => setInColour(c)} data-testid={`drawing-${c ? 'colour' : 'line'}`}
              className={cx('min-h-[40px] rounded-[2px] px-4 text-sm font-medium', inColour === c ? 'bg-ink text-white' : 'text-ink/75')}>
              {c ? 'In your colour' : 'Line drawing'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const careFor = (textureKey?: string) => {
  if (textureKey === 'tropical' || textureKey === 'flannel') return ['Dry clean only.', 'Steam press only when required.', 'Store on a structured hanger.'];
  if (textureKey === 'linen') return ['Gentle wash, cold, or dry clean.', 'Iron while slightly damp.', 'Creasing is part of linen’s character.'];
  if (textureKey === 'denim') return ['Wash inside out, cold, rarely.', 'Line dry in the shade.'];
  return ['Gentle machine wash, cold.', 'Warm iron.', 'Line dry in the shade.'];
};

function Bullets({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="mb-1 font-serif text-xl font-medium">{title}</h3>
      <ul className="space-y-0.5 text-[15px] leading-snug text-ink/85">
        {items.map((t) => <li key={t} className="flex gap-2"><span aria-hidden>•</span><span>{t}</span></li>)}
      </ul>
    </div>
  );
}

/** Right page: the written specification for the chosen configuration. */
export function SpecDetails({ sel }: { sel: Selection }) {
  const style = catalogue.styles.find((s) => s.id === sel.styleId);
  const fabric = catalogue.fabrics.find((f) => f.id === sel.fabricId);
  const colour = catalogue.colours.find((c) => c.id === sel.colourId);
  if (!style || !sel.garmentTypeId) return null;
  const groups = catalogue.optionGroups.filter((g) => g.garmentTypeId === sel.garmentTypeId).sort((a, b) => a.order - b.order);
  const construction = groups
    .filter((g) => g.key !== 'fit' && g.key !== 'buttons' && g.key !== 'lining')
    .map((g) => ({ g, o: optionName(sel.options[g.key]) }))
    .filter((x): x is { g: typeof x.g; o: NonNullable<typeof x.o> } => !!x.o && !x.o.id.endsWith('-none'))
    .map(({ g, o }) => {
      const word = g.label.toLowerCase().split(/[ /]+/).pop()!.replace(/s$/, '');
      return o.name.toLowerCase().includes(word) ? o.name : `${g.label}: ${o.name}`;
    });
  const buttons = optionName(sel.options.buttons);
  const lining = optionName(sel.options.lining);
  const fit = optionName(sel.options.fit);
  const set = measurementSets[sel.garmentTypeId];
  const sizes = Object.keys(set.sizeChart);

  return (
    <div className="rounded-tag bg-paper p-5 ring-1 ring-rule" data-testid="spec">
      <p className="text-[15px] leading-relaxed text-ink/85">{style.description}</p>
      <div className="mt-4 grid gap-5 sm:grid-cols-[1fr_1fr_auto]">
        <Bullets title="Construction Details:" items={construction} />
        <Bullets
          title="Materials:"
          items={[
            fabric ? `${fabric.name}, ${fabric.composition}, ${fabric.gsm} gsm` : '',
            colour ? `Colour: ${colour.name}` : '',
            buttons ? `${buttons.name} buttons` : '',
            lining ? lining.name : '',
            sel.monogram?.text.trim() ? `Monogram “${sel.monogram.text.trim().toUpperCase()}”` : '',
          ].filter(Boolean)}
        />
        <div className="flex flex-col items-center gap-1">
          <span className="font-serif text-base font-medium">Fabric</span>
          <FabricSwatch sel={sel} />
        </div>
        <Bullets title="Fit:" items={[fit ? `${fit.name}${fit.description ? `: ${fit.description.toLowerCase()}` : ''}.` : '']} />
        <Bullets title="Care Instructions:" items={careFor(fabric?.textureKey)} />
      </div>
      <h3 className="mb-2 mt-5 font-serif text-xl font-medium">Size Chart:</h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-sm tabular-nums">
          <thead>
            <tr>
              <th className="border border-rule px-3 py-2 font-normal text-ink/75">(in cm)</th>
              {sizes.map((s) => <th key={s} className="border border-rule px-3 py-2 font-medium">{s}</th>)}
            </tr>
          </thead>
          <tbody>
            {set.fields.map((f) => (
              <tr key={f.key}>
                <td className="border border-rule px-3 py-1.5 text-left">{f.label}</td>
                {sizes.map((s) => <td key={s} className="border border-rule px-3 py-1.5">{set.sizeChart[s][f.key]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
