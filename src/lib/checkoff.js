// A task checked off outside the app (the iPhone widgets). The same rules run on the server (api/check.js)
// and in the app (widget.js), so a check counts once however many times it arrives.

/**
 * What a check changes on a task, or null if there's nothing left to do.
 *   step  the step that was showing, for a layered task: only that one is finished
 *   at    when it was tapped, so XP and combos land where they should
 */
export function checkOff(t, { step, at }) {
  if (!t || !['active', 'backlog'].includes(t.status)) return null;
  if (t.pulledAt && t.pulledAt > at) return null; // reopened since
  const steps = t.steps || [];
  if (step && steps.length) {
    const hit = steps.find((x) => x.id === step);
    if (!hit || hit.done) return null;
    const next = steps.map((x) => (x.id === step ? { ...x, done: true } : x));
    if (next.some((x) => !x.done)) return { steps: next };
  }
  return { status: 'done', doneAt: at, ...(steps.length ? { steps: steps.map((x) => ({ ...x, done: true })) } : {}) };
}
