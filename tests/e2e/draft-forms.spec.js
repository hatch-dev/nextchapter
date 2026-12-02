// @ts-check
/* ─────────────────────────────────────────────────────────────
   draft-forms.spec.js — what is typed into an Add form survives a
   colleague's save
   ─────────────────────────────────────────────────────────────
   An Add or Edit form whose boxes reach the document only on Save
   (data-draft; js/app.js isDraftField). Before 2 Dec 2026 the page
   harvest noted every box on the page as stored, so a colleague's save
   arriving while a name was being written made the repaint drop it: the
   box went empty, Save refused the empty name without a word, and the
   open form held its lock — the intermittent "Add New Leader" stuck
   lock (org-add-lock.spec.js).

   Two browsers with no shared storage, the owner signed in on both.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn } = require('./fixtures');

const ER = 'enterprises/executive-readiness';
const GOV = 'enterprises/responsible-ai-governance';

/** b saves something unrelated, and a's page takes it in. */
async function colleagueSaves(a, b) {
  const mark = 'B ' + Date.now().toString(36);
  await b.evaluate((m) => { data.structure = data.structure || {}; data.structure.boardStructureOther = m; saveData(); }, mark);
  await expect.poll(() => a.evaluate(() => (data.structure || {}).boardStructureOther), { timeout: 20_000 }).toBe(mark);
  await a.waitForTimeout(500);   // the repaint
}

for (const leave of [false, true]) {
  test(`Executive Readiness Add Leader keeps the typed name through a colleague's save (${leave ? 'after leaving the box' : 'still in the box'})`, async ({ page: a, otherDevice: b, account }) => {
    test.setTimeout(150_000);
    await signIn(a, ER, account);
    await signIn(b, ER, account);
    await a.goto(ER + '/step/5.1');
    await b.goto(ER + '/step/5.1');
    const addA = a.getByRole('button', { name: '+ Add New Leader' }), addB = b.getByRole('button', { name: '+ Add New Leader' });
    await expect(addA).toBeVisible({ timeout: 20_000 });
    await addA.click();
    await a.locator('#ldr_name').click();
    await a.keyboard.type('Head of AI');
    if (leave) await a.locator('.step-title, h1').first().click();

    await colleagueSaves(a, b);
    await expect(a.locator('#ldr_name')).toHaveValue('Head of AI');

    await a.locator('#addLeaderPanelCard').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(a.locator('#addLeaderPanelCard')).toHaveCount(0);
    await expect.poll(() => a.evaluate(() => (data.leaders || []).map((l) => l.name)), { timeout: 10_000 }).toContain('Head of AI');
    await expect(addB).toBeEnabled({ timeout: 30_000 });   // the form closed, so the lock went
  });
}

test('Governance Add New Risk keeps the typed name through a colleague\'s save', async ({ page: a, otherDevice: b, account }) => {
  test.setTimeout(150_000);
  await signIn(a, GOV, account);
  await signIn(b, GOV, account);
  for (const p of [a, b]) { await p.evaluate(() => go('step', '1.3')); await expect.poll(() => p.evaluate(() => currentStep)).toBe('1.3'); }
  await a.getByRole('button', { name: '+ Add Internal Risk' }).click();
  await a.locator('#rf_name').click();
  await a.keyboard.type('Quoting drift');
  await a.locator('#rf_description').click();   // into the next box: the name box has had its change event
  await a.keyboard.type('Underprices large orders');

  const mark = 'B ' + Date.now().toString(36);
  await b.evaluate((m) => { data.decisionRights = data.decisionRights || {}; data.decisionRights.gaps = m; saveData(); }, mark);
  await expect.poll(() => a.evaluate(() => (data.decisionRights || {}).gaps), { timeout: 20_000 }).toBe(mark);
  await a.waitForTimeout(500);
  await expect(a.locator('#rf_name')).toHaveValue('Quoting drift');
  await expect(a.locator('#rf_description')).toHaveValue('Underprices large orders');
});
