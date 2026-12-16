import { useState } from 'react';
import { saveSettings, useSettings } from '../store.js';
import { Icon, Sheet } from './ui.jsx';
import SortableList from './SortableList.jsx';

/**
 * A page's cards in your own order. Each can fold down to its header line, be hidden, and (for the
 * ones that fit) sit at half width next to another half card.
 *   page:  'body', 'stack', 'day', 'week' — where the layout is saved (in settings, so it syncs)
 *   cards: [{ id, title, node, half, off }] in the default order (see lib/homeCards.js for half and off).
 *          A node can be null (that card has nothing to show), or a function given true at half width.
 */
export default function CardStack({ page, cards }) {
  const { ordered, isHidden, isHalf, folded, toggleFold } = useLayout(page, cards);
  const [arranging, setArranging] = useState(false);

  const shown = ordered
    .filter((c) => !isHidden(c))
    .map((c) => ({ ...c, half: isHalf(c) }))
    .map((c) => ({ ...c, node: typeof c.node === 'function' ? c.node(c.half) : c.node }))
    .filter((c) => c.node);
  // Half cards pair up left to right; one left without a partner fills the row.
  for (let i = 0; i < shown.length; i++) {
    if (!shown[i].half) continue;
    if (shown[i + 1] && shown[i + 1].half) i++;
    else shown[i].alone = true;
  }

  return (
    <>
      <div className="card-grid">
        {shown.map((c) =>
          c.half ? (
            <div key={c.id} className={`fold half-w${c.alone ? ' alone' : ''}`}>{c.node}</div>
          ) : (
            <Fold key={c.id} title={c.title} folded={folded.has(c.id)} onToggle={() => toggleFold(c.id)}>
              {c.node}
            </Fold>
          )
        )}
      </div>
      <button className="link-btn arrange-btn" onClick={() => setArranging(true)}>
        <Icon name="grip" size={16} /> Arrange this page
      </button>
      {arranging && (
        <Sheet title="Arrange" onClose={() => setArranging(false)}>
          <p className="sheet-sub">Drag to reorder. Turn off the cards you don’t use; they keep their data.</p>
          <ArrangeList page={page} cards={cards} />
          <div className="btn-row">
            <button className="btn" onClick={() => setArranging(false)}>Done</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Where a page's cards go, and the ways to change that. */
function useLayout(page, cards) {
  const { layout = {}, look } = useSettings();
  const mine = layout[page] || {};
  const folded = new Set(mine.folded || []);
  const save = (changes) => saveSettings({ layout: { ...layout, [page]: { ...mine, ...changes } } });
  return {
    ordered: orderCards(cards, mine.order),
    folded,
    isHidden: (c) => (mine.hidden && c.id in mine.hidden ? mine.hidden[c.id] : !!c.off || (look === 'classic' && !!c.offInClassic)),
    isHalf: (c) => !!c.half && (mine.half && c.id in mine.half ? mine.half[c.id] : c.half === 'on'),
    toggleFold: (id) => {
      const next = new Set(folded);
      next.has(id) ? next.delete(id) : next.add(id);
      save({ folded: [...next] });
    },
    setOrder: (list) => save({ order: list.map((c) => c.id) }),
    setHidden: (id, v) => save({ hidden: { ...(mine.hidden || {}), [id]: v } }),
    setHalf: (id, v) => save({ half: { ...(mine.half || {}), [id]: v } }),
    reset: () => save({ order: null, folded: [], hidden: {}, half: {} }),
  };
}

/** The list for arranging a page: drag, half or full width, on or off. */
export function ArrangeList({ page, cards }) {
  const { ordered, isHidden, isHalf, setOrder, setHidden, setHalf, reset } = useLayout(page, cards);
  return (
    <>
      <SortableList items={ordered} onReorder={setOrder} className="rows arrange-list" rowClass={() => 'row'}>
        {(c, grip) => {
          const on = !isHidden(c);
          return (
            <>
              <span className={`row-title${on ? '' : ' muted'}`}>{c.title}</span>
              {c.half && on && (
                <button className="mini" onClick={() => setHalf(c.id, !isHalf(c))} aria-label={`${c.title} width: ${isHalf(c) ? 'half' : 'full'}. Tap to change`}>
                  {isHalf(c) ? 'Half' : 'Full'}
                </button>
              )}
              <Switch on={on} label={`Show ${c.title}`} onChange={(v) => setHidden(c.id, !v)} />
              {grip}
            </>
          );
        }}
      </SortableList>
      <button className="link-btn" onClick={reset}>Put everything back</button>
    </>
  );
}

export function Switch({ on, label, onChange }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

/** Saved order first; cards that are new since then slot in where they'd be by default. */
function orderCards(cards, order) {
  if (!order || !order.length) return cards;
  const known = cards.filter((c) => order.includes(c.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const out = [...known];
  cards.forEach((c, i) => {
    if (order.includes(c.id)) return;
    const prev = cards.slice(0, i).reverse().find((p) => out.some((x) => x.id === p.id));
    const at = prev ? out.findIndex((x) => x.id === prev.id) + 1 : 0;
    out.splice(at, 0, c);
  });
  return out;
}

/** One card that can fold down to its header. Tapping the header (not its buttons) folds or opens it. */
function Fold({ title, folded, onToggle, children }) {
  return (
    <div
      className={`fold${folded ? ' folded' : ''}`}
      onClick={(e) => {
        const t = e.target;
        if (t.closest('.card-head') && !t.closest('button, a, input, select, label')) onToggle();
      }}
    >
      {children}
      <button className="fold-btn" onClick={onToggle} aria-expanded={!folded} aria-label={`${folded ? 'Open' : 'Fold'} ${title}`}>
        <Icon name="down" size={18} />
      </button>
    </div>
  );
}
