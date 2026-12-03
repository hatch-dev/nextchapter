// @ts-check
/* ─────────────────────────────────────────────────────────────
   gov-list-locks.spec.js — a list you add to locks as one section
   ─────────────────────────────────────────────────────────────
   Governance's risk register, AI inventory and compliance register
   were locked one entry at a time, and the Add form only while the
   cursor was in a box. So two people could be in one list at once and
   save over each other (user testing, 2 Dec 2026: "Add New Risk" on
   1.3, and the same risks on 2.5). Now each list locks as ONE section,
   wherever it appears (the program's lockScope hook, js/app.js):
   somebody adding or editing an entry keeps everyone else out of all
   of it, on 1.3, 2.5 and the portfolios alike, until they finish.

   Two browsers with no shared storage, the owner signed in on both, as
   collaboration.spec.js does: edit locks are per tab, not per person.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const GOVERNANCE = process.env.PW_GOV_PATH || 'enterprises/responsible-ai-governance';
const ADD_RISK = { name: '+ Add Internal Risk' };

/** Go to a step the way the app does (a step's URL opens Home on a first visit). */
async function openStep(page, step) {
  await page.evaluate((s) => go('step', s), step);
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step ' + step);
}

/** Add a risk through the 1.3 form and wait until it is on the server. Returns its id. */
async function addRisk(page, name) {
  await openStep(page, '1.3');
  await page.getByRole('button', ADD_RISK).click();
  await page.locator('#rf_name').fill(name);
  await page.locator('#rf_description').fill('What could happen to ' + name);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#rf_name')).toHaveCount(0);
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'risks')) || []).some((r) => r.name === name), { timeout: 20_000 }).toBe(true);
  return page.evaluate((n) => data.risks.find((r) => r.name === n).id, name);
}

/** Collect the alerts a page raises (Playwright dismisses them; this keeps their text). */
function alerts(page) {
  const said = [];
  page.on('dialog', (d) => { said.push(d.message()); d.dismiss().catch(() => {}); });
  return said;
}

test('every lock on an entry of these lists is the whole list\'s', async ({ page, account }) => {
  await signIn(page, GOVERNANCE, account);
  const keys = await page.evaluate(() => ({
    rf: idToRecordKey('rf_name'), rce: idToRecordKey('rce_r-12_name'), pfrs: idToRecordKey('pfrs_r-12_L'), pfsg: idToRecordKey('pfsg_r-12_T'), escWhat: idToRecordKey('esc_what'), escRow: idToRecordKey('esc_0'), mgp: idToRecordKey('mgp_name_1'), mga: idToRecordKey('mga_act_1'), mnic: idToRecordKey('mnic_name_1'),
    sf: idToRecordKey('sf_name'), ng: idToRecordKey('ng_name'), pt: idToRecordKey('pt_0_name'),
    scope: [lockScope('risks::r-1'), lockScope('systems::s-1'), lockScope('regimes::g-1'), lockScope('roster::x'), lockScope('ethicalFramework')],
  }));
  expect(keys).toEqual({
    rf: 'risks', rce: 'risks', pfrs: 'risks', pfsg: 'risks', escWhat: 'risks', escRow: 'ethicalFramework', mgp: 'risks', mga: 'risks', mnic: 'risks', sf: 'systems', ng: 'regimes', pt: 'assessmentBattery',
    scope: ['risks', 'systems', 'regimes', 'roster::x', 'ethicalFramework'],
  });
});

