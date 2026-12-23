// Finger-driven motion: how fast a finger is moving *right now*, where a flick is headed, and a
// spring that carries on at the finger's speed. Used by sheets, page swipes and row swipes.

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tracks a finger along one axis. speed() is px per ms over the last moment, not the whole drag. */
export function tracker() {
  let pts = [];
  return {
    add(pos, t = performance.now()) {
      pts.push([pos, t]);
      while (pts.length > 2 && t - pts[0][1] > 90) pts.shift();
    },
    speed(now = performance.now()) {
      if (pts.length < 2) return 0;
      const [p0, t0] = pts[0];
      const [p1, t1] = pts[pts.length - 1];
      if (now - t1 > 80) return 0; // the finger stopped before letting go
      return (p1 - p0) / Math.max(8, t1 - t0);
    },
  };
}

/** Where something let go at `pos` would drift to, given its speed (px per ms). */
export const project = (pos, speed) => pos + speed * 200;

/** Pulling past an edge: follows less and less the further you go. */
export const rubberband = (over, size) => (over * size * 0.55) / (size + 0.55 * Math.abs(over));

/** How far an element is moved right now, even partway through an animation. */
export function movedBy(el) {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42 };
}

/**
 * Springs an element from one offset to another, starting at `speed` (px per ms), without bounce.
 * Ends with no transform when `to` is 0. Returns { anim, ms }; anim is null if there was nothing to play.
 */
export function springTo(el, { axis = 'y', from, to, speed = 0, response = 0.36, fade = null }) {
  const at = (v) => (axis === 'x' ? `translateX(${v}px)` : `translateY(${v}px)`);
  el.style.transition = 'none';
  el.style.transform = to === 0 ? '' : at(to);
  if (reducedMotion() || !el.animate || Math.abs(from - to) < 0.5) return { anim: null, ms: 0 };
  const w = (2 * Math.PI) / (response * 1000);
  const d = from - to;
  // Never carry so much speed that it shoots past the target.
  let v = speed;
  if (d > 0) v = Math.max(v, -w * d);
  else v = Math.min(v, -w * d);
  const frames = [];
  let ms = 0;
  for (; ms < 900; ms += 16) {
    const x = (d + (v + w * d) * ms) * Math.exp(-w * ms);
    frames.push({ transform: at(to + x), ...(fade ? { opacity: fade(to + x) } : null) });
    if (ms > 60 && Math.abs(x) < 0.4) break;
  }
  frames.push({ transform: at(to), ...(fade ? { opacity: fade(to) } : null) });
  ms += 16;
  return { anim: el.animate(frames, { duration: ms, easing: 'linear' }), ms };
}
