// The page scrolls inside .scroller, not the window, and the window is held still.
//
// iPhone keeps position: fixed things on a layer of its own, and moves that layer when the window
// scrolls or the keyboard opens. Sometimes it never puts it back, which left the menu floating in
// the middle of the screen. See "Pinned to the screen" in styles.css.

export const scroller = () => document.querySelector('.scroller') || document.scrollingElement;

export function scrollToTop(smooth = false) {
  const el = scroller();
  if (el) el.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
}

/** Scroll whatever `from` sits in: the open sheet, or else the page. */
export function scrollByY(dy, from) {
  const el = (from && from.closest('.sheet-body, .sheet')) || scroller();
  if (el) el.scrollTop += dy;
}