test('"Add New Risk" on 1.3 keeps a colleague out of the register, on 1.3 and on 2.5', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const first = 'Quoting drift ' + Date.now().toString(36);
  const id = await addRisk(page, first);
  const said = alerts(otherDevice);

  // A opens the form and does not type yet: the register is theirs from the click.
  await page.getByRole('button', ADD_RISK).click();
  await expect(page.locator('#rf_name')).toBeEnabled();

  // B on 1.3: the Add buttons are greyed out under the lock line, and the register's own boxes too.
  await openStep(otherDevice, '1.3');
  await expect(otherDevice.getByRole('button', ADD_RISK)).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.locator('.collab-lock-mark').first()).toContainText('is editing');
  await expect(otherDevice.locator('#rf_name')).toHaveCount(0);
  // A forced click (the button greyed out a beat late) is refused by name, and no form opens.
  await otherDevice.evaluate(() => RG.showRiskForm('internal'));
  expect(said.join(' | ')).toMatch(/is editing/);
  await expect(otherDevice.locator('#rf_name')).toHaveCount(0);

  // B on 2.5: the same risk's boxes are read-only, and a write to it is refused and changes nothing.
  await openStep(otherDevice, '2.5');
  await otherDevice.evaluate((rid) => { UI.expanded['idc_' + rid] = true; render(); }, id);
  await expect(otherDevice.locator('#rce_' + id + '_name')).toBeDisabled({ timeout: 30_000 });
  said.length = 0;
  await otherDevice.evaluate((rid) => RG.rcFld(rid, 'name', 'Overwritten'), id);
  expect(said.join(' | ')).toMatch(/is editing/);
  expect(await otherDevice.evaluate((rid) => data.risks.find((r) => r.id === rid).name, id)).toBe(first);

  // A saves a second risk: the form closes, the lock goes, and B is back in, seeing both.
  const second = 'Vendor model swap ' + Date.now().toString(36);
  await page.locator('#rf_name').fill(second);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(otherDevice.locator('#rce_' + id + '_name')).toBeEnabled({ timeout: 30_000 });
  await openStep(otherDevice, '1.3');
  await expect(otherDevice.getByText(second).first()).toBeVisible({ timeout: 30_000 });
  await expect(otherDevice.getByRole('button', ADD_RISK)).toBeEnabled();
  await otherDevice.getByRole('button', ADD_RISK).click();
  await expect(otherDevice.locator('#rf_name')).toBeEnabled();
  // ...and now it is A who is kept out.
  await expect(page.getByRole('button', ADD_RISK)).toBeDisabled({ timeout: 30_000 });
});

test('editing a risk on 2.5 keeps a colleague from adding one on 1.3', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const id = await addRisk(page, 'Bias in screening ' + Date.now().toString(36));

  await openStep(page, '2.5');
  await page.evaluate((rid) => { UI.expanded['idc_' + rid] = true; render(); }, id);
  const box = page.locator('#rce_' + id + '_domain');
  await box.click();
  await box.pressSequentially('Technical', { delay: 30 });   // and stays in the box

  await openStep(otherDevice, '1.3');
  await expect(otherDevice.getByRole('button', ADD_RISK)).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.locator('.collab-lock-mark').first()).toContainText('is editing');

  await box.blur();   // leaves the register: the lock goes
  await expect(otherDevice.getByRole('button', ADD_RISK)).toBeEnabled({ timeout: 30_000 });
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id)?.domain, { timeout: 20_000 }).toBe('Technical');
});

test('two people pressing "Add New Risk" at the same moment: one gets the form, the other is kept out', async ({ page, otherDevice, account }) => {
  test.setTimeout(120_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  await openStep(page, '1.3');
  await openStep(otherDevice, '1.3');
  alerts(page); alerts(otherDevice);
  await Promise.all([page.getByRole('button', ADD_RISK).click(), otherDevice.getByRole('button', ADD_RISK).click()]);
  // Within a beat the server has picked one: that one's boxes are live, the other's are read-only or never opened.
  await expect.poll(async () => {
    const live = async (p) => (await p.locator('#rf_name').count()) > 0 && (await p.locator('#rf_name').isEnabled());
    return [await live(page), await live(otherDevice)].filter(Boolean).length;
  }, { timeout: 30_000 }).toBe(1);
});

test('the AI inventory (1.2) and the compliance register (1.4) lock the same way', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);

  await openStep(page, '1.2');
  await page.getByRole('button', { name: '+ Add System' }).first().click();
  await expect(page.locator('#sf_name')).toBeEnabled();
  await openStep(otherDevice, '1.2');
  await expect(otherDevice.getByRole('button', { name: '+ Add System' }).first()).toBeDisabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Cancel' }).first().click();   // closing the form lets go
  await expect(otherDevice.getByRole('button', { name: '+ Add System' }).first()).toBeEnabled({ timeout: 30_000 });

  await openStep(page, '1.4');
  await page.getByRole('button', { name: 'Add a regime' }).click();
  await expect(page.locator('#ng_name')).toBeEnabled();
  await openStep(otherDevice, '1.4');
  await expect(otherDevice.getByRole('button', { name: 'Add a regime' })).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.locator('#ng_name')).toHaveCount(0);
});

