import { useEffect, useRef } from 'react';
import { movedBy, project, springTo, tracker } from './spring.js';

// Things that use a drag of their own keep it.
const SKIP = '.grip, .slide-check, .school-swipe, .day-pick, textarea, select, [data-nodrag]';

/**
 * Pull a bottom sheet down to close it. Works when the sheet is scrolled to the top (or the drag
 * starts on its handle); otherwise a downward swipe just scrolls, as you'd expect.
 *   ref      the sheet (also its scroll container)
 *   onClose  called after it slides away
 *   scrim    optional: the backdrop, which fades as you pull
 *   key      optional: change it when the element is swapped for another, to re-attach
 */
export function useDragDismiss(ref, onClose, { scrim, key } = {}) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let g = null;
    let anim = null; // the spring back into place, if it's playing
    let closing = false;

    let base = ''; // the backdrop's own color
    let timer = 0;
    const setScrim = (p) => {
      const s = scrim && scrim.current;
      if (!s) return;
      if (p == null) s.style.backgroundColor = s.style.boxShadow = '';
      else {
        if (!base) base = getComputedStyle(s).backgroundColor;
        s.style.backgroundColor = `color-mix(in srgb, ${base} ${Math.round(100 * (1 - p))}%, transparent)`;
        s.style.boxShadow = 'none';
      }
    };

    const start = (e) => {
      g = null;
      if (closing || e.touches.length !== 1) return;
      const t = e.target;
      if (t instanceof Element && t.closest(SKIP)) return;
      const onHandle = t instanceof Element && !!t.closest('.grab-bar, .sheet-head, .live-top');
      const p = e.touches[0];
      g = { x: p.clientX, y: p.clientY, lock: null, dy: 0, onHandle, h: el.offsetHeight || window.innerHeight, finger: tracker() };
      g.finger.add(p.clientY);
    };

    const move = (e) => {
      if (!g) return;
      const p = e.touches[0];
      const dy = p.clientY - g.y;
      const dx = p.clientX - g.x;
      g.finger.add(p.clientY);
      if (!g.lock) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        const down = dy > 0 && Math.abs(dy) > Math.abs(dx);
        g.lock = down && (g.onHandle || el.scrollTop <= 0) ? 'drag' : 'none';
        if (g.lock === 'drag') {
          // Pick it up from wherever it is, even if it's still sliding in or springing back.
          g.base = Math.max(0, movedBy(el).y) - dy;
          if (anim) anim.cancel();
          anim = null;
          el.style.animation = 'none';
          el.style.transition = 'none';
          // Blur a focused field so the keyboard isn't left floating.
          if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
        }
      }
      if (g.lock !== 'drag') return;
      e.preventDefault();
      g.dy = Math.max(0, g.base + dy);
      el.style.transform = `translateY(${g.dy}px)`;
      setScrim(Math.min(1, g.dy / g.h));
    };

    const end = (e) => {
      const s = g;
      g = null;
      if (!s || s.lock !== 'drag') return;
      const v = s.finger.speed();
      // Goes by where the flick is headed, so a short quick one closes and pushing back up doesn't.
      const go = e.type !== 'touchcancel' && project(s.dy, v) > Math.min(140, s.h * 0.28);
      if (go) {
        closing = true;
        const { ms } = springTo(el, { from: s.dy, to: s.h + 60, speed: v, response: 0.34 });
        const sc = scrim && scrim.current;
        if (sc) sc.style.transition = 'background-color 0.2s ease-out';
        setScrim(1);
        timer = setTimeout(() => close.current(), Math.min(ms, 240));
      } else {
        anim = springTo(el, { from: s.dy, to: 0, speed: v }).anim;
        setScrim(null);
      }
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [ref, scrim, key]);
}
