// @ts-check
/* ─────────────────────────────────────────────────────────────
   er-pl-list-locks.spec.js — Executive Readiness and the Innovation
   Pipeline: a list you add to locks as one section
   ─────────────────────────────────────────────────────────────
   As Governance's, Architecture's and Culture's (2 Dec 2026).
     · The Pipeline's use-case list (data.ideas) was locked one idea at
       a time, and the Use Case Idea Card took no lock at all (ic_ mapped
       to nothing), so two people could add ideas at once. It now locks
       as one section, the card holds it while it is open, and "+ New
       Idea" greys out for everyone else.
     · Executive Readiness already locked its shared lists whole; its Add
       buttons now grey out under a colleague's lock, and the principles
       and saved chart states check the lock before writing.

   Two browsers with no shared storage, the owner signed in on both.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const PL = process.env.PW_PIPELINE_PATH || 'enterprises/innovation-pipeline';
const ER = 'enterprises/executive-readiness';

async function openStep(page, step) {
  await page.evaluate((s) => go('step', s), step);
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step ' + step);
}
function alerts(page) {
  const said = [];
  page.on('dialog', (d) => { said.push(d.message()); d.dismiss().catch(() => {}); });
  return said;
}

test('Pipeline: an idea\'s lock is the list\'s; the one-per-use-case records keep theirs; the idea card locks the list', async ({ page, account }) => {
  await signIn(page, PL, account);
  expect(await page.evaluate(() => [lockScope('ideas::3'), lockScope('assessments::3'), lockScope('projects::2'), idToRecordKey('ic_name'), idToRecordKey('bsic_4_name')]))
    .toEqual(['ideas', 'assessments::3', 'projects::2', 'ideas', 'ideas']);
});

test('Pipeline 1.2: "+ New Idea" keeps a colleague out of the use-case list while the card is open', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  const said = alerts(otherDevice);
  await openStep(page, '1.2');
  await page.getByRole('button', { name: '+ New Idea' }).click();
  await page.locator('#ic_name').fill('Claims triage assistant');

  await openStep(otherDevice, '1.2');
  const addB = otherDevice.getByRole('button', { name: '+ New Idea' });
  await expect(addB).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.locator('.collab-lock-mark').first()).toContainText('is editing');
  await page.waitForTimeout(14_000);   // past the click's 12 s: the open card is what keeps it now
  await expect(addB).toBeDisabled();
  await otherDevice.evaluate(() => openIdeaForm(null));   // forced past the paint: refused by name, no card opens
  expect(said.join(' | ')).toMatch(/is editing/);
  await expect(otherDevice.locator('#ic_name')).toHaveCount(0);

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(addB).toBeEnabled({ timeout: 30_000 });
  await expect.poll(async () => ((await serverValue(page, 'pipeline', 'ideas')) || []).map((i) => i && i.name), { timeout: 20_000 }).toContain('Claims triage assistant');
});

test('Pipeline 3.3 (P-02): a project a colleague is entering cannot be advanced to Development', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  const said = alerts(otherDevice);
  await openStep(page, '3.3');
  await openStep(otherDevice, '3.3');
  const before = (await serverValue(page, 'pipeline', 'expSelected')) || [];
  await page.evaluate(() => Collab.acquire('projects::2'));   // what focusing the project's start date does
  await expect.poll(() => otherDevice.evaluate(() => !!Collab.lockedByOther('projects::2')), { timeout: 30_000 }).toBe(true);
  await otherDevice.evaluate(() => advanceWithGates(2));        // forced past the greyed-out button
  expect(said.join(' | ')).toMatch(/is editing/);
  await otherDevice.waitForTimeout(2_000);
  expect((await serverValue(page, 'pipeline', 'expSelected')) || []).toEqual(before);
  expect(await otherDevice.evaluate(() => (data.expSelected || []).indexOf(2))).toBe(before.indexOf(2));
});

test('Pipeline 4.4 (P-04): pressing Buy / Sell / Hold holds the review, so a colleague on Navigate cannot flip it back', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  const said = alerts(otherDevice);
  await openStep(page, '4.4');
  await otherDevice.evaluate(() => go('review'));
  await expect.poll(() => otherDevice.evaluate(() => typeof setReviewDecision === 'function')).toBe(true);
  await page.evaluate(() => { const it = ((data.review || {}).items || {})[0]; if (it && it.decision === 'buy') delete it.decision; setReviewDecision(0, 'buy'); });
  await expect.poll(() => otherDevice.evaluate(() => !!Collab.lockedByOther('review')), { timeout: 30_000 }).toBe(true);
  await otherDevice.evaluate(() => setReviewDecision(0, 'hold'));
  expect(said.join(' | ')).toMatch(/is editing/);
  await expect.poll(async () => (((await serverValue(page, 'pipeline', 'review')) || {}).items || {})[0]?.decision, { timeout: 20_000 }).toBe('buy');
});

test('Pipeline 4.4 (P-06, P-07): the review cannot be closed over a colleague, and a decision for a closed review is refused with a message', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  const saidA = []; page.on('dialog', (d) => { saidA.push(d.message()); d.accept().catch(() => {}); });
  const saidB = alerts(otherDevice);
  await openStep(page, '4.4');
  await otherDevice.evaluate(() => go('review'));
  await expect.poll(() => otherDevice.evaluate(() => typeof setReviewDecision === 'function')).toBe(true);
  const cycles0 = ((await serverValue(page, 'pipeline', 'reviewCycles')) || []).length;
  // B is deciding: A's close is refused by name
  await otherDevice.evaluate(() => { const it = ((data.review || {}).items || {})[0]; setReviewDecision(0, it && it.decision === 'hold' ? 'buy' : 'hold'); });
  await expect.poll(() => page.evaluate(() => !!Collab.lockedByOther('review')), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => closeReviewCycle());
  expect(saidA.join(' | ')).toMatch(/is editing/);
  expect(((await serverValue(page, 'pipeline', 'reviewCycles')) || []).length).toBe(cycles0);
  // once B's hold has run out, A closes
  await expect.poll(() => page.evaluate(() => !Collab.lockedByOther('review')), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => closeReviewCycle());
  await expect.poll(async () => ((await serverValue(page, 'pipeline', 'reviewCycles')) || []).length, { timeout: 20_000 }).toBe(cycles0 + 1);
  await expect.poll(() => otherDevice.evaluate(() => (data.reviewCycles || []).length), { timeout: 30_000 }).toBe(cycles0 + 1);
  // B's next decision is refused with a message
  await otherDevice.evaluate(() => setReviewDecision(0, 'hold'));
  expect(saidB.join(' | ')).toMatch(/closed the review/);
  await otherDevice.waitForTimeout(2_000);
  expect(Object.keys((((await serverValue(page, 'pipeline', 'review')) || {}).items) || {})).toEqual([]);
  // a page that had not yet heard of the close: the server drops its decision and says why
  saidB.length = 0;
  await otherDevice.evaluate(() => { data.review.items[5] = { decision: 'hold', cyc: (reviewCycleNo() - 1) + '@' + Date.now() }; saveData(); });
  await expect.poll(() => saidB.join(' | '), { timeout: 30_000 }).toMatch(/review was closed by a colleague/);
  expect(Object.keys((((await serverValue(page, 'pipeline', 'review')) || {}).items) || {})).toEqual([]);
});

test('Pipeline (P-08): two projects advanced in the same second both stay in Development, and only one advance runs at a time', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  await openStep(page, '3.3');
  await openStep(otherDevice, '3.3');
  // the list goes as what was added: both additions survive
  await Promise.all([
    page.evaluate(() => { data.expSelected = (data.expSelected || []).filter((x) => x !== 901 && x !== 902); data.expSelected.push(901); saveData(); }),
    otherDevice.evaluate(() => { data.expSelected = (data.expSelected || []).filter((x) => x !== 901 && x !== 902); data.expSelected.push(902); saveData(); }),
  ]);
  await expect.poll(async () => { const l = (await serverValue(page, 'pipeline', 'expSelected')) || []; return [l.includes(901), l.includes(902)]; }, { timeout: 30_000 }).toEqual([true, true]);
  // the advance waits for the server: the second claim in the same moment is refused
  const first = await page.evaluate(() => new Promise((r) => Collab.claim('expSelected', (ok) => r(ok))));
  const second = await otherDevice.evaluate(() => new Promise((r) => Collab.claim('expSelected', (ok, who) => r([ok, who]))));
  expect(first).toBe(true);
  expect(second[0]).toBe(false);
  // tidy: take the two test ids back out
  await page.evaluate(() => Collab.release('expSelected'));
  await page.waitForTimeout(1500);
  await page.evaluate(() => { data.expSelected = (data.expSelected || []).filter((x) => x !== 901 && x !== 902); saveData(); });
  await expect.poll(async () => ((await serverValue(page, 'pipeline', 'expSelected')) || []).filter((x) => x === 901 || x === 902).length, { timeout: 30_000 }).toBe(0);
});

test('Pipeline (P-09): a gate on one phase and a cost on another, saved in the same instant, both stay', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  await openStep(page, '4.1');
  await openStep(otherDevice, '4.1');
  const rows = () => serverValue(page, 'pipeline', 'budgetPlans.950.dev');
  await page.evaluate(() => { data.budgetPlans = data.budgetPlans || {}; data.budgetPlans[950] = { dev: [{ id: 't1', name: 'Pilot', cost: '$1K', pstatus: 'running' }, { id: 't2', name: 'Build', cost: '$2K' }] }; Store.commit('budgetPlans', 950); saveData(); });
  await expect.poll(async () => ((await rows()) || []).length, { timeout: 30_000 }).toBe(2);
  await expect.poll(() => otherDevice.evaluate(() => (((data.budgetPlans || {})[950] || {}).dev || []).length), { timeout: 30_000 }).toBe(2);
  await Promise.all([
    page.evaluate(() => { const r = data.budgetPlans[950].dev[0]; r.gateDec = 'recycle'; r.gateAt = Date.now(); Store.commit('budgetPlans', 950); saveData(); }),
    otherDevice.evaluate(() => { const p = data.budgetPlans[950]; p.dev[1].cost = '$9K'; p.dev.push({ id: 't3', name: 'Scale', cost: '$3K' }); Store.commit('budgetPlans', 950); saveData(); }),
  ]);
  await expect.poll(async () => ((await rows()) || []).map((r) => r.id + ':' + r.cost + (r.gateDec ? ':' + r.gateDec : '')).join(' '), { timeout: 30_000 })
    .toBe('t1:$1K:recycle t2:$9K t3:$3K');
  // a row one person removes while the other edits it is not brought back half-made
  await page.waitForTimeout(3000);
  await Promise.all([
    page.evaluate(() => { data.budgetPlans[950].dev = data.budgetPlans[950].dev.filter((r) => r.id !== 't3'); Store.commit('budgetPlans', 950); saveData(); }),
    otherDevice.evaluate(() => { const r = data.budgetPlans[950].dev.find((x) => x.id === 't3'); if (r) r.cost = '$4K'; Store.commit('budgetPlans', 950); saveData(); }),
  ]);
  await expect.poll(async () => ((await rows()) || []).every((r) => r && r.id && r.name), { timeout: 30_000 }).toBe(true);
  // tidy
  await page.waitForTimeout(3000);
  await page.evaluate(() => { delete data.budgetPlans[950]; saveData(); });
  await expect.poll(() => rows(), { timeout: 30_000 }).toBeFalsy();
});

test('Pipeline 3.2 (P-10): two people adopting the same legacy item at once add it once', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, PL, account);
  await signIn(otherDevice, PL, account);
  await openStep(page, '3.2');
  await openStep(otherDevice, '3.2');
  const NAME = 'P-10 legacy item ' + Date.now();
  await page.evaluate((n) => { data.audit = data.audit || []; data.audit.push({ name: n, status: 'alive', assigned: 'yes' }); Store.commit('audit'); saveData(); }, NAME);
  await expect.poll(() => otherDevice.evaluate((n) => (data.audit || []).some((x) => x && x.name === n), NAME), { timeout: 30_000 }).toBe(true);
  const k = await page.evaluate((n) => data.audit.findIndex((x) => x && x.name === n), NAME);
  const said = alerts(otherDevice); const saidA = alerts(page);
  await Promise.all([page.evaluate((i) => legacyIntake(i), k), otherDevice.evaluate((i) => legacyIntake(i), k)]);
  await expect.poll(async () => ((await serverValue(page, 'pipeline', 'ideas')) || []).filter((x) => x && x.name === NAME).length, { timeout: 30_000 }).toBe(1);
  await page.waitForTimeout(3000);
  expect(((await serverValue(page, 'pipeline', 'ideas')) || []).filter((x) => x && x.name === NAME).length).toBe(1);
  expect(said.concat(saidA).join(' | ')).toMatch(/adding a use case right now/);
  // tidy: drop the test idea and audit row
  await page.waitForTimeout(13_000);
  await page.evaluate((n) => { const j = data.ideas.findIndex((x) => x && x.name === n); if (j === data.ideas.length - 1) { data.ideas.pop(); ['selected', 'expSelected'].forEach((c) => { if (Array.isArray(data[c])) data[c] = data[c].filter((x) => x !== j); }); if (data.projects) delete data.projects[j]; } data.audit = data.audit.filter((x) => !(x && x.name === n)); saveData(); }, NAME);
});

test('Pipeline (P-11): reviving a killed project puts back the status it had', async ({ page, account }) => {
  test.setTimeout(120_000);
  await signIn(page, PL, account);
  await openStep(page, '4.4');
  page.on('dialog', (d) => d.accept().catch(() => {}));
  const out = await page.evaluate(() => {
    data.tracking = data.tracking || {};
    data.tracking[960] = { status: 'paused' }; data.tracking[961] = { status: 'running' };
    fldSave('trk_960_status', 'killed'); const k1 = data.tracking[960].status; reviveProject(960); const r1 = data.tracking[960].status;
    setReviewDecision(961, 'sell'); const k2 = data.tracking[961].status; UI._revCyc = null; Collab.release('review'); reviveReviewItem(961); const r2 = data.tracking[961].status;
    const left = [data.tracking[960].preKill, data.tracking[961].preKill];
    delete data.tracking[960]; delete data.tracking[961]; if (data.review && data.review.items) delete data.review.items[961]; saveData();
    return [k1, r1, k2, r2, left];
  });
  expect(out).toEqual(['killed', 'paused', 'killed', 'running', [undefined, undefined]]);
});

test('Executive Readiness 5.1: while a colleague adds a role, the chart\'s buttons are greyed out and a saved state is refused', async ({ page: a, otherDevice: b, account }) => {
  test.setTimeout(150_000);
  await signIn(a, ER, account);
  await signIn(b, ER, account);
  await a.goto(ER + '/step/5.1');
  await b.goto(ER + '/step/5.1');
  const said = alerts(b);
  await expect(a.getByRole('button', { name: '+ Add Role' })).toBeVisible({ timeout: 20_000 });
  await a.getByRole('button', { name: '+ Add Role' }).click();
  await a.locator('#org_name').click();
  await a.keyboard.type('Head of AI');

  await expect(b.getByRole('button', { name: '+ Add Role' })).toBeDisabled({ timeout: 30_000 });
  await expect(b.getByRole('button', { name: '↓ Save' })).toBeDisabled();
  await b.evaluate(() => ER.saveOrgState());
  expect(said.join(' | ')).toMatch(/is editing/);
  expect(await b.evaluate(() => (data.orgSavedStates || []).length)).toBe(0);
});
