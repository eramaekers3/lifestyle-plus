import { useEffect, useState } from 'react';
import StackView from './StackView.jsx';
import ListsView from './ListsView.jsx';
import WatchView from './WatchView.jsx';

const PAGES = [
  { id: 'stack', label: 'Stack', View: StackView },
  { id: 'lists', label: 'Lists', View: ListsView },
  { id: 'watch', label: 'Watch', View: WatchView },
];
// Which page this tab was last on, so it comes back to the same one (this device only).
const KEY = 'lifestyleplus.tasksPage';
const isPage = (p) => PAGES.some((x) => x.id === p);
const fromHash = () => {
  const h = window.location.hash.slice(1);
  return isPage(h) ? h : null;
};
const lastPage = () => {
  try {
    const p = localStorage.getItem(KEY);
    return isPage(p) ? p : 'stack';
  } catch {
    return 'stack';
  }
};

/** The Tasks tab: your stack, lists, and what you're watching. #stack, #lists and #watch open straight to one. */
export default function TasksView() {
  const [page, setPage] = useState(() => fromHash() || lastPage());
  const [enter, setEnter] = useState(0);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, page);
    } catch {
      /* storage unavailable */
    }
  }, [page]);
  useEffect(() => {
    const onHash = () => {
      const p = fromHash();
      if (p) setPage(p);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (p) => {
    if (p === page) return;
    const at = (id) => PAGES.findIndex((x) => x.id === id);
    setEnter(Math.sign(at(p) - at(page)));
    setPage(p);
    history.replaceState(null, '', `#${p}`);
  };
  const { View } = PAGES.find((p) => p.id === page);
  return (
    <>
      <div className="plan-bar">
        <div className="seg" role="group" aria-label="Stack, lists or watch list">
          {PAGES.map((p) => <button key={p.id} aria-pressed={page === p.id} onClick={() => go(p.id)}>{p.label}</button>)}
        </div>
      </div>
      <div className={`subview${enter ? (enter > 0 ? ' enter-next' : ' enter-prev') : ''}`} key={page}><View /></div>
    </>
  );
}
