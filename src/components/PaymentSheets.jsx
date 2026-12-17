// One payment (what it counts as, its category, ignoring it) and the rules that do the same automatically.
import { useState } from 'react';
import { fmt } from '../lib/dates.js';
import {
  catLabel, CAT_COLORS, KINDS, KIND_LABEL, SPEND_CATS, merchantOf, money,
  removeRule, restoreRule, ruleFrom, saveRule, savedRule, setTxnChoice,
} from '../lib/finance.js';
import { hasCondition, ruleFits } from '../lib/moneyRules.js';
import { plural } from '../lib/text.js';
import { toast } from '../lib/toast.js';
import { Icon, Sheet } from './ui.jsx';

const resultOf = (x) => (x.kind === 'ignore' ? 'Ignored' : x.kind === 'spend' && x.cat ? catLabel(x.cat) : KIND_LABEL[x.kind]);

function CatChips({ value, onPick, children }) {
  return (
    <div className="chips">
      {children}
      {SPEND_CATS.map((c) => (
        <button key={c} type="button" className="chip cat-chip" style={{ '--c': CAT_COLORS[c] }} aria-pressed={value === c} onClick={() => onPick(c)}>
          <i />{catLabel(c)}
        </button>
      ))}
    </div>
  );
}

/* ---------- One payment ---------- */

/** top: opened over another sheet. onSub: opens its subscription (only on the Money page). */
export function TxnSheet({ t, f, onClose, onSub = null, top = false }) {
  const [rule, setRule] = useState(null);
  if (!t) return null;
  const before = t.choice;
  const pick = (next, text) => {
    setTxnChoice(t, next);
    toast(text, { label: 'Undo', run: () => setTxnChoice(t, before) });
  };
  const ignored = t.kind === 'ignore';
  return (
    <Sheet title={merchantOf(t)} onClose={onClose} top={top}>
      <div className="rv-stats money-stats">
        <div><b className={t.amount < 0 ? 'pos' : ''}>{t.amount < 0 ? '+' : ''}{money(Math.abs(t.amount), true)}</b><span>{t.amount < 0 ? 'money in' : 'money out'}</span></div>
        <div><b>{fmt(t.date, { month: 'short', day: 'numeric' })}</b><span>{t.pending ? 'pending' : 'date'}</span></div>
        <div><b>{t.account.name}</b><span>{t.account.institution}</span></div>
      </div>
      <p className="muted small">{t.name} · bank says {catLabel(t.bankCat)}</p>
      {t.repeat && onSub && (
        <button className="link-btn" onClick={() => onSub(t.repeat.id)}>
          Repeats {t.repeat.cadence.every}{t.repeat.active ? ` · next ${fmt(t.repeat.next, { month: 'short', day: 'numeric' })}` : ''} ›
        </button>
      )}

      <p className="cap-label pay-label">Count it as</p>
      <div className="chips">
        {KINDS.map((k) => (
          <button key={k.id} className="chip" aria-pressed={t.kind === k.id} onClick={() => t.kind !== k.id && pick({ kind: k.id }, k.id === 'ignore' ? 'Ignored' : `Counted as ${k.label.toLowerCase()}`)}>{k.label}</button>
        ))}
      </div>
      {ignored && <p className="muted small">Left out of spending, income and every other total. Your account balances don’t change.</p>}
      {t.kind === 'spend' && (
        <>
          <p className="cap-label pay-label">Category</p>
          <CatChips value={t.cat} onPick={(cat) => pick({ kind: 'spend', cat }, `Moved to ${catLabel(cat)}`)} />
        </>
      )}

      {t.choice ? (
        <button className="link-btn" onClick={() => pick(null, t.rule ? 'Back to your rule' : 'Back to automatic')}>
          {t.rule ? 'You changed this one · go back to your rule' : 'You changed this one · reset to automatic'}
        </button>
      ) : (
        t.rule && <button className="link-btn" onClick={() => setRule(t.rule)}>Set by your rule: {describe(t.rule, f)} ›</button>
      )}
      <button className="btn ghost wide" onClick={() => setRule(ruleFrom(t))}>Make a rule for payments like this</button>
      {rule && (
        <RuleSheet
          top
          f={f}
          start={rule}
          from={rule.id ? null : t}
          onClose={() => setRule(null)}
          // A new rule takes over from the choice made on this one payment, if it covers it.
          onSaved={(r) => {
            if (!t.choice || rule.id || !ruleFits(r, t)) return null;
            setTxnChoice(t, null);
            return () => setTxnChoice(t, before);
          }}
        />
      )}
    </Sheet>
  );
}

