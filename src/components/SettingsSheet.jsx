import { useEffect, useMemo, useRef, useState } from 'react';
import { LOOKS } from '../lib/theme.js';
import CustomizePage from './CustomizeSheet.jsx';
import { getHealthKeyInfo, createHealthKey, deleteHealthKey, useNativeHealth } from '../lib/health.js';
import { isNative } from '../lib/native.js';
import { connectPhoneCalendar, phoneCalendars, showCalendar, usePhoneCalendar } from '../lib/phoneCalendar.js';
import { parseStreaksExport, streaksToRecords } from '../lib/streaksImport.js';
import { list, putMany, recentlyDeleted } from '../store.js';
import { Icon, Sheet } from './ui.jsx';
import { useCategories, addCategory, removeCategory } from '../lib/model.js';
import {
  useSettings, saveSettings, useSyncStatus, sync, signIn, signUp, signOut, clearSample, eraseAll,
} from '../store.js';
import { minToLabel } from '../lib/dates.js';
import { toast } from '../lib/toast.js';
import { addCalendar, removeCalendar, refreshCalendar, useCalendarStatus, setCalendarColor } from '../lib/calendar.js';
import { enablePush, disablePush, sendTestPush, usePushState } from '../lib/push.js';
import { connectCanvas, disconnectCanvas, refreshCanvas, useCanvasStatus, looksLikeCanvasFeed, setCanvasColor, saveCanvasToken, removeCanvasToken, refreshSubmissions } from '../lib/canvas.js';
import { DEFAULT_NOTIFY } from '../../api/_push-core.js';
import { useShootStatus, loadShoots } from '../lib/shootStack.js';
import { settingsVersions, recentChanges, restoreVersion, settingsSummary, kindName, labelOf, exportBackup } from '../lib/history.js';

/**
 * Settings is a short menu; each row opens a page in the same sheet, with Back in the corner.
 * Changing the page moves the sheet back to its top.
 */
