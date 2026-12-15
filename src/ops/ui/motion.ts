// Dashboard motion with GSAP: cards rise in, bars grow from their baseline and
// numbers count up. Nothing moves for people who ask for reduced motion.
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import type { RefObject } from 'react';

gsap.registerPlugin(useGSAP);

export function useDashMotion(scope: RefObject<HTMLElement | null>, key: unknown = null) {
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('[data-anim=card]', { y: 14, autoAlpha: 0, duration: 0.5, ease: 'power2.out', stagger: 0.035, clearProps: 'transform,opacity,visibility' });
      gsap.from('[data-anim=bar]', { scaleY: 0, transformOrigin: '50% 100%', duration: 0.7, ease: 'power3.out', stagger: 0.012, delay: 0.15, clearProps: 'transform' });
      gsap.from('[data-anim=hbar]', { scaleX: 0, transformOrigin: '0% 50%', duration: 0.7, ease: 'power3.out', stagger: 0.04, delay: 0.15, clearProps: 'transform' });
      gsap.from('[data-anim=line]', { strokeDashoffset: (_i: number, el: SVGPathElement) => el.getTotalLength?.() ?? 0, strokeDasharray: (_i: number, el: SVGPathElement) => el.getTotalLength?.() ?? 0, duration: 1.1, ease: 'power2.inOut', delay: 0.2, clearProps: 'strokeDasharray,strokeDashoffset' });
      gsap.from('[data-anim=area]', { autoAlpha: 0, duration: 0.8, delay: 0.6, clearProps: 'opacity,visibility' });
      gsap.from('[data-anim=arc]', { autoAlpha: 0, scale: 0.85, transformOrigin: '50% 50%', duration: 0.6, ease: 'back.out(1.6)', stagger: 0.08, delay: 0.2, clearProps: 'transform,opacity,visibility' });
      // Count numbers up to their value, keeping the printed format (₹, %, commas).
      gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
        const final = el.textContent ?? '';
        const m = /-?[\d,]+(\.\d+)?/.exec(final);
        if (!m) return;
        const target = Number(m[0].replace(/,/g, ''));
        if (!isFinite(target) || target === 0) return;
        const decimals = m[1] ? m[1].length - 1 : 0;
        const fmt = (n: number) => final.replace(m[0], decimals ? n.toFixed(decimals) : Math.round(n).toLocaleString('en-IN'));
        const o = { n: 0 };
        gsap.to(o, { n: target, duration: 0.9, ease: 'power2.out', onUpdate: () => { el.textContent = fmt(o.n); }, onComplete: () => { el.textContent = final; } });
      });
    });
    return () => mm.revert();
  }, { scope, dependencies: [key] });
}