/* ---------- Rules ---------- */

/** "Name contains “venmo” · money in · $20 to $50 · Checking" */
function describe(r, f) {
  const parts = [];
  if (r.text) parts.push(r.exact ? `“${nameFor(r, f)}”` : `contains “${r.text}”`);
  if (r.dir) parts.push(r.dir === 'out' ? 'money out' : 'money in');
  if (r.min !== null && r.min === r.max) parts.push(money(r.min, true));
  else if (r.min !== null && r.max !== null) parts.push(`${money(r.min, true)} to ${money(r.max, true)}`);
  else if (r.min !== null) parts.push(`${money(r.min, true)} or more`);
  else if (r.max !== null) parts.push(`${money(r.max, true)} or less`);
  if (r.accountId) parts.push(accountName(r.accountId, f));
  return parts.join(' · ');
}
// Older rules saved the name in lowercase; show it the way the bank writes it.
const nameFor = (r, f) => {
  const t = f.txns.find((x) => x.rule && x.rule.id === r.id);
  return t ? merchantOf(t) : r.text;
};
const accountName = (id, f) => {
  const a = f.accounts.find((x) => x.accountId === id);
  return a ? `${a.name}${a.mask ? ` ••${a.mask}` : ''}` : 'an account that’s no longer connected';
};

export function RuleList({ f, onRule }) {
  return (
    <>
      <ul className="rows txn-list">
        {f.rules.map((r) => (
          <li key={r.id} className="row">
            <button className="row-title task-open" onClick={() => onRule(r)}>
              <span className="title-line">{describe(r, f)}</span>
              <span className="task-meta">
                <span className={`k-${r.kind}`}>{resultOf(r)}</span>
                <span>{plural(f.ruleHits[r.id] || 0, 'payment')}</span>
              </span>
            </button>
            <Icon name="right" size={16} />
          </li>
        ))}
      </ul>
      {f.rules.length > 1 && <p className="muted small">If a payment fits two rules, the more specific one is used.</p>}
    </>
  );
}

const asText = (v) => (v === null || v === undefined ? '' : String(v));
const asAmount = (s) => {
  const clean = s.replace(/[$,\s]/g, '');
  return clean === '' || !Number.isFinite(Number(clean)) ? null : Math.abs(Number(clean));
};