export default function SettingsSheet({ onClose }) {
  const s = useSettings();
  const st = useSyncStatus();
  const [page, setPage] = useState(null);
  const top = useRef(null);
  const signedIn = !!st.email;
  const go = (p) => {
    setPage(p);
    const sheet = top.current && top.current.closest('.sheet');
    if (sheet) sheet.scrollTop = 0;
  };

  const n = { ...DEFAULT_NOTIFY, ...(s.notify || {}) };
  const reminders = ['blocks', 'morning', 'school', 'shutdown', 'habits', 'journal'].filter((k) => n[k]).length;
  const PAGES = [
    { id: 'look', icon: 'sun', title: 'Look', note: `${LOOKS.find((l) => l.id === s.look)?.name}, colors, fonts and home cards` },
    { id: 'notifications', icon: 'bell', title: 'Notifications', note: reminders ? `${reminders} reminder${reminders === 1 ? '' : 's'} on` : 'Off' },
    { id: 'connections', icon: 'link', title: 'Connections', note: 'Calendar, Canvas, shoot+, Apple Health, Siri' },
    { id: 'planning', icon: 'plan', title: 'Planning', note: 'Stack size, day hours and task categories' },
    { id: 'backup', icon: 'back', title: 'Backup and data', note: 'History, import and erase' },
  ];
  const here = PAGES.find((p) => p.id === page);

  return (
    <Sheet title={here ? here.title : 'Settings'} onClose={onClose} onBack={here && (() => go(null))}>
      <div ref={top} key={page || 'menu'} className="set-page">
        {!here && (
          <>
            <Account st={st} />
            <ul className="set-menu">
              {PAGES.map((p) => (
                <li key={p.id}>
                  <button onClick={() => go(p.id)}>
                    <Icon name={p.icon} size={21} />
                    <span><b>{p.title}</b><small>{p.note}</small></span>
                    <Icon name="right" size={18} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {page === 'look' && <CustomizePage />}
        {page === 'notifications' && <NotifySection signedIn={signedIn} />}
        {page === 'connections' && (
          <>
            {isNative && <PhoneCalendarSection />}
            <CalendarSection />
            <CanvasSection />
            <ShootSection signedIn={signedIn} />
            {isNative ? <NativeHealthSection signedIn={signedIn} /> : <HealthSection signedIn={signedIn} />}
            <SiriSection signedIn={signedIn} />
          </>
        )}
        {page === 'planning' && <Planning s={s} />}
        {page === 'backup' && (
          <>
            <HistorySection signedIn={signedIn} />
            <StreaksImport />
            <DataSection s={s} />
          </>
        )}
      </div>
    </Sheet>
  );
}

function Account({ st }) {
  return (
    <section className="set-sec">
      {st.state === 'local' ? (
        <p className="muted">
          Sync isn’t set up yet, so everything saves on this device only. Add your Supabase keys to the <code>.env</code> file to sync between your phone and laptop (the README walks through it).
        </p>
      ) : st.email ? (
        <>
          <p>Signed in as <b>{st.email}</b></p>
          <p className="muted small">
            {st.state === 'syncing' && 'Syncing…'}
            {st.state === 'synced' && st.lastSynced && `Synced at ${new Date(st.lastSynced).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
            {st.state === 'offline' && 'Offline. Changes will sync when you reconnect.'}
            {st.state === 'error' && `Sync failed: ${st.error}`}
          </p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => sync()}>Sync now</button>
            <button className="btn ghost" onClick={() => signOut()}>Sign out</button>
          </div>
        </>
      ) : (
        <AuthForm />
      )}
    </section>
  );
}

function Planning({ s }) {
  return (
    <>
      <section className="set-sec">
        <h3>Stack</h3>
        <p className="muted small">How many tasks can sit in Now at once. Fewer means more focus.</p>
        <div className="seg" role="group" aria-label="Now limit">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} aria-pressed={s.stackLimit === n} onClick={() => saveSettings({ stackLimit: n })}>{n}</button>
          ))}
        </div>
      </section>

      <section className="set-sec">
        <h3>Day</h3>
        <div className="form-grid">
          <label className="f" htmlFor="day-start">
            Day starts
            <select id="day-start" className="input" value={s.dayStart} onChange={(e) => saveSettings({ dayStart: +e.target.value })}>
              {Array.from({ length: 9 }, (_, i) => i + 4).map((h) => <option key={h} value={h}>{minToLabel(h * 60)}</option>)}
            </select>
          </label>
          <label className="f" htmlFor="day-end">
            Day ends
            <select id="day-end" className="input" value={s.dayEnd} onChange={(e) => saveSettings({ dayEnd: +e.target.value })}>
              {Array.from({ length: 9 }, (_, i) => i + 16).map((h) => <option key={h} value={h}>{h === 24 ? 'midnight' : minToLabel(h * 60)}</option>)}
            </select>
          </label>
        </div>
      </section>

      <CategoriesSection />
    </>
  );
}

function DataSection({ s }) {
  const [confirmErase, setConfirmErase] = useState(false);
  return (
    <section className="set-sec">
      <h3>Data</h3>
      <div className="btn-row">
        {s.sample && (
          <button className="btn ghost" onClick={() => { clearSample(); toast('Sample data cleared'); }}>Clear sample data</button>
        )}
        <button
          className={`btn ${confirmErase ? 'danger' : 'ghost'}`}
          onClick={() => {
            if (!confirmErase) return setConfirmErase(true);
            eraseAll();
            setConfirmErase(false);
            toast('Everything erased');
          }}
        >
          {confirmErase ? 'Tap again to erase everything' : 'Erase all data'}
        </button>
      </div>
    </section>
  );
}

function AuthForm() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ err: true, text: e.message || 'Something went wrong. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="auth" onSubmit={(e) => { e.preventDefault(); run(() => signIn(email, pw)); }}>
      <p className="muted small">Sign in to sync between devices. Sample data stays behind on this device.</p>
      <input id="auth-email" className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input id="auth-pw" className="input" type="password" autoComplete="current-password" placeholder="Password (6+ characters)" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} required />
      <div className="btn-row">
        <button className="btn" disabled={busy}>Sign in</button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy || !email || pw.length < 6}
          onClick={() =>
            run(async () => {
              const needsConfirm = await signUp(email, pw);
              if (needsConfirm) setMsg({ text: 'Check your email and confirm your account, then sign in here.' });
            })
          }
        >
          Create account
        </button>
      </div>
      {msg && <p className={msg.err ? 'err' : 'muted small'}>{msg.text}</p>}
    </form>
  );
}

/** Where calendar connections live: your account when signed in, otherwise just this device. */
function SavedTo() {
  const st = useSyncStatus();
  return st.email ? (
    <p className="muted small saved-to">Saved to your account ({st.email}), so it shows on every device you sign in on.</p>
  ) : (
    <p className="err saved-to">You’re not signed in, so this is only saved on this device. Sign in from the main Settings page to keep it on every device.</p>
  );
}

/** The iPhone app: the phone's own calendars, no links needed. */
function PhoneCalendarSection() {
  const phone = usePhoneCalendar();
  const links = useCalendarStatus();
  const cals = phoneCalendars(phone, links);
  const connect = () => connectPhoneCalendar().catch((e) => toast(e.message));
  if (phone.old) {
    return (
      <section className="set-sec">
        <h3>Apple Calendar on this iPhone</h3>
        <p className="muted small">Update lifestyle+ in TestFlight to add events and time blocks to your calendar.</p>
      </section>
    );
  }
  return (
    <section className="set-sec">
      <h3>Apple Calendar on this iPhone</h3>
      {phone.access === 'on' ? (
        <>
          <p className="muted small">Pick what shows on your timeline. Tap an event there to edit it. To put a time block in a calendar, open the block and choose one.</p>
          <ul className="rows cal-list">
            {cals.map((c) => (
              <li key={c.id} className="row">
                <span className="cal-swatch" style={{ '--c': c.color }} aria-hidden="true" />
                <span className="row-title">
                  <b>{c.name}</b>
                  <span className="muted small cal-state">{c.account && c.account !== c.name ? ` · ${c.account}` : ''}{c.canAdd ? '' : ' · view only'}</span>
                </span>
                <button className="mini" aria-pressed={c.on} onClick={() => showCalendar(c.id, !c.on)} aria-label={`${c.on ? 'Hide' : 'Show'} ${c.name}`}>{c.on ? 'Shown' : 'Hidden'}</button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="muted small">
            {phone.access === 'blocked'
              ? 'Calendar access is off. In iPhone Settings, open Calendars for lifestyle+ and choose Full Access.'
              : 'Shows your events right away, and lets you add events and time blocks to your calendar.'}
          </p>
          <div className="btn-row">
            <button className="btn" onClick={connect}>{phone.access === 'blocked' ? 'Open iPhone Settings' : 'Connect Apple Calendar'}</button>
          </div>
        </>
      )}
    </section>
  );
}

function CalendarSection() {
  const phoneOn = usePhoneCalendar().access === 'on';
  const calendars = useCalendarStatus();
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const [help, setHelp] = useState(calendars.length === 0);

  const add = (e) => {
    e.preventDefault();
    const v = url.trim();
    if (!/^(webcals?|https):\/\/[^/]*icloud\.com\//i.test(v)) {
      setErr('Paste the link Apple gives you when you share a public calendar. It starts with webcal:// and contains icloud.com.');
      return;
    }
    if (calendars.some((c) => c.url === v)) {
      setErr('That calendar is already connected.');
      return;
    }
    setErr('');
    const cal = addCalendar(v);
    refreshCalendar(cal, true);
    setUrl('');
    setHelp(false);
  };

  return (
    <section className="set-sec">
      <h3>{isNative ? 'Calendar links for Safari' : 'Apple Calendar'}</h3>
      <p className="muted small">
        {phoneOn
          ? 'This iPhone doesn’t need these. Keep them if you want your events in the Safari version or on your laptop. A calendar’s dot sets its color here too.'
          : 'Your events show on the day timeline as fixed blocks. Read-only, refreshed every 10 minutes. Tap a calendar’s dot to change its color.'}
      </p>
      {calendars.length > 0 && <SavedTo />}

      {calendars.length > 0 && (
        <ul className="rows cal-list">
          {calendars.map((c) => (
            <li key={c.id} className="row">
              <label className="cal-swatch" style={{ '--c': c.color }} title="Change color">
                <input
                  type="color"
                  value={c.color}
                  onChange={(e) => setCalendarColor(c.id, e.target.value)}
                  aria-label={`Color for ${c.name || 'calendar'}`}
                />
              </label>
              <span className="row-title">
                <b>{c.name || 'Loading…'}</b>
                <span className="muted small cal-state">
                  {c.loading
                    ? ' · Updating…'
                    : c.error
                      ? ''
                      : c.fetchedAt
                        ? ` · ${(c.events || []).length} events · updated ${new Date(c.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                        : ''}
                </span>
                {c.error && <span className="err cal-err">{c.error}</span>}
              </span>
              <button className="mini" onClick={() => refreshCalendar(c, true)} disabled={c.loading}>Refresh</button>
              <button className="x" onClick={() => { removeCalendar(c.id); toast('Calendar removed'); }} aria-label={`Remove ${c.name || 'calendar'}`}>×</button>
            </li>
          ))}
        </ul>
      )}

      <form className="inline" onSubmit={add}>
        <input
          id="cal-url"
          className="input"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="webcal://p…-caldav.icloud.com/published/…"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button className="btn">Add</button>
      </form>
      {err && <p className="err">{err}</p>}

      <button type="button" className="link-btn" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
        {help ? 'Hide' : 'How do I get the link?'}
      </button>
      {help && (
        <ol className="steps small">
          <li>Open the <b>Calendar</b> app on your iPhone and tap <b>Calendars</b> at the bottom.</li>
          <li>Tap the <b>ⓘ</b> next to an iCloud calendar.</li>
          <li>Turn on <b>Public Calendar</b>, tap <b>Share Link…</b>, then <b>Copy</b>.</li>
          <li>Paste it above. Repeat for each calendar you want.</li>
        </ol>
      )}
      {help && <p className="muted small">Anyone with a public link can see that calendar, so keep the link private. Turning Public Calendar off breaks the link.</p>}
    </section>
  );
}

const timeOptions = (from, to) => Array.from({ length: (to - from) * 2 + 1 }, (_, i) => from * 60 + i * 30);

function CategoriesSection() {
  const cats = useCategories();
  const [name, setName] = useState('');
  const add = (e) => {
    e.preventDefault();
    if (!name.trim() || cats.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) return;
    addCategory(name);
    setName('');
  };
  return (
    <section className="set-sec">
      <h3>Task categories</h3>
      <p className="muted small">Pick one when you add a task. Removing a category keeps its tasks; they just lose the label.</p>
      {cats.length > 0 && (
        <div className="chips" style={{ marginBottom: 10 }}>
          {cats.map((c) => (
            <span key={c.id} className="chip cat-chip" style={{ '--c': c.color }}>
              <i aria-hidden="true" />
              {c.name}
              <button className="x" onClick={() => { removeCategory(c); toast(`Removed ${c.name}`); }} aria-label={`Remove ${c.name}`}>×</button>
            </span>
          ))}
        </div>
      )}
      <form className="inline" onSubmit={add}>
        <input id="cat-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" autoComplete="off" />
        <button className="btn">Add</button>
      </form>
    </section>
  );
}

function NotifySection({ signedIn }) {
  const s = useSettings();
  const n = { ...DEFAULT_NOTIFY, ...(s.notify || {}) };
  const setN = (changes) => saveSettings({ notify: { ...n, ...changes } });
  const [state, refresh] = usePushState();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = (fn, done) => async () => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      if (done) toast(done);
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
    refresh();
  };

  return (
    <section className="set-sec">
      {state === 'install' && (
        <p className="muted small">On iPhone, notifications only work from the Home Screen app. In Safari, tap <b>Share → Add to Home Screen</b>, open lifestyle+ from there, then come back here.</p>
      )}
      {state === 'unsupported' && <p className="muted small">This browser can’t receive notifications.</p>}
      {state === 'blocked' && <p className="muted small">Notifications are blocked for lifestyle+. Turn them on in iPhone <b>Settings → Notifications → lifestyle+</b>, then reopen the app.</p>}
      {(state === 'off' || state === 'on') && !signedIn && <p className="muted small">Sign in on the main Settings page first, so reminders can reach this phone.</p>}
      {(state === 'off' || state === 'on') && signedIn && (
        <div className="btn-row" style={{ marginTop: 0 }}>
          {state === 'off' ? (
            <button className="btn" onClick={run(enablePush, 'Notifications on for this phone')} disabled={busy}>Turn on for this phone</button>
          ) : (
            <>
              <button className="btn ghost" onClick={run(sendTestPush, 'Test sent')} disabled={busy}>Send a test</button>
              <button className="btn ghost" onClick={run(disablePush, 'Notifications off for this phone')} disabled={busy}>Turn off</button>
            </>
          )}
        </div>
      )}
      {err && <p className="err">{err}</p>}

      <div className="toggles">
        <label className="toggle">
          <input type="checkbox" role="switch" checked={n.blocks} onChange={(e) => setN({ blocks: e.target.checked })} />
          <span>Before each time block</span>
          <select className="input" value={n.lead} disabled={!n.blocks} onChange={(e) => setN({ lead: +e.target.value })} aria-label="How long before a block">
            {[0, 5, 10, 15].map((m) => <option key={m} value={m}>{m ? `${m} min before` : 'When it starts'}</option>)}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" role="switch" checked={n.morning} onChange={(e) => setN({ morning: e.target.checked })} />
          <span>Morning: homework due today</span>
          <select className="input" value={n.morningAt} disabled={!n.morning} onChange={(e) => setN({ morningAt: +e.target.value })} aria-label="Due-today reminder time">
            {timeOptions(5, 11).map((m) => <option key={m} value={m}>{minToLabel(m)}</option>)}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" role="switch" checked={n.school} onChange={(e) => setN({ school: e.target.checked })} />
          <span>Evening heads-up for homework due tomorrow and tests</span>
          <select className="input" value={n.schoolAt} disabled={!n.school} onChange={(e) => setN({ schoolAt: +e.target.value })} aria-label="School reminder time">
            {timeOptions(16, 22).map((m) => <option key={m} value={m}>{minToLabel(m)}</option>)}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" role="switch" checked={n.shutdown} onChange={(e) => setN({ shutdown: e.target.checked })} />
          <span>Shutdown reminder at night</span>
          <select className="input" value={n.shutdownAt} disabled={!n.shutdown} onChange={(e) => setN({ shutdownAt: +e.target.value })} aria-label="Shutdown reminder time">
            {timeOptions(17, 23).map((m) => <option key={m} value={m}>{minToLabel(m)}</option>)}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" role="switch" checked={n.habits} onChange={(e) => setN({ habits: e.target.checked })} />
          <span>Evening nudge for habits still open</span>
          <select className="input" value={n.habitsAt} disabled={!n.habits} onChange={(e) => setN({ habitsAt: +e.target.value })} aria-label="Habits reminder time">
            {timeOptions(17, 23).map((m) => <option key={m} value={m}>{minToLabel(m)}</option>)}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" role="switch" checked={n.journal} onChange={(e) => setN({ journal: e.target.checked })} />
          <span>Journal reminder if today’s entry is empty</span>
          <select className="input" value={n.journalAt} disabled={!n.journal} onChange={(e) => setN({ journalAt: +e.target.value })} aria-label="Journal reminder time">
            {timeOptions(19, 23).map((m) => <option key={m} value={m}>{minToLabel(m)}</option>)}
          </select>
        </label>
      </div>
    </section>
  );
}

function CanvasToken({ c }) {
  const [token, setToken] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    if (token.trim().length < 20) return setErr('That looks too short. Copy the whole token Canvas shows you.');
    setBusy(true);
    setErr('');
    const problem = await saveCanvasToken(token);
    setBusy(false);
    if (problem) setErr(problem);
    else {
      setToken('');
      toast('Canvas connected. Submitted work checks itself off.');
    }
  };

  return (
    <div className="canvas-token">
      <p className="sub-h">Check off submitted work automatically</p>
      {c.hasToken ? (
        <>
          <p className="muted small">
            {c.statusLoading
              ? 'Checking Canvas…'
              : c.statusError
                ? ''
                : `Connected${c.account ? ` as ${c.account}` : ''}${c.statusAt ? ` · checked ${new Date(c.statusAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}. Anything you turn in gets checked off, on every device.`}
          </p>
          {c.statusError && <p className="err">{c.statusError}</p>}
          <div className="btn-row" style={{ marginTop: 6 }}>
            <button className="mini" onClick={() => refreshSubmissions(true)} disabled={c.statusLoading}>Check now</button>
            <button className="mini" onClick={() => { removeCanvasToken(); toast('Token removed'); }}>Remove token</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted small">The feed only has due dates. Add a Canvas access token and lifestyle+ can see what you’ve turned in.</p>
          <form className="inline" onSubmit={save}>
            <input
              id="canvas-token"
              className="input"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste your Canvas access token"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Save'}</button>
          </form>
          {err && <p className="err">{err}</p>}
          <button type="button" className="link-btn" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
            {help ? 'Hide' : 'How do I get a token?'}
          </button>
          {help && (
            <ol className="steps small">
              <li>Open <b>canvas.unl.edu</b> in Safari and tap <b>Account → Settings</b>.</li>
              <li>Under <b>Approved Integrations</b>, tap <b>+ New Access Token</b>. (If there’s no button, UNL doesn’t allow student tokens.)</li>
              <li>Purpose: <b>lifestyle+</b>. Leave the expiry blank, or pick the end of the semester.</li>
              <li>Tap <b>Generate Token</b>, copy it (Canvas only shows it once) and paste it above.</li>
            </ol>
          )}
        </>
      )}
    </div>
  );
}

function ShootSection({ signedIn }) {
  const { shootToStack } = useSettings();
  const st = useShootStatus();
  const waiting = st.shoots.filter((x) => x.steps.some((y) => !y.done)).length;
  return (
    <section className="set-sec">
      <h3>shoot+</h3>
      {!signedIn ? (
        <p className="muted small">Sign in (with the same account as shoot+) to bring each shoot’s steps into your stack.</p>
      ) : (
        <>
          <label className="toggle">
            <input type="checkbox" role="switch" checked={shootToStack !== false} onChange={(e) => saveSettings({ shootToStack: e.target.checked })} />
            <span>Add each shoot’s steps to my backlog, one step at a time (finishing one checks it off in shoot+)</span>
          </label>
          <p className="muted small">
            {st.error
              ? `Couldn’t read shoot+: ${st.error}`
              : st.loaded
                ? `${waiting} ${waiting === 1 ? 'shoot' : 'shoots'} with steps left in shoot+.`
                : 'Checking shoot+…'}
          </p>
          <button className="btn ghost" onClick={() => loadShoots(true)}>Check shoot+ now</button>
        </>
      )}
    </section>
  );
}

function CanvasSection() {
  const c = useCanvasStatus();
  const { canvasToStack } = useSettings();
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const [help, setHelp] = useState(!c);

  const add = (e) => {
    e.preventDefault();
    const v = url.trim();
    if (!looksLikeCanvasFeed(v)) {
      setErr('Paste the Calendar Feed link from Canvas. It contains /feeds/calendars/ and ends in .ics.');
      return;
    }
    setErr('');
    connectCanvas(v);
    setUrl('');
    setHelp(false);
  };

  return (
    <section className="set-sec">
      <h3>Canvas</h3>
      <p className="muted small">Homework and tests from Canvas show on your week and day. Read-only, refreshed every 30 minutes. Checking something off here doesn’t change Canvas.</p>
      {c && <SavedTo />}

      {c ? (
        <ul className="rows cal-list">
          <li className="row">
            <label className="cal-swatch" style={{ '--c': c.color }} title="Change color">
              <input type="color" value={c.color} onChange={(e) => setCanvasColor(c, e.target.value)} aria-label="Color for Canvas" />
            </label>
            <span className="row-title">
              <b>{c.name ? c.name.replace(/\s*\(Canvas\)\s*$/, '') : 'Canvas'}</b>
              <span className="muted small cal-state">
                {c.loading
                  ? ' · Updating…'
                  : c.error
                    ? ''
                    : c.fetchedAt
                      ? ` · ${c.count} items · updated ${new Date(c.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                      : ''}
              </span>
              {c.error && <span className="err cal-err">{c.error}</span>}
            </span>
            <button className="mini" onClick={() => refreshCanvas(c, true)} disabled={c.loading}>Refresh</button>
            <button className="x" onClick={() => { disconnectCanvas(); toast('Canvas disconnected'); }} aria-label="Disconnect Canvas">×</button>
          </li>
        </ul>
      ) : (
        <form className="inline" onSubmit={add}>
          <input
            id="canvas-url"
            className="input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://canvas.unl.edu/feeds/calendars/user_….ics"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <button className="btn">Connect</button>
        </form>
      )}
      {err && <p className="err">{err}</p>}

      {c && (
        <label className="toggle">
          <input type="checkbox" role="switch" checked={canvasToStack !== false} onChange={(e) => saveSettings({ canvasToStack: e.target.checked })} />
          <span>Add homework and tests due in the next 2 weeks to my backlog (finishing one checks it off here too)</span>
        </label>
      )}

      {c && <CanvasToken c={c} />}

      <button type="button" className="link-btn" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
        {help ? 'Hide' : 'How do I get the link?'}
      </button>
      {help && (
        <ol className="steps small">
          <li>Open <b>canvas.unl.edu</b> in Safari and sign in. (The Canvas app doesn’t show this link.)</li>
          <li>Tap <b>Calendar</b> in the left menu.</li>
          <li>Scroll to the bottom of the right side and tap <b>Calendar Feed</b>.</li>
          <li>Copy the link it shows and paste it above.</li>
        </ol>
      )}
      {help && <p className="muted small">Anyone with this link can see your due dates, so keep it private. Items named exam, midterm, final, test or quiz are marked as tests.</p>}
    </section>
  );
}

/** In the iPhone app, Health connects directly: no Shortcut or key to copy. */
function NativeHealthSection({ signedIn }) {
  const h = useNativeHealth();
  return (
    <section className="set-sec">
      <h3>Apple Health</h3>
      {!signedIn ? (
        <p className="muted small">Sign in on the main Settings page first.</p>
      ) : (
        <>
          <p className="muted small">
            {h.on
              ? `Your weight, steps, sleep and workouts update on their own.${h.at ? ` Last sent ${new Date(h.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.` : ''} You can turn off the Health Shortcut.`
              : 'Reads your weight, steps, sleep and workouts straight from the Health app.'}
          </p>
          <div className="btn-row">
            <button className={`btn ${h.on ? 'ghost' : ''}`} onClick={h.on ? h.sync : h.connect} disabled={h.busy}>{h.busy ? 'Working…' : h.on ? 'Update now' : 'Connect Apple Health'}</button>
            {h.on && <button className="btn ghost" onClick={h.off} disabled={h.busy}>Turn off</button>}
          </div>
          {h.error && <p className="err">{h.error}</p>}
        </>
      )}
    </section>
  );
}

function HealthSection({ signedIn }) {
  const [info, setInfo] = useState(undefined);
  const [key, setKey] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const endpoint = `${window.location.origin}/api/health`;

  useEffect(() => {
    if (!signedIn) return;
    getHealthKeyInfo().then(setInfo).catch((e) => setErr(e.message));
  }, [signedIn]);

  const make = async () => {
    if (info && !confirmNew) return setConfirmNew(true);
    setBusy(true);
    setErr('');
    try {
      setKey(await createHealthKey());
      setInfo({ created_at: new Date().toISOString(), last_used_at: null });
      setConfirmNew(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} copied`);
    } catch {
      toast('Press and hold the text to copy it');
    }
  };

  return (
    <section className="set-sec">
      <h3>Apple Health</h3>
      {!signedIn ? (
        <p className="muted small">Sign in on the main Settings page first. Health data is saved to your account, then shows up on every device.</p>
      ) : (
        <>
          <p className="muted small">
            An iPhone Shortcut sends your weight, steps, sleep and workouts here. It needs a private key so only your phone can send data.
          </p>
          {info && !key && (
            <p className="small">
              Key created {new Date(info.created_at).toLocaleDateString()}
              {' · '}
              {info.last_used_at ? `last data received ${new Date(info.last_used_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'no data received yet'}
            </p>
          )}
          {key && (
            <div className="keybox">
              <p className="small"><b>Your health key.</b> Copy it into your Shortcut now. It won’t be shown again.</p>
              <code className="key" id="health-key">{key}</code>
              <div className="btn-row">
                <button className="btn" onClick={() => copy(key, 'Key')}>Copy key</button>
                <button className="btn ghost" onClick={() => copy(endpoint, 'Address')}>Copy address</button>
              </div>
              <p className="muted small">Address: <code>{endpoint}</code></p>
            </div>
          )}
          <div className="btn-row">
            <button className={`btn ${info ? 'ghost' : ''}`} onClick={make} disabled={busy}>
              {busy ? 'Working…' : info ? (confirmNew ? 'Tap again: the old key stops working' : 'Make a new key') : 'Create health key'}
            </button>
            {info && (
              <button className="btn ghost" onClick={async () => { await deleteHealthKey(); setInfo(null); setKey(''); toast('Health key removed'); }}>
                Disconnect
              </button>
            )}
          </div>
          {err && <p className="err">{err}</p>}
        </>
      )}
    </section>
  );
}

const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function HistorySection({ signedIn }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null); // { settings, changes } once loaded
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(null); // key of the version waiting for a second tap
  const [tick, setTick] = useState(0); // bumps after a restore so the deleted list refreshes
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recentlyDeleted reads the store directly
  const deleted = useMemo(() => (open ? recentlyDeleted() : []), [open, tick]);

  useEffect(() => {
    if (!open || !signedIn) return;
    let live = true;
    setErr('');
    Promise.all([settingsVersions(), recentChanges()])
      .then(([settings, changes]) => live && setData({ settings, changes }))
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [open, signedIn]);

  // One tap arms it, a second tap restores.
  const restore = (key, v, msg) => {
    if (confirm !== key) return setConfirm(key);
    restoreVersion(v);
    setConfirm(null);
    setTick((t) => t + 1);
    toast(msg);
  };
  const btn = (key, v, msg) => (
    <button className={`mini${confirm === key ? ' sun' : ''}`} onClick={() => restore(key, v, msg)}>
      {confirm === key ? 'Tap to restore' : 'Restore'}
    </button>
  );

  return (
    <section className="set-sec">
      <h3>History & backup</h3>
      <p className="muted small">Put back deleted things or an earlier version of your settings, or save a backup file of everything.</p>
      <div className="btn-row">
        <button className="btn ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide history' : 'Show history'}</button>
        <button className="btn ghost" onClick={() => exportBackup().catch((e) => toast(e.message))}>Save a backup</button>
      </div>
      {open && (
        <div className="history">
          {signedIn && (
            <>
              <h4>Earlier settings</h4>
              {err ? (
                <p className="err">{err}</p>
              ) : !data ? (
                <p className="muted small">Loading…</p>
              ) : data.settings.length === 0 ? (
                <p className="muted small">No earlier versions yet. They’re kept from now on, for 90 days.</p>
              ) : (
                <ul className="hist-list">
                  {data.settings.map((v) => (
                    <li key={v.hid}>
                      <span><b>{when(v.updated_at)}</b><span className="muted small">{settingsSummary(v.data)}</span></span>
                      {btn(`s${v.hid}`, v, 'Settings restored')}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          <h4>Recently deleted</h4>
          {deleted.length === 0 ? (
            <p className="muted small">Nothing deleted.</p>
          ) : (
            <ul className="hist-list">
              {deleted.map((r) => (
                <li key={r.id}>
                  <span><b>{labelOf(r.data)}</b><span className="muted small">{kindName(r.kind)} · deleted {when(r.updated_at)}</span></span>
                  {btn(`d${r.id}`, r, `${kindName(r.kind)} restored`)}
                </li>
              ))}
            </ul>
          )}

          {signedIn && data && data.changes.length > 0 && (
            <>
              <h4>Earlier versions</h4>
              <ul className="hist-list">
                {data.changes.map((v) => (
                  <li key={v.hid}>
                    <span><b>{labelOf(v.data)}</b><span className="muted small">{kindName(v.kind)}{v.deleted ? ' (deleted)' : ''} · as of {when(v.updated_at)}</span></span>
                    {btn(`c${v.hid}`, { ...v, deleted: false }, `${kindName(v.kind)} put back`)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function SiriSection({ signedIn }) {
  const endpoint = `${window.location.origin}/api/capture`;
  const [open, setOpen] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(endpoint);
      toast('Address copied');
    } catch {
      toast('Press and hold the address to copy it');
    }
  };
  return (
    <section className="set-sec">
      <h3>Siri</h3>
      {!signedIn ? (
        <p className="muted small">Sign in on the main Settings page first. Siri adds to your account, then it shows up here.</p>
      ) : (
        <>
          <p className="muted small">
            Say “Hey Siri, add to my stack” or “add to groceries” without opening the app. It’s an iPhone Shortcut that uses your
            lifestyle+ key, the same one as Apple Health above (it’s in your Health Shortcut, or make a new key there).
          </p>
          <div className="btn-row">
            <button className="btn ghost" onClick={copy}>Copy address</button>
            <button className="btn ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide steps' : 'How to set it up'}</button>
          </div>
          <p className="muted small">Address: <code>{endpoint}</code></p>
          {open && (
            <ol className="steps small">
              <li>In the Shortcuts app, tap <b>+</b> and name the shortcut <b>Add to my stack</b>.</li>
              <li>Add <b>Dictate Text</b>.</li>
              <li>
                Add <b>Get Contents of URL</b> with the address above. Tap the arrow: Method <b>POST</b>; under Headers add
                <code> Authorization</code> = <code>Bearer </code> followed by your key; Request Body <b>JSON</b> with a Text field
                <code> text</code> set to <b>Dictated Text</b>.
              </li>
              <li>Add <b>Speak Text</b> with <b>Contents of URL</b>, so Siri reads back what was added.</li>
              <li>
                For groceries, duplicate it, name the copy <b>Add to groceries</b>, and add a second Text field <code>to</code> ={' '}
                <code>groceries</code>. “Milk, eggs and bread” adds three items.
              </li>
            </ol>
          )}
        </>
      )}
    </section>
  );
}

function StreaksImport() {
  const [parsed, setParsed] = useState(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');

  const pick = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    setDone('');
    try {
      setParsed(parseStreaksExport(await file.text()));
    } catch (x) {
      setParsed(null);
      setErr(x.message);
    }
  };

  const run = () => {
    const items = streaksToRecords(parsed, list('habit'));
    putMany(items);
    setDone(`Imported ${parsed.habits.length} habits and ${parsed.entries.toLocaleString()} days of history.`);
    toast('History imported');
    setParsed(null);
  };

  const range = parsed && `${new Date(parsed.from + 'T12:00').toLocaleDateString([], { month: 'short', year: 'numeric' })} – ${new Date(parsed.to + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`;

  return (
    <section className="set-sec">
      <h3>Import from Streaks</h3>
      <p className="muted small">
        Bring in your habits and their full history. In Streaks, open Settings → Export Data → CSV, save the file, then choose it here.
        Importing the same file again updates it instead of making copies.
      </p>
      <label className="btn ghost file-btn" htmlFor="streaks-file">
        Choose CSV file
        <input id="streaks-file" type="file" accept=".csv,text/csv" onChange={pick} />
      </label>
      {err && <p className="err">{err}</p>}
      {done && <p className="small ok-text">{done}</p>}
      {parsed && (
        <div className="import-preview">
          <p className="small">
            <b>{parsed.habits.length} habits</b> · {parsed.entries.toLocaleString()} entries · {range}
          </p>
          <ul className="rows">
            {parsed.habits.map((h) => (
              <li key={h.taskId} className="row small">
                <span className="row-title">{h.name}</span>
                {h.mode === 'avoid' && <span className="tag">Avoid</span>}
                {h.paused && <span className="tag">Paused</span>}
                <span className="meta">{h.counts.d} done</span>
              </li>
            ))}
          </ul>
          <p className="muted small">Paused habits only logged skips lately. You can resume any of them from Habits on the Plan tab.</p>
          <div className="btn-row">
            <button className="btn" onClick={run}>Import {parsed.habits.length} habits</button>
            <button className="btn ghost" onClick={() => setParsed(null)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
