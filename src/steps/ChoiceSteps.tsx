import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { ButtonChip, ChoiceCard, StepHeading, StockBadge, Swatch, cx } from '../components/ui';
import { catalogue, settings } from '../data/catalogue';
import { en } from '../i18n/en';
import { checkOption } from '../logic/compatibility';
import { formatAddon, formatINR } from '../logic/pricing';
import { buttonsNeeded, fabricLevel, fabricNeeded, fitKeyOf, similarInStock, trimLevel } from '../logic/stock';
import { weaveDataUrl } from '../preview/textures';
import { useInventory } from '../store/inventory';
import { useStudio } from '../store/studio';
import type { Colour } from '../types';

export function GarmentStep() {
  const { selection, setGarment } = useStudio();
  const [title, sub] = en.titles.garment;
  const soon = ['Kurta', 'Bandhgala'];
  return (
    <>
      <StepHeading title={title} subtitle={sub} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        {catalogue.garmentTypes.map((g) => (
          <ChoiceCard key={g.id} testId={`garment-${g.id}`} selected={selection.garmentTypeId === g.id} onClick={() => setGarment(g.id)} className="overflow-hidden">
            <div className="aspect-[4/5] bg-studio">
              <img src={g.image} alt="" className="h-full w-full object-cover" loading="lazy" />
            </div>
            <div className="p-4">
              <div className="font-serif text-2xl">{g.name}</div>
              <div className="text-sm text-ink/75">{g.tagline}</div>
            </div>
          </ChoiceCard>
        ))}
        {soon.map((name) => (
          <ChoiceCard key={name} disabled className="grid min-h-[140px] place-items-center p-4">
            <div className="text-center">
              <div className="font-serif text-2xl">{name}</div>
              <div className="text-xs font-medium tracking-widest text-ink/60">{en.comingSoon}</div>
            </div>
          </ChoiceCard>
        ))}
      </div>
    </>
  );
}

export function StyleStep() {
  const { selection, setStyle } = useStudio();
  const [title, sub] = en.titles.style;
  const styles = catalogue.styles.filter((s) => s.active && s.garmentTypeId === selection.garmentTypeId);
  return (
    <>
      <StepHeading title={title} subtitle={sub} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        {styles.map((s) => (
          <ChoiceCard key={s.id} testId={`style-${s.id}`} selected={selection.styleId === s.id} onClick={() => setStyle(s.id)} className="overflow-hidden">
            <div className="relative aspect-[4/5] bg-studio">
              <img src={s.image} alt="" className="h-full w-full object-cover" loading="lazy" />
              {s.popular && (
                <span className="absolute left-3 top-3 bg-cream/90 px-3 py-0.5 font-serif text-[15px] italic text-ink">
                  {en.popular}
                </span>
              )}
            </div>
            <div className="p-4">
              <div className="font-serif text-xl leading-snug">{s.name}</div>
              <p className="mt-1 line-clamp-3 text-[13px] leading-snug text-ink/75">{s.description}</p>
              <div className="mt-2 text-sm font-medium">from {formatINR(s.basePrice)}</div>
            </div>
          </ChoiceCard>
        ))}
      </div>
    </>
  );
}

export function FabricStep() {
  const { selection, setFabric } = useStudio();
  const stock = useInventory((s) => s.fabric);
  const [title, sub] = en.titles.fabric;
  const g = selection.garmentTypeId!;
  const need = fabricNeeded(settings, selection, fitKeyOf(catalogue, selection));
  const fabrics = catalogue.fabrics.filter((f) => f.active && f.garmentTypes.includes(g));
  return (
    <>
      <StepHeading title={title} subtitle={sub} />
      <div className="grid gap-3 sm:grid-cols-2">
        {fabrics.map((f) => {
          const cols = catalogue.colours.filter((c) => c.fabricId === f.id && c.active);
          const inStock = cols.filter((c) => fabricLevel(stock[c.id], need) !== 'out').length;
          return (
            <ChoiceCard key={f.id} testId={`fabric-${f.id}`} selected={selection.fabricId === f.id} onClick={() => setFabric(f.id)} className="p-4">
              <div className="flex items-center gap-4">
                <Swatch hex={cols[0]?.hex ?? '#eee'} weave={weaveDataUrl(f.textureKey)} size={64} />
                <div className="min-w-0 pr-8">
                  <div className="font-serif text-xl">{f.name}</div>
                  <div className="text-xs text-ink/60">{f.composition}, {f.gsm} gsm</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {f.tags.map((t) => <span key={t} className="text-xs text-ink/75 after:content-[','] last:after:content-none">{t}</span>)}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="text-ink/75">{inStock} of {cols.length} colours in stock</span>
                <span className="font-medium">{formatAddon(f.priceAddon[g] ?? 0)}</span>
              </div>
            </ChoiceCard>
          );
        })}
      </div>
    </>
  );
}

