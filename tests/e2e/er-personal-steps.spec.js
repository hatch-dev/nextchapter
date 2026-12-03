// @ts-check
/* ─────────────────────────────────────────────────────────────
   er-personal-steps.spec.js — the individual track is each leader's own (E-05, 3 Dec 2026)

   "Unassigned = administrators only" made Executive Readiness's personal
   steps (1.4, 2.4, 3.5, 4.4) read-only for every member, and they can
   never be assigned. The program's personalStep hook takes them out of
   the assignment rule; shared steps keep it.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn } = require('./fixtures');
const ER = process.env.PW_ER_PATH || 'enterprises/executive-readiness';

test('E-05: a member who is not an administrator is not held off the personal steps; shared steps still are', async ({ page, account }) => {
  await signIn(page, ER, account);
  const r = await page.evaluate(() => {
    window.canAssign = function () { return false; };   // as a plain member
    const out = {};
    ['1.4', '2.4', '3.5', '4.4', '1.2', '2.1'].forEach((s) => { out[s] = stepAssignRefusal(s) ? 'refused' : 'open'; });
    out.lock14 = stepEditLock('1.4'); out.complete14 = stepCompleteLock('1.4');
    return out;
  });
  expect(r).toEqual({ '1.4': 'open', '2.4': 'open', '3.5': 'open', '4.4': 'open', '1.2': 'refused', '2.1': 'refused', lock14: '', complete14: '' });
});