test('1.1\'s partner rows: typing in one greys out "+ Add a partner" and × for a colleague', async ({ page, otherDevice, account }) => {
  test.setTimeout(120_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  await openStep(page, '1.1');
  await page.getByRole('button', { name: '+ Add a partner' }).click();
  const box = page.locator('#pt_0_name');
  await box.click();
  await box.pressSequentially('Glass supplier', { delay: 30 });   // and stays in the box

  await openStep(otherDevice, '1.1');
  await expect(otherDevice.getByRole('button', { name: '+ Add a partner' })).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.getByRole('button', { name: '×' }).first()).toBeDisabled();
  await expect(otherDevice.locator('#pt_0_name')).toBeDisabled();

  await box.blur();   // leaves the section: the lock goes
  await expect(otherDevice.getByRole('button', { name: '+ Add a partner' })).toBeEnabled({ timeout: 30_000 });
});

test('G-01: a Rapid Risk Screen scored and not yet confirmed keeps the register until Confirm', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const id = await addRisk(page, 'Rapid screen race ' + Date.now().toString(36));
  for (const p of [page, otherDevice]) {
    await openStep(p, '1.3');
    await p.evaluate((rid) => { UI.expanded['idc_' + rid] = true; render(); }, id);
    await expect(p.locator('#pfrs_' + id + '_L')).toBeVisible({ timeout: 30_000 });
  }
  // The Add form's click hold (12 s) must be over first, or it, not the open screen, keeps the lock.
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  // A scores all three (each change repaints) and leaves the boxes for the Confirm button, without pressing it.
  for (const [k, v] of [['L', '3'], ['I', '4'], ['T', '2']]) {
    const b = page.locator('#pfrs_' + id + '_' + k);
    await b.click({ position: { x: 7, y: 10 } });
    await b.fill(v);
    await b.press('Tab');
  }
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await expect(otherDevice.locator('#pfrs_' + id + '_L')).toBeDisabled({ timeout: 30_000 });
  // Well past the old release (at once, then B's next look at the locks): still A's, and B's boxes stay read-only.
  await page.waitForTimeout(12000);
  await expect(otherDevice.locator('#pfrs_' + id + '_L')).toBeDisabled();
  await expect(otherDevice.locator('.collab-lock-mark').first()).toContainText('is editing');
  // A confirms: the score is stored, the lock goes, and B is back in, seeing A's score.
  await page.getByRole('button', { name: 'Confirm Score' }).click();
  await expect.poll(async () => { const r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {}; return [r.litL, r.litI, r.litT].join('/'); }, { timeout: 20_000 }).toBe('3/4/2');
  await expect(otherDevice.locator('#pfrs_' + id + '_L')).toBeEnabled({ timeout: 30_000 });
  await expect(otherDevice.locator('#pfrs_' + id + '_L')).toHaveValue('3');

  // A drafts again and leaves the page without confirming: the lock goes with the page.
  const a = page.locator('#pfrs_' + id + '_L');
  await a.click({ position: { x: 7, y: 10 } }); await a.fill('1'); await a.press('Tab');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await expect(otherDevice.locator('#pfrs_' + id + '_L')).toBeDisabled({ timeout: 30_000 });
  await page.evaluate(() => go('home'));
  await expect(otherDevice.locator('#pfrs_' + id + '_L')).toBeEnabled({ timeout: 30_000 });
  // B re-scores and confirms.
  const b = otherDevice.locator('#pfrs_' + id + '_T');
  await b.click({ position: { x: 7, y: 10 } }); await b.fill('5'); await b.press('Tab');
  await otherDevice.getByRole('button', { name: 'Confirm Re-score' }).click();
  await expect.poll(async () => { const r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {}; return [r.litL, r.litI, r.litT].join('/'); }, { timeout: 20_000 }).toBe('3/4/5');
  // A comes back: B's stored score shows, not A's old draft, and there is nothing to confirm over it.
  await expect.poll(() => page.evaluate((rid) => (data.risks.find((r) => r.id === rid) || {}).litT, id), { timeout: 30_000 }).toBe(5);
  await openStep(page, '1.3');
  await page.evaluate((rid) => { UI.expanded['idc_' + rid] = true; render(); }, id);
  await expect(page.locator('#pfrs_' + id + '_L')).toHaveValue('3');
  await expect(page.locator('#pfrs_' + id + '_T')).toHaveValue('5');
  expect(await page.evaluate((rid) => !!(UI.rapidDraft || {})[rid], id)).toBe(false);
});

