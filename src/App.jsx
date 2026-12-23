import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { scrollToTop } from './lib/scroller.js';
import { useSettings, useSyncStatus, clearSample } from './store.js';
import { Icon, Toaster } from './components/ui.jsx';
import { WeatherTop } from './components/Weather.jsx';
import Notices from './components/Notices.jsx';
import { useCalendarSync } from './lib/calendar.js';
import { useCanvasSync } from './lib/canvas.js';
import { useTheme, useHeartIcon } from './lib/theme.js';
import CaptureSheet from './components/CaptureSheet.jsx';
import { useLevelUp } from './components/LevelBadge.jsx';
import CoinBadge from './components/Coins.jsx';
import { useCoinsSetup } from './lib/coins.js';
import { toast } from './lib/toast.js';
import { usePushKeepAlive } from './lib/push.js';
import { useSwipe } from './lib/swipe.js';
import { useRecurring } from './lib/recurring.js';
import { useCanvasTasks } from './lib/canvasStack.js';
import { useShootTasks } from './lib/shootStack.js';
import './lib/fit.js'; // reads workouts finished in fit+ after each sync
import { DeepPill } from './components/DeepWork.jsx';
import DeepReview from './components/DeepReview.jsx';
import { useDeep, useWakeLock } from './lib/deep.js';
import PlanView from './views/PlanView.jsx';
import StackView from './views/StackView.jsx';
import HabitsView from './views/HabitsView.jsx';
import BodyView from './views/BodyView.jsx';
import MoneyView from './views/MoneyView.jsx';
import ListsView from './views/ListsView.jsx';
import { resumeBankSignIn } from './lib/finance.js';

// Sheets opened now and then load separately, so the first screen comes up faster. They're
// fetched in the background right after start-up, so they open instantly (and work offline).
const loadSettings = () => import('./components/SettingsSheet.jsx');
const loadShutdown = () => import('./components/ShutdownSheet.jsx');
const SettingsSheet = lazy(loadSettings);
const ShutdownSheet = lazy(loadShutdown);
const prefetchSheets = () => [loadSettings, loadShutdown].forEach((load) => load().catch(() => {}));

const TABS = [
  { id: 'plan', label: 'Plan', View: PlanView },
  { id: 'stack', label: 'Stack', View: StackView },
  { id: 'lists', label: 'Lists', View: ListsView },
  { id: 'habits', label: 'Self', View: HabitsView },
  { id: 'body', label: 'Body', View: BodyView },
  { id: 'money', label: 'Money', View: MoneyView },
];

const tabFromHash = () => {
  const h = window.location.hash.slice(1);
  if (h === 'journal' || h === 'watch') return 'habits'; // the journal and watch list live on the Self tab
  return TABS.some((t) => t.id === h) ? h : 'plan';
};

