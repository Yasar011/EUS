import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';

/** How long the iPad may sit untouched before the brand film plays. */
export const IDLE_ON_LOGIN_MS = 5_000;
/** Signed in: the same 5 seconds. Nothing is lost or signed out; one touch returns to the same place. */
export const IDLE_SIGNED_IN_MS = 5_000;

/** Never cover a text field someone is typing in (the iPad keyboard is up). */
const typing = () => {
  if (document.body.dataset.noIdle) return true; // e.g. a tech pack is open for reading
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'file', 'submit'].includes((el as HTMLInputElement).type)) || el.isContentEditable);
};

const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll', 'input'] as const;

/** True once nothing has happened for `ms`. Call `reset` after the film is dismissed. */
export function useIdle(ms: number, enabled: boolean) {
  const [idle, setIdle] = useState(false);
  const timer = useRef<number>();
  useEffect(() => {
    if (!enabled) { window.clearTimeout(timer.current); return; }
    const arm = (): void => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => (typing() ? arm() : setIdle(true)), ms); };
    const onActivity = () => { if (!document.hidden) arm(); };
    arm();
    ACTIVITY.forEach((e) => window.addEventListener(e, onActivity, { capture: true, passive: true }));
    return () => {
      window.clearTimeout(timer.current);
      ACTIVITY.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
    };
  }, [ms, enabled]);
  const reset = useCallback(() => setIdle(false), []);
  return [idle, reset] as const;
}

/** The Eudaemon film, full screen and silent. One touch returns to exactly where the iPad was. */
export function IntroFilm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!open) return;
    const v = video.current;
    if (v) { v.currentTime = 0; v.play().catch(() => { /* autoplay blocked: the poster still shows */ }); }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { e.preventDefault(); onClose(); };
    window.addEventListener('keydown', key, { capture: true });
    return () => window.removeEventListener('keydown', key, { capture: true });
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="intro"
          className="fixed inset-0 z-[100] cursor-pointer bg-black"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}
          // Close on click (not pointerdown) so the same touch never lands on the page underneath.
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          role="dialog" aria-label="Eudaemon film. Touch anywhere to continue." data-testid="intro"
        >
          <video ref={video} poster="intro/eos-intro.jpg" muted loop playsInline autoPlay preload="auto"
            className="absolute inset-0 h-full w-full object-cover" data-testid="intro-video">
            <source src="intro/eos-intro.mp4" type="video/mp4" />
            <source src="intro/eos-intro.webm" type="video/webm" />
          </video>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/45 to-transparent px-6 pb-10 pt-24 text-center text-white">
            <div className="font-serif text-[22px] italic">Touch to begin</div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