test('G-02/G-03/G-04: a management plan being written keeps a colleague from escalating the risk until it is saved', async ({ page, otherDevice, account }) => {
  test.setTimeout(240_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const name = 'Plan vs escalation ' + Date.now().toString(36);
  const id = await addRisk(page, name);
  // Into Manage, as 2.5's Advance and Assess's Confirm (classify as Manage) leave it.
  await page.evaluate((rid) => { const r = data.risks.find((x) => x.id === rid); r.litL = 3; r.litI = 4; r.litT = 3; r.selection = { decision: 'advance' }; r.assessRec = { litL: 3, litI: 4, litT: 3, classification: 'manage', plan: '', at: Date.now() }; r.classification = 'manage'; r.status = 'assessed'; saveData(); }, id);
  await expect.poll(async () => (((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id) || {}).classification, { timeout: 20_000 }).toBe('manage');
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  const said = alerts(page);
  for (const p of [page, otherDevice]) {
    await p.evaluate(() => go('portfolio', 'manage'));
    await expect.poll(() => p.evaluate((rid) => (data.risks || []).some((r) => r.id === rid && r.classification === 'manage'), id), { timeout: 30_000 }).toBe(true);
    await p.evaluate((rid) => RG.openMgLanding(rid), id);
  }
  // B starts a management plan (once B's page has A's add, and the register is free) and pauses out of the boxes.
  await expect.poll(() => otherDevice.evaluate(() => !Collab.lockedByOther('risks')), { timeout: 30_000 }).toBe(true);
  await otherDevice.locator('div[onclick*="pfAddMgPlan"]').first().click();
  await otherDevice.locator('[id^="mgp_name_"]').fill('Contain the drift');
  await otherDevice.locator('body').click({ position: { x: 5, y: 5 } });
  // A's Escalate is refused by name and opens no form; a forced save is refused too.
  await page.waitForTimeout(6000);
  await expect(page.getByRole('button', { name: 'Escalate', exact: true }).first()).toBeDisabled({ timeout: 30_000 });
  await expect(page.locator('div[onclick*="pfAddMgPlan"]').first()).toHaveAttribute('data-collab-locked', '1');
  await page.evaluate((rid) => RG.toggleEscalate(rid), id);   // a click that got there before the button greyed out
  await expect.poll(() => said.join(' | '), { timeout: 10_000 }).toMatch(/is editing/);
  await expect(page.locator('#esc_what')).toHaveCount(0);
  // Well past the old release: B's card is still there, still B's.
  await page.waitForTimeout(8000);
  await expect(otherDevice.locator('[id^="mgp_name_"]')).toHaveValue('Contain the drift');
  // B finishes and saves: the plan is stored and the register is free again.
  await otherDevice.locator('[id^="mgp_type_"]').selectOption('prevention');
  await otherDevice.getByRole('button', { name: 'Save plan' }).click();
  await expect.poll(async () => ((((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id) || {}).mgmtPlan || { plans: [] }).plans.map((p) => p.name).join(','), { timeout: 20_000 }).toBe('Contain the drift');
  // Now A escalates; the Escalate form holds the register (B cannot open a card meanwhile).
  await expect.poll(async () => { await page.getByRole('button', { name: 'Escalate', exact: true }).first().click(); return page.locator('#esc_what').count(); }, { timeout: 40_000, intervals: [3000] }).toBe(1);
  await page.locator('#esc_what').fill('Customers report escapes');
  await page.locator('#esc_lead').fill('On-call lead');
  const saidB = alerts(otherDevice);
  await expect.poll(async () => { await otherDevice.evaluate((rid) => RG.pfAddMgPlan(rid), id); return saidB.join(' | '); }, { timeout: 30_000, intervals: [2000] }).toMatch(/is editing/);
  page.removeAllListeners('dialog');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Escalate', exact: true }).last().click();
  // Both land: the escalation and B's plan.
  await expect.poll(async () => { const r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {}; return !!r.escalation + ' ' + ((r.mgmtPlan || {}).plans || []).length; }, { timeout: 20_000 }).toBe('true 1');
});

test('G-05: a system\'s exit (or removal) waits while a colleague is editing one of its risks', async ({ page, otherDevice, account }) => {
  test.setTimeout(240_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const id = await addRisk(page, 'Retiring system risk ' + Date.now().toString(36));
  // A system in shutdown (its exit decided) with this risk attached.
  const sid = await page.evaluate((rid) => { const s = { id: 'sys-g05-' + Date.now().toString(36), name: 'Line scanner', exitDecision: { rationale: 'Replaced', by: 'Tester', at: Date.now() } }; data.systems = (data.systems || []).concat([s]); data.risks.find((r) => r.id === rid).systemId = s.id; saveData(); return s.id; }, id);
  await expect.poll(async () => (((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id) || {}).systemId, { timeout: 20_000 }).toBe(sid);
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now() && !_heldLock), { timeout: 30_000 }).toBe(true);
  // B edits the risk's description and stays in the box.
  await expect.poll(() => otherDevice.evaluate((rid) => (data.risks || []).some((r) => r.id === rid), id), { timeout: 30_000 }).toBe(true);
  await openStep(otherDevice, '1.3');
  await otherDevice.evaluate((rid) => { UI.expanded['idc_' + rid] = true; render(); }, id);
  const box = otherDevice.locator('#rce_' + id + '_description');
  await expect(box).toBeEnabled({ timeout: 30_000 });
  await box.click();
  await box.press('End');
  await box.pressSequentially(' Seen on two shifts.', { delay: 30 });
  await expect.poll(() => page.evaluate(() => !!Collab.lockedByOther('risks')), { timeout: 30_000 }).toBe(true);
  // A marks the exit executed, and tries removing the system: both refused by name, nothing changes.
  const said = [];
  page.on('dialog', (d) => { said.push(d.message()); if (d.type() === 'confirm') d.accept().catch(() => {}); else d.dismiss().catch(() => {}); });
  await page.evaluate((s) => RG.completeExit(s), sid);
  await page.evaluate((s) => RG.removeSystem(s), sid);
  expect(said.filter((m) => /is editing/.test(m)).length).toBe(2);
  expect(said.join(' | ')).not.toMatch(/Mark the exit executed|Remove /);
  let r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {};
  expect([!!r.resolution, r.systemId]).toEqual([false, sid]);
  // B finishes; then the exit goes through and the risk archives with B's edit in it.
  await box.blur();
  await expect.poll(async () => (((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {}).description || '', { timeout: 20_000 }).toMatch(/Seen on two shifts\./);
  await expect.poll(async () => { await page.evaluate((s) => RG.completeExit(s), sid); return ((((await serverValue(page, 'ai-governance', 'systems')) || []).find((s) => s.id === sid) || {}).exitDecision || {}).completedAt ? 'done' : 'not yet'; }, { timeout: 60_000, intervals: [3000] }).toBe('done');
  r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {};
  expect([(r.resolution || {}).type, /Seen on two shifts\./.test(r.description || '')]).toEqual(['retired with the system', true]);
});

test('G-06: a decision being made on 2.5 (Advance or Defer) keeps a colleague from deciding the same risk', async ({ page, otherDevice, account }) => {
  test.setTimeout(240_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const id = await addRisk(page, 'Decide once ' + Date.now().toString(36));
  // Screened and its score reviewed (the only Identify risk), so Advance and Defer are open.
  await page.evaluate((rid) => { const r = data.risks.find((x) => x.id === rid); r.litL = 3; r.litI = 3; r.litT = 3; r.scoreReviewed = { by: 'Tester', at: Date.now() }; saveData(); }, id);
  await expect.poll(async () => !!((((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id) || {}).scoreReviewed), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now() && !_heldLock), { timeout: 30_000 }).toBe(true);
  for (const p of [page, otherDevice]) {
    await expect.poll(() => p.evaluate((rid) => !!((data.risks || []).find((r) => r.id === rid) || {}).scoreReviewed, id), { timeout: 30_000 }).toBe(true);
    await openStep(p, '2.5');
    await p.evaluate((rid) => { UI.expanded['idc_' + rid] = true; render(); }, id);
    await expect(p.getByRole('button', { name: 'Advance', exact: true })).toBeEnabled({ timeout: 30_000 });
  }
  // A presses Advance and does not type yet: the register is A's from the click.
  await page.getByRole('button', { name: 'Advance', exact: true }).click();
  await expect(page.locator('#ce_owner')).toBeVisible();
  await page.locator('.modal h3').click();   // the cursor stays out of the box
  await expect(otherDevice.getByRole('button', { name: 'Defer', exact: true })).toBeDisabled({ timeout: 30_000 });
  const said = alerts(otherDevice);
  await otherDevice.evaluate((rid) => RG.openCeremonyEditor(rid, 'defer'), id);   // a click that beat the greying out
  expect(said.join(' | ')).toMatch(/is editing/);
  await expect(otherDevice.locator('#ce_trigger')).toHaveCount(0);
  // Well past the old ~4 s release: still A's.
  await page.waitForTimeout(10000);
  await expect(otherDevice.getByRole('button', { name: 'Defer', exact: true })).toBeDisabled();
  // A decides; one decision is on the record.
  await page.locator('#ce_owner').fill('Risk owner A');
  await page.locator('.modal').getByRole('button', { name: 'Yes', exact: true }).click();
  await expect.poll(async () => { const r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === id) || {}; return (r.selection || {}).decision + ' ' + (r.history || []).filter((h) => h.kind === 'selection').length; }, { timeout: 20_000 }).toBe('advance 0');
});

test('G-07: a scoping judgment not yet recorded keeps a colleague out of the regime until it is recorded', async ({ page, otherDevice, account }) => {
  test.setTimeout(240_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const gid = 'reg-g07-' + Date.now().toString(36);
  await page.evaluate((g) => { data.regimes = (data.regimes || []).concat([{ id: g, name: 'Scoping race regime', type: 'regulation', summary: '', obligations: [] }]); saveData(); }, gid);
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'regimes')) || []).some((g) => g.id === gid), { timeout: 20_000 }).toBe(true);
  for (const p of [page, otherDevice]) {
    await expect.poll(() => p.evaluate((g) => (data.regimes || []).some((x) => x.id === g), gid), { timeout: 30_000 }).toBe(true);
    await openStep(p, '2.4');
    await p.evaluate((g) => { UI.regOpen = g; render(); }, gid);
    await expect(p.locator('#rg_reason')).toBeVisible({ timeout: 30_000 });
  }
  const record = (p) => p.getByRole('button', { name: 'Record the scoping judgment' }).first();
  // A picks a judgment, writes a reason, and leaves the boxes without recording.
  await page.locator('#rg_judgment').selectOption('investigate');
  await page.locator('#rg_reason').fill('Unclear whether our QC counts');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await expect(otherDevice.locator('#rg_reason')).toBeDisabled({ timeout: 30_000 });
  await expect(record(otherDevice)).toBeDisabled();
  // Well past the old ~4 s release: still A's; a forced Record from B is refused by name.
  await page.waitForTimeout(10000);
  await expect(otherDevice.locator('#rg_reason')).toBeDisabled();
  const said = alerts(otherDevice);
  await otherDevice.evaluate((g) => RG.setScoping(g), gid);
  expect(said.join(' | ')).toMatch(/is editing/);
  await expect(page.locator('#rg_reason')).toHaveValue('Unclear whether our QC counts');
  // A records: the judgment on the record is A's own, and B is back in.
  await record(page).click();
  await expect.poll(async () => { const g = ((await serverValue(page, 'ai-governance', 'regimes')) || []).find((x) => x.id === gid) || {}; return JSON.stringify([(g.scoping || {}).judgment, (g.scoping || {}).reason]); }, { timeout: 20_000 }).toBe(JSON.stringify(['investigate', 'Unclear whether our QC counts']));
  // Recording takes no lock of its own: B is back within a few seconds, not after a 12 s click hold.
  await expect(otherDevice.locator('#rg_reason')).toBeEnabled({ timeout: 8_000 });
});

test('G-12: two people logging a monitoring check on the same indicator take turns, and both checks are kept', async ({ page, otherDevice, account }) => {
  test.setTimeout(240_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const id = await addRisk(page, 'Monitored ' + Date.now().toString(36));
  await page.evaluate((rid) => { const r = data.risks.find((x) => x.id === rid); Object.assign(r, { litL: 2, litI: 2, litT: 2, selection: { decision: 'advance' }, assessRec: { classification: 'monitor', at: Date.now() }, classification: 'monitor', status: 'assessed', monitorPlan: { monitor: 'Owner', frequency: 'review', indicators: [{ indicator: 'Escape rate', owner: 'Owner', threshold: 'Above 2', checks: [] }] } }); saveData(); }, id);
  const checks = async () => (((((((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id) || {}).monitorPlan || {}).indicators || [])[0] || {}).checks || []).map((c) => c.note);
  await expect.poll(async () => ((((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === id) || {}).classification), { timeout: 20_000 }).toBe('monitor');
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now() && !_heldLock), { timeout: 30_000 }).toBe(true);
  for (const p of [page, otherDevice]) {
    await expect.poll(() => p.evaluate((rid) => ((data.risks || []).find((r) => r.id === rid) || {}).classification, id), { timeout: 30_000 }).toBe('monitor');
    await p.evaluate(() => go('portfolio', 'manage'));
    await p.evaluate((rid) => { RG.openMnLanding(rid); RG.pfFocusOpen(rid, 'mnplan', -2); UI.expanded['indt_' + rid + '_0'] = true; render(); }, id);
    await expect(p.getByRole('button', { name: 'Record check' })).toBeEnabled({ timeout: 30_000 });
  }
  // A opens the check form: B's Record check greys out, and a forced open is refused by name.
  await page.getByRole('button', { name: 'Record check' }).click();
  await expect(page.locator('#ck_note_' + id + '_0')).toBeVisible();
  await expect(otherDevice.getByRole('button', { name: 'Record check' })).toBeDisabled({ timeout: 30_000 });
  const said = alerts(otherDevice);
  await otherDevice.evaluate((rid) => RG.openCheck(rid, 0), id);
  expect(said.join(' | ')).toMatch(/is editing/);
  await expect(otherDevice.locator('#ck_note_' + id + '_0')).toHaveCount(0);
  // Still A's while A writes the note slowly (past the old focus-only release).
  await page.locator('#ck_note_' + id + '_0').fill('A: 1.4 per 1,000');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(8000);
  await expect(otherDevice.getByRole('button', { name: 'Record check' })).toBeDisabled();
  await page.getByRole('button', { name: 'Log check' }).click();
  await expect.poll(checks, { timeout: 20_000 }).toEqual(['A: 1.4 per 1,000']);
  // A's form closed with the log; B is back in and logs theirs; both are kept.
  await expect(page.locator('#ck_note_' + id + '_0')).toHaveCount(0);
  await expect(otherDevice.getByRole('button', { name: 'Record check' })).toBeEnabled({ timeout: 30_000 });
  await otherDevice.getByRole('button', { name: 'Record check' }).click();
  await otherDevice.locator('#ck_note_' + id + '_0').fill('B: no escapes');
  await otherDevice.getByRole('button', { name: 'Log check' }).click();
  await expect.poll(checks, { timeout: 20_000 }).toEqual(['A: 1.4 per 1,000', 'B: no escapes']);
});
