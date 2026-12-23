import { useEffect, useRef } from 'react';
import { movedBy, project, reducedMotion, rubberband, springTo, tracker } from './spring.js';

// Things that already use a sideways drag (or need the finger for themselves) keep it.
const SKIP = [
  'input', 'textarea', 'select', '[contenteditable]',
  '.school-swipe', '.slide-check', '.grip', '.heat-wrap', '.ex-chips', '.tablebox', '.mus-filter', '.pk-picked',
  '[data-noswipe]',
].join(',');

/** Is the finger on a row that scrolls sideways by itself? Then the row gets the drag, not the page. */
function inSidewaysRow(t, root) {
  for (let el = t; el && el !== root; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * Swipe sideways to page. The page follows the finger; when you let go, it and the next page carry
 * on together from right there, at the speed the finger was going (the caller re-keys the page).
 *
 *   ref      element that listens for the swipe; its first child is what moves
 *   onSwipe  (dir) => void — dir is 1 for next (swiped left), -1 for previous
 *   can      (dir) => bool — false makes that edge feel rubbery and not page
 *   only     optional selector: the swipe must start inside one of these
 *   claim    true for an inner swipe area, so an outer one (tabs) leaves the gesture alone
 */
export function useSwipe(ref, { onSwipe, can = () => true, only, claim = false }) {
  const opts = useRef({});
  opts.current = { onSwipe, can, only, claim };

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let g = null;
    let anim = null; // the page still settling from the last swipe
    let old = null; // a copy of the page that's leaving
    const dropOld = () => {
      if (old) old.remove();
      old = null;
    };

    const target = () => root.firstElementChild;

    const start = (e) => {
      g = null;
      if (e.touches.length !== 1 || e.__swipeTaken) return;
      const t = e.target;
      if (!(t instanceof Element) || t.closest(SKIP) || inSidewaysRow(t, root)) return;
      const { only, claim } = opts.current;
      if (only && !t.closest(only)) return;
      if (claim) e.__swipeTaken = true;
      const p = e.touches[0];
      g = { x: p.clientX, y: p.clientY, lock: null, dx: 0, moved: 0, el: target(), w: root.offsetWidth || window.innerWidth, finger: tracker() };
      g.finger.add(p.clientX);
    };

    const move = (e) => {
      if (!g || !g.el) return;
      const p = e.touches[0];
      const dx = p.clientX - g.x;
      const dy = p.clientY - g.y;
      g.finger.add(p.clientX);
      if (!g.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        g.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
        if (g.lock === 'x') {
          // Pick the page up from wherever it is, even if it's still sliding.
          g.base = movedBy(g.el).x - dx;
          if (anim) anim.cancel();
          anim = null;
          dropOld();
          g.el.dataset.swiped = ''; // no entrance animation from here on
          g.el.style.transition = 'none';
          g.el.style.willChange = 'transform';
        }
      }
      if (g.lock !== 'x') return;
      e.preventDefault(); // we own this drag now: no vertical scroll underneath
      const x = g.base + dx;
      g.dx = opts.current.can(x < 0 ? 1 : -1) ? x : rubberband(x, g.w);
      g.moved = dx;
      g.el.style.transform = `translateX(${g.dx}px)`;
    };

    const end = (e) => {
      const s = g;
      g = null;
      if (!s || s.lock !== 'x' || !s.el) return;
      const el = s.el;
      const v = s.finger.speed();
      // Goes by where this finger was headed: a quick flick pages (even while the last page is still
      // sliding in), and swiping back before letting go cancels.
      const headed = project(s.moved, v);
      const dir = headed < 0 ? 1 : -1;
      const ok = opts.current.can(dir);
      const go = e.type !== 'touchcancel' && ok && Math.abs(s.moved) > 16 && s.moved * headed > 0 && Math.abs(headed) > s.w * 0.3;

      // The tap that ends a swipe shouldn't also open whatever was under the finger.
      const swallow = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      root.addEventListener('click', swallow, true);
      setTimeout(() => root.removeEventListener('click', swallow, true), 350);

      if (!go) {
        anim = springTo(el, { axis: 'x', from: s.dx, to: 0, speed: ok ? v : 0 }).anim;
        el.style.willChange = '';
        return;
      }
      // Keep a copy of this page to slide off, then switch right away. The new page is moved into
      // place before the next frame is drawn, one page-width behind the old one.
      const still = reducedMotion();
      const box = root.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const copy = still ? null : el.cloneNode(true);
      opts.current.onSwipe(dir);
      requestAnimationFrame(() => {
        const next = target();
        if (!next || next === el) {
          el.style.transition = el.style.transform = el.style.willChange = '';
          return;
        }
        next.dataset.swiped = '';
        if (still) return;
        // Switching may have scrolled to the top; keep the copy where it was on screen.
        const moved = box.top - root.getBoundingClientRect().top;
        copy.setAttribute('aria-hidden', 'true');
        copy.inert = true;
        copy.classList.add('page-ghost');
        copy.style.top = `${r.top - box.top + moved}px`;
        copy.style.width = `${r.width}px`;
        root.appendChild(copy);
        dropOld();
        old = copy;
        const gap = s.w + 28;
        springTo(copy, { axis: 'x', from: s.dx, to: -dir * gap, speed: v });
        const { anim: a, ms } = springTo(next, { axis: 'x', from: s.dx + dir * gap, to: 0, speed: v });
        anim = a;
        setTimeout(() => old === copy && dropOld(), ms);
      });
    };

    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', end);
    return () => {
      dropOld();
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', end);
    };
  }, [ref]);
}