export default function App() {
  const [tab, setTab] = useState(tabFromHash);
  const tabRef = useRef(tab);
  const [enter, setEnter] = useState(0); // which side the new tab slides in from
  const pager = useRef(null);
  const [capture, setCapture] = useState(false);
  const [settings, setSettings] = useState(false);
  const settingsData = useSettings();
  const { sample } = settingsData;
  // The shutdown opens from a link (#shutdown), e.g. a notification or a notice.
  const [ritual, setRitual] = useState(() => (window.location.hash === '#shutdown' ? 'shutdown' : null));
  const sync = useSyncStatus();
  useCalendarSync();
  useCanvasSync();
  useCanvasTasks();
  useShootTasks();

  // Coming back from a bank's own sign-in page (Capital One and others): finish connecting it.
  useEffect(() => {
    const p = resumeBankSignIn();
    if (!p) return;
    setTab('money');
    tabRef.current = 'money';
    p.then((name) => name && toast(`${name} connected`)).catch((e) => toast(e.message));
  }, []);
  usePushKeepAlive(!!sync.email);
  useEffect(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    idle(prefetchSheets);
  }, []);
  useRecurring();
  useCoinsSetup();

  useTheme();
  // Deep work changes the look of the whole app, and keeps the screen awake for the clock.
  const deep = !!useDeep();
  useEffect(() => {
    document.body.classList.toggle('deep-on', deep);
    return () => document.body.classList.remove('deep-on');
  }, [deep]);
  useWakeLock(deep);
  useHeartIcon();
  useLevelUp();

  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === '#shutdown') {
        setRitual('shutdown');
        return;
      }
      const next = tabFromHash();
      const idx = (id) => TABS.findIndex((t) => t.id === id);
      setEnter(Math.sign(idx(next) - idx(tabRef.current)));
      tabRef.current = next;
      setTab(next);
      scrollToTop();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // For a moment after a page appears, things that are already checked or selected don't replay
  // their check-off animations.
  const [settling, setSettling] = useState(true);
  useEffect(() => {
    setSettling(true);
    const t = setTimeout(() => setSettling(false), 450);
    return () => clearTimeout(t);
  }, [tab]);

  // Switch tabs directly (no waiting on a hashchange round-trip), then record it in the URL.
  const go = (id) => {
    if (id === tab) return scrollToTop(true);
    const idx = (x) => TABS.findIndex((t) => t.id === x);
    setEnter(Math.sign(idx(id) - idx(tabRef.current)));
    tabRef.current = id;
    setTab(id);
    scrollToTop();
    history.pushState(null, '', `#${id}`);
  };

  // Swipe anywhere on a main screen to move between tabs (the calendar swipes days instead).
  const tabIdx = TABS.findIndex((t) => t.id === tab);
  useSwipe(pager, {
    can: (dir) => !!TABS[tabIdx + dir],
    onSwipe: (dir) => TABS[tabIdx + dir] && go(TABS[tabIdx + dir].id),
  });

  const closeRitual = () => {
    setRitual(null);
    if (window.location.hash === '#shutdown') history.replaceState(null, '', `#${tab}`);
  };

  const { View } = TABS.find((t) => t.id === tab);
  const syncLabel = {
    local: 'This device only',
    'signed-out': 'Not signed in',
    syncing: 'Syncing',
    synced: 'Synced',
    offline: 'Offline',
    error: 'Sync problem',
  }[sync.state];

  return (
    <div className={`app${settling ? ' settling' : ''}`}>
      <div className="clock-shade" aria-hidden="true" />
      <div className="scroller">
      <div className="app-col">
      <header className="topbar">
        <WeatherTop />
        <div className="top-right">
          <CoinBadge />
          <button className="sync-btn icon-only" onClick={() => setSettings(true)} aria-label={`Settings. ${syncLabel}`}>
            {['error', 'offline'].includes(sync.state) && <span className={`sync-dot s-${sync.state}`} aria-hidden="true" />}
            <Icon name="settings" />
          </button>
        </div>
      </header>

      {sample && (
        <div className="banner">
          <span>You’re looking at sample data.</span>
          <button className="mini" onClick={clearSample}>Clear it</button>
        </div>
      )}

      <div className="pager app-pager" ref={pager}>
        <main className={`view${enter ? (enter > 0 ? ' enter-next' : ' enter-prev') : ''}`} key={tab}>
          <View />
        </main>
      </div>
      </div>
      </div>

      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)} aria-label={t.label}>
            <Icon name={t.id} size={22} />
            <span className="tab-l">{t.label}</span>
          </button>
        ))}
        <button className="fab" onClick={() => setCapture(true)} aria-label="Capture a task">
          <Icon name="plus" size={26} />
        </button>
      </nav>

      {capture && <CaptureSheet onClose={() => setCapture(false)} />}
      <Suspense fallback={null}>
        {settings && <SettingsSheet onClose={() => setSettings(false)} />}
        {ritual === 'shutdown' && <ShutdownSheet onClose={closeRitual} />}
      </Suspense>
      {deep && tab !== 'plan' && <DeepPill />}
      <DeepReview />
      {tab === 'plan' && !deep && <Notices />}
      <Toaster />
    </div>
  );
}
