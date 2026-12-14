import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { ButtonChip, ChoiceCard, ImageTile, StepHeading, StockBadge, Swatch, cx } from '../components/ui';
import { catalogue, settings } from '../data/catalogue';
import { en } from '../i18n/en';
import { checkOption } from '../logic/compatibility';
import { formatAddon, formatINR } from '../logic/pricing';
import { buttonsNeeded, fabricLevel, fabricNeeded, fitKeyOf, similarInStock, trimLevel } from '../logic/stock';
import { weaveDataUrl } from '../preview/textures';
import { OptionArt, hasOptionArt } from '../preview/Flats';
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
      <div className="grid grid-cols-2 gap-x-2 gap-y-8 md:grid-cols-3 xl:grid-cols-5">
        {catalogue.garmentTypes.map((g) => (
          <ImageTile key={g.id} testId={`garment-${g.id}`} image={g.image} title={g.name} meta={g.tagline} selected={selection.garmentTypeId === g.id} onClick={() => setGarment(g.id)} />
        ))}
        {soon.map((name) => (
          <div key={name} aria-disabled className="block">
            <div className="grid aspect-[4/5] place-items-center bg-[#f4f4f3] text-[12px] tracking-[0.12em] text-ink/40">{en.comingSoon.toUpperCase()}</div>
            <div className="px-1 pt-3 text-[14px] text-ink/45">{name}</div>
          </div>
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
      <div className="grid grid-cols-2 gap-x-2 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
        {styles.map((s) => (
          <ImageTile key={s.id} testId={`style-${s.id}`} image={s.image} title={s.name} meta={`From ${formatINR(s.basePrice)}`}
            note={s.popular ? en.popular : undefined} selected={selection.styleId === s.id} onClick={() => setStyle(s.id)} />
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
      <div className="grid grid-cols-2 gap-x-2 gap-y-6 xl:grid-cols-3">
        {fabrics.map((f) => {
          const cols = catalogue.colours.filter((c) => c.fabricId === f.id && c.active);
          const inStock = cols.filter((c) => fabricLevel(stock[c.id], need) !== 'out').length;
          return (
            <ChoiceCard bare key={f.id} testId={`fabric-${f.id}`} selected={selection.fabricId === f.id} onClick={() => setFabric(f.id)}>
              <div className={cx('aspect-square p-0 outline outline-1 -outline-offset-1 transition-[outline-color] duration-300', selection.fabricId === f.id ? 'outline-ink' : 'outline-transparent')}>
                <Swatch hex={cols[0]?.hex ?? '#eee'} weave={weaveDataUrl(f.textureKey)} size={0} className="!h-full !w-full" />
              </div>
              <div className="px-1 pt-3">
                <div className={cx('text-[14px] text-ink', selection.fabricId === f.id && 'underline decoration-1 underline-offset-[5px]')}>{f.name}</div>
                <div className="mt-0.5 text-[13px] text-ink/70">{f.composition}, {f.gsm} gsm</div>
                <div className="mt-0.5 text-[13px] text-ink/70">{formatAddon(f.priceAddon[g] ?? 0)}<span className="text-ink/45"> · {inStock} of {cols.length} colours</span></div>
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
      <div className="grid grid-cols-3 gap-x-2 gap-y-5 xl:grid-cols-4">
        {colours.map((c) => {
          const st = stock[c.id];
          const level = fabricLevel(st, need);
          const out = level === 'out';
          return (
            <ChoiceCard
              bare
              key={c.id}
              testId={`colour-${c.id}`}
              selected={selection.colourId === c.id}
              onClick={() => (out ? setOutPick(c) : (setOutPick(null), setColour(c.id)))}
            >
              <div className={cx('aspect-square outline outline-1 -outline-offset-1 transition-[outline-color] duration-300', selection.colourId === c.id ? 'outline-ink outline-offset-[3px]' : 'outline-transparent', out && 'opacity-40 grayscale')}>
                <Swatch hex={c.hex} weave={weave} size={0} className="!h-full !w-full" />
              </div>
              <div className="px-1 pt-2.5">
                <div className={cx('text-[14px] leading-tight', out ? 'text-ink/45' : 'text-ink', selection.colourId === c.id && 'underline decoration-1 underline-offset-[5px]')}>{c.name}</div>
                <div className="mt-1"><StockBadge level={level} /></div>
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
            className="mt-8 border-t border-ink pt-5"
            role="status"
            data-testid="out-of-stock-panel"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-serif text-[22px]">{en.outOfStockTitle(outPick.name)}</div>
                <div className="text-sm text-ink/75">{en.similar}</div>
              </div>
              <button className="h-10 w-10 rounded-tag text-xl text-ink/60 hover:bg-paper" onClick={() => setOutPick(null)} aria-label="Close">×</button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {suggestions.map((c) => {
                const f = catalogue.fabrics.find((x) => x.id === c.fabricId)!;
                return (
                  <ChoiceCard bare key={c.id} testId={`suggest-${c.id}`} onClick={() => { setColour(c.id, c.fabricId); setOutPick(null); }}>
                    <div className="flex flex-col gap-2">
                      <Swatch hex={c.hex} weave={weaveDataUrl(f.textureKey)} size={0} className="aspect-square !h-auto !w-full" />
                      <div className="text-[14px] leading-tight">{c.name}</div>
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
      <StepHeading title={label} subtitle="Greyed options don’t go with your other choices." />
      <div className="space-y-9">
        {groups.map((grp) => {
          const opts = catalogue.options.filter((o) => o.groupId === grp.id && o.active);
          return (
            <section key={grp.id}>
              <h2 className="mb-3 text-[12px] uppercase tracking-[0.14em] text-ink/60">{grp.label}</h2>
              <div className="grid grid-cols-2 gap-2">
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
                      className="p-3"
                    >
                      <div className="flex items-start gap-4">
                        {o.swatch
                          ? <span className="grid h-[76px] w-[76px] shrink-0 place-items-center bg-[#f6f6f5]"><ButtonChip hex={o.swatch} size={40} /></span>
                          : hasOptionArt(g, grp.key) && <span className={cx('grid h-[76px] w-[76px] shrink-0 place-items-center overflow-hidden bg-[#f6f6f5]', reason && 'opacity-40')}>
                              <OptionArt sel={selection} groupKey={grp.key} optionId={o.id} name={o.name} className="h-full w-full" />
                            </span>}
                        <div className={cx('min-w-0 flex-1', (o.swatch || hasOptionArt(g, grp.key)) ? 'pt-1' : 'px-1 py-1')}>
                          <div className="text-[15px] leading-tight text-current">{o.name}</div>
                          {o.description && <div className="mt-1 text-[13px] leading-snug text-ink/65">{o.description}</div>}
                          <div className="mt-1.5 text-[13px] text-ink/55">{formatAddon(o.priceAddon)}</div>
                        </div>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] empty:hidden">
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
            <h2 className="mb-3 text-[12px] uppercase tracking-[0.14em] text-ink/60">
              {en.monogram} <span className="font-normal text-ink/60">+{formatINR(settings.monogramPrice)}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-4 border border-rule p-4">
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
