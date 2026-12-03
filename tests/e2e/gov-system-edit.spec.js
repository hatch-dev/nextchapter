// @ts-check
/* ─────────────────────────────────────────────────────────────
   gov-system-edit.spec.js — editing a system keeps the work on it
   (GOV-DI-002, G-14, 3 Dec 2026)

   Step 1.2's Edit form saved a system by replacing it with its eight
   fields, so renaming a system wiped its test plan, its logged
   evidence, its testing stage, its uploaded spec document and any exit
   record. The form's fields now go into the system.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const GOVERNANCE = process.env.PW_GOV_PATH || 'enterprises/responsible-ai-governance';

test('G-14: editing a system in 1.2 keeps its tests, evidence, stage, spec document, exit draft and its risks', async ({ page, account }) => {
  test.setTimeout(120_000);
  await signIn(page, GOVERNANCE, account);
  const ids = await page.evaluate(() => {
    const now = Date.now(); const tid = 'tt-g14-' + now.toString(36);
    const s = { id: 'sy-g14-' + now.toString(36), name: 'Quote engine', fn: 'Prices windows', dataUsed: 'Orders', peopleAffected: 'Customers', owner: 'Owner', govStatus: '', isExternal: false,
      ttStage: 'evidence', testingPlan: { tests: [{ id: tid, purpose: 'validate', kind: 'claim', claim: 'Within 2% of manual pricing', test: 'Re-quote 50 orders', shape: 'once', runner: 'Owner' }] },
      testEvidence: [{ testId: tid, outcome: 'Holds', at: now, result: '49 of 50 within 2%', where: 'QA folder', by: 'Owner' }],
      specDoc: { name: 'spec.pdf', size: 20, data: 'data:application/pdf;base64,JVBERi0xLjQKJSBzcGVj' },
      exitDraft: { plan: { director: 'Owner' }, by: 'Owner', at: now } };
    data.systems = (data.systems || []).concat([s]);
    data.risks = (data.risks || []).concat([{ id: 'rk-g14-' + now.toString(36), name: 'Quote drift', description: 'x', source: 'internal', systemId: s.id, status: 'identified' }]);
    saveData(); return { sid: s.id, rid: 'rk-g14-' + now.toString(36) };
  });
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'systems')) || []).some((s) => s.id === ids.sid), { timeout: 20_000 }).toBe(true);
  await page.evaluate(() => go('step', '1.2'));
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step 1.2');
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  await page.evaluate((i) => RG.editSystem(i), ids.sid);
  await page.locator('#sf_name').fill('Quote engine v2');
  await page.locator('#sf_fn').fill('Prices windows and doors');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect.poll(async () => (((await serverValue(page, 'ai-governance', 'systems')) || []).find((s) => s.id === ids.sid) || {}).name, { timeout: 20_000 }).toBe('Quote engine v2');
  const s = ((await serverValue(page, 'ai-governance', 'systems')) || []).find((x) => x.id === ids.sid) || {};
  expect(s.fn).toBe('Prices windows and doors');
  expect(((s.testingPlan || {}).tests || []).map((t) => t.claim)).toEqual(['Within 2% of manual pricing']);
  expect((s.testEvidence || []).map((e) => e.result)).toEqual(['49 of 50 within 2%']);
  expect(s.ttStage).toBe('evidence');
  expect((s.specDoc || {}).name).toBe('spec.pdf');
  expect(((s.exitDraft || {}).plan || {}).director).toBe('Owner');
  const r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === ids.rid) || {};
  expect(r.systemId).toBe(ids.sid);
});