/** Make or change a rule, with the payments it fits shown as you go. start = a rule, or BLANK_RULE/ruleFrom(); from = the payment it was made from. onSaved can return a function that Undo also runs. */
export function RuleSheet({ f, start, from = null, onClose, onSaved = null, top = false }) {
  const [d, setD] = useState({ ...start, text: start.id && start.exact ? nameFor(start, f) : start.text });
  const [min, setMin] = useState(asText(start.min));
  const [max, setMax] = useState(asText(start.max));
  const [sure, setSure] = useState(false);
  const set = (c) => setD({ ...d, ...c });
  let lo = asAmount(min);
  let hi = asAmount(max);
  if (lo !== null && hi !== null && lo > hi) [lo, hi] = [hi, lo];
  const rule = { ...d, min: lo, max: hi };
  const ready = hasCondition(rule);
  const fits = ready ? f.txns.filter((t) => ruleFits(rule, t)) : [];
  const own = fits.filter((t) => t.choice && !(from && from.txnId === t.txnId)).length;

  const save = () => {
    const was = start.id ? savedRule(start.id) : null;
    const r = saveRule(rule);
    const putBack = onSaved && onSaved(rule);
    const undo = () => {
      if (was) restoreRule(was);
      else removeRule(r);
      if (putBack) putBack();
    };
    toast(start.id ? 'Rule updated' : 'Rule on', { label: 'Undo', run: undo });
    onClose();
  };
  const del = () => {
    if (!sure) return setSure(true);
    const was = savedRule(start.id);
    removeRule(start);
    toast('Rule deleted', { label: 'Undo', run: () => was && restoreRule(was) });
    onClose();
  };

  return (
    <Sheet title={start.id ? 'Edit rule' : 'New rule'} onClose={onClose} top={top}>
      <p className="cap-label">When the name</p>
      <div className="seg rule-seg" role="group" aria-label="How to match the name">
        <button aria-pressed={!d.exact} onClick={() => set({ exact: false })}>Contains</button>
        <button aria-pressed={d.exact} onClick={() => set({ exact: true })}>Is exactly</button>
      </div>
      <input className="input" value={d.text} onChange={(e) => set({ text: e.target.value })} placeholder="Any name" aria-label="Name" autoCapitalize="off" autoCorrect="off" />

      <p className="cap-label pay-label">And (all optional)</p>
      <div className="chips">
        {[[null, 'In or out'], ['out', 'Money out'], ['in', 'Money in']].map(([id, label]) => (
          <button key={label} className="chip" aria-pressed={d.dir === id} onClick={() => set({ dir: id })}>{label}</button>
        ))}
      </div>
      <div className="form-grid rule-grid">
        <label className="f">At least<input className="input" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="Any amount" /></label>
        <label className="f">At most<input className="input" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="Any amount" /></label>
        <label className="f full">
          Account
          <select className="input" value={d.accountId || ''} onChange={(e) => set({ accountId: e.target.value || null })}>
            <option value="">Any account</option>
            {d.accountId && !f.accounts.some((a) => a.accountId === d.accountId) && <option value={d.accountId}>No longer connected</option>}
            {f.accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.institution} {accountName(a.accountId, f)}</option>)}
          </select>
        </label>
      </div>

      <p className="cap-label pay-label">Count it as</p>
      <div className="chips">
        {KINDS.map((k) => (
          <button key={k.id} className="chip" aria-pressed={d.kind === k.id} onClick={() => set({ kind: k.id })}>{k.label}</button>
        ))}
      </div>
      {d.kind === 'spend' && (
        <>
          <p className="cap-label pay-label">Category</p>
          <CatChips value={d.cat} onPick={(cat) => set({ cat })}>
            <button type="button" className="chip" aria-pressed={!d.cat} onClick={() => set({ cat: null })}>Bank’s category</button>
          </CatChips>
        </>
      )}

      <div className="rule-fits" aria-live="polite">
        <p className="cap-label">{!ready ? 'Add a name, amount or account' : fits.length ? `Fits ${plural(fits.length, 'payment')} so far` : 'Fits nothing yet'}</p>
        {ready && !fits.length && <p className="muted small">It’ll apply when a payment like this comes in.</p>}
        {fits.slice(0, 4).map((t) => (
          <div key={t.txnId} className="rule-fit"><span>{merchantOf(t)}</span><span>{fmt(t.date, { month: 'short', day: 'numeric' })}</span><b>{t.amount < 0 ? '+' : ''}{money(Math.abs(t.amount), true)}</b></div>
        ))}
        {fits.length > 4 && <p className="muted small">and {fits.length - 4} more</p>}
        {own > 0 && <p className="muted small">{plural(own, 'payment')} you set yourself {own === 1 ? 'keeps' : 'keep'} your choice.</p>}
      </div>

      <div className="btn-row">
        <button className="btn" disabled={!ready} onClick={save}>Save rule</button>
        {start.id && <button className={`btn ${sure ? 'danger' : 'ghost'}`} onClick={del}>{sure ? 'Tap to delete' : 'Delete'}</button>}
      </div>
    </Sheet>
  );
}
