// Rules for payments: "anything like this counts as that". No React or storage here, so it can be tested.
//
// A rule (fin_rule) has at least one condition and one result:
//   text, exact   the name is exactly this (exact) or contains it
//   dir           'out' (money out) or 'in' (money in)
//   min, max      the amount in dollars, ignoring the sign; the same number in both means exactly that
//   accountId     only this account
//   kind, cat     what it counts as (see finance.js), and for spending, optionally which category
// Rules made before this file existed have { merchant, kind }: the name is exactly that merchant.
//
// For each payment: a choice you made on that one payment wins, then the rule with the most specific
// conditions (the newest if it's a tie), then Plaid's guess.
import { norm } from './text.js';

const squash = (s) => norm(s).replace(/\s+/g, ' ');
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Any saved rule in today's shape. */
export function readRule(r) {
  const old = !r.text && r.merchant;
  return { ...r, text: old ? r.merchant : r.text || '', exact: old ? true : !!r.exact, dir: r.dir || null, min: num(r.min), max: num(r.max), accountId: r.accountId || null };
}

export const hasCondition = (r) => !!(squash(r.text) || r.dir || num(r.min) !== null || num(r.max) !== null || r.accountId);

/** Whether a payment fits a rule (in readRule's shape). */
export function ruleFits(r, t) {
  if (!hasCondition(r)) return false;
  const text = squash(r.text);
  if (text) {
    if (r.exact ? squash(t.merchant || t.name) !== text : !squash(t.merchant).includes(text) && !squash(t.name).includes(text)) return false;
  }
  if (r.dir && (t.amount > 0 ? 'out' : 'in') !== r.dir) return false;
  const v = Math.round(Math.abs(t.amount) * 100);
  if (r.min !== null && v < Math.round(r.min * 100)) return false;
  if (r.max !== null && v > Math.round(r.max * 100)) return false;
  return !r.accountId || t.accountId === r.accountId;
}

const weight = (r) => (squash(r.text) ? (r.exact ? 4 : 3) : 0) + (r.min !== null || r.max !== null ? 2 : 0) + (r.accountId ? 1 : 0) + (r.dir ? 1 : 0);

/** Rules in the order they're tried: most specific first, then newest. */
export const orderRules = (rules) =>
  rules.map(readRule).sort((a, b) => weight(b) - weight(a) || (b.createdAt || '').localeCompare(a.createdAt || ''));

/** What a payment counts as. guess = the kind when nothing of yours applies. ordered = from orderRules. */
export function settle(t, guess, choice, ordered) {
  const rule = ordered.find((r) => ruleFits(r, t)) || null;
  const from = choice || rule;
  return { kind: (from && from.kind) || guess, cat: (from && from.cat) || t.cat, choice: choice || null, rule };
}

/** The part of a bank description worth matching: its longest run of words without numbers. */
export function phraseOf(name) {
  const runs = String(name || '').split(/\s*\S*\d\S*\s*/).map((s) => s.trim()).filter(Boolean);
  return runs.sort((a, b) => b.length - a.length)[0] || String(name || '').trim();
}
