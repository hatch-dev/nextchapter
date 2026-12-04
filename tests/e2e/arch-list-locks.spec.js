// @ts-check
/* ─────────────────────────────────────────────────────────────
   arch-list-locks.spec.js — AI-Ready Architecture: a list you add to
   locks as one section
   ─────────────────────────────────────────────────────────────
   As Governance's (gov-list-locks.spec.js, 2 Dec 2026). The layer
   registers, vendors, deployments, dependencies, the governance lists,
   the test registers, flows and reports were locked one entry at a time,
   and their Add boxes took no lock at all, so two people could add into
   one list at once. Each now locks as ONE section wherever it appears
   (ARC.lockScope); the fixed catalogues (risk scenarios, commitment
   checks, alignment reviews) keep their per-entry locks.

   Two browsers with no shared storage, the owner signed in on both.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const ARCH = process.env.PW_ARCH_PATH || 'enterprises/architecture';

async function openStep(page, step) {
  await page.evaluate((s) => go('step', s), step);
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step ' + step);
}
function alerts(page) {
  const said = [];
  page.on('dialog', (d) => { said.push(d.message()); d.dismiss().catch(() => {}); });
  return said;
}

test('an entry\'s lock is its list\'s; the fixed catalogues keep theirs; add boxes lock their list', async ({ page, account }) => {
  await signIn(page, ARCH, account);
  const k = await page.evaluate(() => ({
    scope: ['vendors::vn1', 'dataEstate::c1', 'agentRegistry::a1', 'deployments::d1', 'aiDependencies::x', 'riskScenarios::cascade', 'commitmentChecks::c', 'alignmentReviews::d1', 'rbOrg'].map(lockScope),
    boxes: ['vn_name', 'secx_new_name', 'casx_new_desc', 'ccadd_dataEstate', 'dg_newBlocker', 'ob_newPrinciple', 'rb_newAct', 'dpf_title'].map(idToRecordKey),
  }));
  expect(k).toEqual({
    scope: ['vendors', 'dataEstate', 'agentRegistry', 'deployments', 'aiDependencies', 'riskScenarios::cascade', 'commitmentChecks::c', 'alignmentReviews::d1', 'rbOrg'],
    boxes: ['vendors', 'securityTestsX', 'cascadeTestsX', 'dataEstate', 'dataGovernance', 'observability', 'rbRaci', 'deployments'],
  });
});

test('typing a new security test on 3.2 keeps a colleague out of the list until it is added', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ARCH, account);
  await signIn(otherDevice, ARCH, account);
  const said = alerts(otherDevice);
  await openStep(page, '3.2');
  const name = 'Prompt injection via email ' + Date.now().toString(36);
  await page.locator('#secx_new_name').click();
  await page.locator('#secx_new_name').pressSequentially(name, { delay: 25 });   // and stays in the box

  await openStep(otherDevice, '3.2');
  const addB = otherDevice.getByRole('button', { name: '+ Add Test' });
  await expect(addB).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.locator('#secx_new_name')).toBeDisabled();
  await expect(otherDevice.locator('.collab-lock-mark').first()).toContainText('is editing');
  await otherDevice.evaluate(() => ARC.secAddCustom());   // a write that gets past the paint is refused by name
  expect(said.join(' | ')).toMatch(/is editing/);

  await page.getByRole('button', { name: '+ Add Test' }).click();
  await expect(addB).toBeEnabled({ timeout: 30_000 });
  await expect(otherDevice.getByText(name).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => ((await serverValue(page, 'ai-architecture', 'securityTestsX')) || []).filter((t) => t.name === name).length, { timeout: 20_000 }).toBe(1);
});

test('"+ Add an API" on 2.3: the register is the adder\'s while the new card is open', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ARCH, account);
  await signIn(otherDevice, ARCH, account);
  const said = alerts(otherDevice);
  await openStep(page, '2.3');
  await page.getByRole('button', { name: '+ Add an API' }).click();
  await page.waitForTimeout(6_000);   // and does not type

  await openStep(otherDevice, '2.3');
  const addB = otherDevice.getByRole('button', { name: '+ Add an API' });
  await expect(addB).toBeDisabled({ timeout: 30_000 });
  await page.waitForTimeout(12_000);   // past the click's hold: the open card is what keeps it now
  await expect(addB).toBeDisabled();
  expect(await otherDevice.evaluate(() => ARC.addComponent('integrations', { name: 'Sneaked in' }))).toBeNull();
  expect(said.join(' | ')).toMatch(/is editing/);

  await openStep(page, '2.2');   // the adder leaves the page with the new card: the lock goes
  await expect(addB).toBeEnabled({ timeout: 30_000 });
  expect(await otherDevice.evaluate(() => (data.integrations || []).some((c) => c.name === 'Sneaked in'))).toBe(false);
});

test('Architecture 3.2 (AR-04): a fix and a new failure logged at the same time both stay, and the newer one decides', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ARCH, account);
  await signIn(otherDevice, ARCH, account);
  await openStep(page, '3.2');
  await openStep(otherDevice, '3.2');
  page.on('dialog', (d) => d.accept().catch(() => {})); otherDevice.on('dialog', (d) => d.accept().catch(() => {}));
  const rec = () => serverValue(page, 'ai-architecture', 'securityTests.0');
  // an open item: the first area failed, its remediation not done
  await page.evaluate(() => { data.securityTests = data.securityTests || []; data.securityTests[0] = { status: 'Fail', findings: 'Shared service key', severity: 'Critical' }; Store.commit('securityTests'); saveData(); });
  await expect.poll(async () => ((await rec()) || {}).status, { timeout: 30_000 }).toBe('Fail');
  await expect.poll(() => otherDevice.evaluate(() => ((data.securityTests || [])[0] || {}).status), { timeout: 30_000 }).toBe('Fail');
  await page.waitForTimeout(13_000);
  // B marks it fixed; a moment later A logs a new failure for the same area (neither page has the other's change yet)
  await otherDevice.evaluate(() => ARC.fldSave('sec_remStatus_0', 'Done'));
  await page.waitForTimeout(300);
  await page.evaluate(() => { data.securityTests[0].findings = 'The key came back after rotation'; ARC.logNewFailure('sec', '0'); });
  await expect.poll(async () => (((await rec()) || {}).history || []).map((e) => e.kind).sort().join(','), { timeout: 30_000 }).toBe('failed,fixed');
  await expect.poll(() => otherDevice.evaluate(() => ARC.remStatusOf((data.securityTests || [])[0])), { timeout: 30_000 }).toBe('');
  expect(await page.evaluate(() => ARC.remStatusOf((data.securityTests || [])[0]))).toBe('');
  // marking it fixed again afterwards closes it, with a third entry
  await page.waitForTimeout(13_000);
  await otherDevice.evaluate(() => ARC.fldSave('sec_remStatus_0', 'Done'));
  await expect.poll(async () => { const t = (await rec()) || {}; return (t.history || []).length + ':' + t.remStatus; }, { timeout: 30_000 }).toBe('3:Done');
  await expect.poll(() => page.evaluate(() => ARC.remStatusOf((data.securityTests || [])[0])), { timeout: 30_000 }).toBe('Done');
  await page.evaluate(() => { data.securityTests[0] = {}; Store.commit('securityTests'); saveData(); });
});

test('Architecture 1.2 (AR-05): one person at a time sets the Review Board grid, and an activity keeps one Accountable person', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ARCH, account);
  await signIn(otherDevice, ARCH, account);
  await openStep(page, '1.2');
  await openStep(otherDevice, '1.2');
  const saidB = []; otherDevice.on('dialog', (d) => { saidB.push(d.message()); d.accept().catch(() => {}); });
  const saidA = []; page.on('dialog', (d) => { saidA.push(d.message()); d.accept().catch(() => {}); });
  const row = async () => { const g = ((await serverValue(page, 'ai-architecture', 'rbRaci')) || {}).grid || {}; return Object.keys(g).filter((k) => k.indexOf('ar05_') === 0 && g[k]).sort().map((k) => k.slice(5) + ':' + g[k]).join(' '); };
  await page.evaluate(() => { ARC.rbEnsure ? ARC.rbEnsure() : null; data.rbRaci = data.rbRaci || { activities: [], grid: {} }; data.rbRaci.activities = (data.rbRaci.activities || []).filter((a) => a.id !== 'ar05').concat([{ id: 'ar05', name: 'AR-05 activity' }]); data.rbRaci.grid = data.rbRaci.grid || {}; data.rbRaci.grid.ar05_x = 'A'; data.rbRaci.grid.ar05_y = 'R'; Store.commit('rbRaci'); saveData(); });
  await expect.poll(row, { timeout: 30_000 }).toBe('x:A y:R');
  await expect.poll(() => otherDevice.evaluate(() => (((data.rbRaci || {}).grid) || {}).ar05_x || ''), { timeout: 30_000 }).toBe('A');
  // A moves y on to Accountable (asked, and accepts); B, a moment later, is told A is in the grid
  await page.evaluate(() => ARC.rbCycle('ar05', 'y'));
  await expect.poll(() => page.evaluate(() => data.rbRaci.grid.ar05_y), { timeout: 15_000 }).toBe('A');
  await otherDevice.evaluate(() => ARC.rbCycle('ar05', 'z'));
  await expect.poll(() => saidB.join(' | '), { timeout: 15_000 }).toMatch(/is editing the Review Board grid/);
  expect(saidA.join(' | ')).toMatch(/one Accountable person/);
  await expect.poll(row, { timeout: 30_000 }).toBe('x:R y:A');
  // tidy
  await page.evaluate(() => { data.rbRaci.activities = data.rbRaci.activities.filter((a) => a.id !== 'ar05'); Object.keys(data.rbRaci.grid).forEach((k) => { if (k.indexOf('ar05_') === 0) delete data.rbRaci.grid[k]; }); Store.commit('rbRaci'); saveData(); });
});