export function ColourStep() {
  const { selection, setColour } = useStudio();
  const stock = useInventory((s) => s.fabric);
  const [title, sub] = en.titles.colour;
  const [outPick, setOutPick] = useState<Colour | null>(null);
  const fabric = catalogue.fabrics.find((f) => f.id === selection.fabricId)!;
  const need = fabricNeeded(settings, selection, fitKeyOf(catalogue, selection));
  const colours = catalogue.colours.filter((c) => c.fabricId === fabric.id && c.active);
  const allowedFabrics = catalogue.fabrics.filter((f) => f.active && f.garmentTypes.includes(selection.garmentTypeId!)).map((f) => f.id);
  const weave = weaveDataUrl(fabric.textureKey);
  const suggestions = outPick ? similarInStock(catalogue, outPick, allowedFabrics, stock, need) : [];

  return (
    <>
      <StepHeading title={title} subtitle={`${fabric.name}. ${sub}`} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {colours.map((c) => {
          const st = stock[c.id];
          const level = fabricLevel(st, need);
          const out = level === 'out';
          return (
            <ChoiceCard
              key={c.id}
              testId={`colour-${c.id}`}
              selected={selection.colourId === c.id}
              onClick={() => (out ? setOutPick(c) : (setOutPick(null), setColour(c.id)))}
              className={cx('p-3', out && 'opacity-60')}
            >
              <div className={cx('flex flex-col items-center gap-2 py-1 text-center', out && 'grayscale')}>
                <Swatch hex={c.hex} weave={weave} size={64} />
                <div className="text-sm font-medium leading-tight">{c.name}</div>
              </div>
              <div className="mt-2 flex flex-col items-center gap-1">
                <StockBadge level={level} />
                {/* Metres are for staff; customers only see the badge. */}
                <span className="staff-only text-[11px] text-ink/60">{st ? en.metresLeft(st.availableM) : '—'}</span>
              </div>
            </ChoiceCard>
          );
        })}
      </div>

      <AnimatePresence>
        {outPick && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="mt-5 border-l-4 border-sand bg-paper p-4"
            role="status"
            data-testid="out-of-stock-panel"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium">{en.outOfStockTitle(outPick.name)}</div>
                <div className="text-sm text-ink/75">{en.similar}</div>
              </div>
              <button className="h-10 w-10 rounded-tag text-xl text-ink/60 hover:bg-paper" onClick={() => setOutPick(null)} aria-label="Close">×</button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {suggestions.map((c) => {
                const f = catalogue.fabrics.find((x) => x.id === c.fabricId)!;
                return (
                  <ChoiceCard key={c.id} testId={`suggest-${c.id}`} onClick={() => { setColour(c.id, c.fabricId); setOutPick(null); }} className="p-3">
                    <div className="flex flex-col items-center gap-2 text-center">
                      <Swatch hex={c.hex} weave={weaveDataUrl(f.textureKey)} size={48} />
                      <div className="text-sm font-medium leading-tight">{c.name}</div>
                      {f.id !== fabric.id && <div className="text-[11px] text-ink/60">{en.otherFabric(f.name)}</div>}
                    </div>
                  </ChoiceCard>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

const THREADS: [string, string][] = [['Navy', '#1f2a44'], ['White', '#f5f2ea'], ['Gold', '#b08d57'], ['Burgundy', '#6e2633'], ['Black', '#222222']];

export function OptionStep({ stepKey }: { stepKey: string }) {
  const { selection, setOption, setMonogram } = useStudio();
  const inv = useInventory();
  const g = selection.garmentTypeId!;
  const gt = catalogue.garmentTypes.find((x) => x.id === g)!;
  const label = gt.steps.find((s) => s.key === stepKey)?.label ?? stepKey;
  const groups = catalogue.optionGroups.filter((x) => x.garmentTypeId === g && x.step === stepKey).sort((a, b) => a.order - b.order);
  const buttons = buttonsNeeded(catalogue, selection);
  const mono = selection.monogram;

  return (
    <>
      <StepHeading title={label} subtitle="Tap to choose. Greyed options don’t go with your other choices." />
      <div className="space-y-7">
        {groups.map((grp) => {
          const opts = catalogue.options.filter((o) => o.groupId === grp.id && o.active);
          return (
            <section key={grp.id}>
              <h2 className="mb-2.5 text-sm font-medium text-ink">{grp.label}</h2>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                {opts.map((o) => {
                  const v = checkOption(catalogue, selection, o.id);
                  let reason = v.ok ? undefined : v.reason;
                  let level;
                  if (o.trimId) {
                    // Buttons: stock for the count this garment needs with this button choice.
                    const t = inv.trims[o.trimId];
                    level = trimLevel(t, buttons);
                    if (level === 'out' && !reason) reason = `${en.stockLevel.out}, needs ${buttons}`;
                  }
                  if (o.fitKey && selection.colourId) {
                    const need = fabricNeeded(settings, selection, o.fitKey);
                    if (fabricLevel(inv.fabric[selection.colourId], need) === 'out' && !reason) reason = `Not enough fabric (${en.needs(need)})`;
                  }
                  return (
                    <ChoiceCard
                      key={o.id}
                      testId={`option-${o.id}`}
                      selected={selection.options[grp.key] === o.id}
                      disabled={!!reason}
                      reason={reason}
                      onClick={() => setOption(grp.key, o.id)}
                      className="px-4 py-3"
                    >
                      <div className="flex items-center gap-3 pr-8">
                        {o.swatch && <ButtonChip hex={o.swatch} />}
                        <div className="min-w-0">
                          <div className="font-medium leading-tight">{o.name}</div>
                          {o.description && <div className="mt-0.5 text-[12.5px] leading-snug text-ink/75">{o.description}</div>}
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="font-medium text-ink/85">{formatAddon(o.priceAddon)}</span>
                        {level && <StockBadge level={level} extra={o.trimId ? en.buttonsLeft(inv.trims[o.trimId]?.available ?? 0) : undefined} />}
                      </div>
                    </ChoiceCard>
                  );
                })}
              </div>
            </section>
          );
        })}

        {g === 'shirt' && stepKey === 'details' && (
          <section>
            <h2 className="mb-2.5 text-sm font-medium text-ink">
              {en.monogram} <span className="font-normal text-ink/60">+{formatINR(settings.monogramPrice)}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-4 rounded-tag border border-rule bg-paper p-4">
              <input
                data-testid="monogram-input"
                value={mono?.text ?? ''}
                maxLength={3}
                placeholder="ABC"
                aria-label={en.monogramHint}
                onChange={(e) => setMonogram({ text: e.target.value.replace(/[^a-zA-Z.&]/g, '').toUpperCase(), thread: mono?.thread ?? THREADS[0][1] })}
                className="h-14 w-28 rounded-tag border border-rule text-center font-serif text-2xl italic tracking-widest outline-none focus:border-ink"
              />
              <div className="flex items-center gap-2" role="radiogroup" aria-label={en.thread}>
                {THREADS.map(([name, hex]) => (
                  <button
                    key={hex}
                    type="button"
                    role="radio"
                    aria-checked={(mono?.thread ?? THREADS[0][1]) === hex}
                    aria-label={name}
                    title={name}
                    onClick={() => setMonogram({ text: mono?.text ?? '', thread: hex })}
                    className={cx('h-11 w-11 rounded-full ring-1 ring-black/15', (mono?.thread ?? THREADS[0][1]) === hex && 'ring-2 ring-ink ring-offset-2')}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <span className="text-xs text-ink/60">{en.monogramHint}</span>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
