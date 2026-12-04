// @ts-check
/* ─────────────────────────────────────────────────────────────
   cul-list-locks.spec.js — AI-Ready Culture: a list you add to locks
   as one section
   ─────────────────────────────────────────────────────────────
   As Governance's and Architecture's (gov-/arch-list-locks.spec.js,
   2 Dec 2026). A list collection (CUL_SCHEMA kind 'list') was locked one
   record at a time and adding a record took no lock, so two people could
   be in one list at once. Each now locks as ONE section wherever it
   appears (CUL.lockScope); the records made one per dimension, measure,
   role, use or round keep their per-record locks.

   Two browsers with no shared storage, the owner signed in on both.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const CULTURE = process.env.PW_CUL_PATH || 'enterprises/culture';

async function openStep(page, step) {
  await page.evaluate((s) => go('step', s), step);
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step ' + step);
}
function alerts(page) {
  const said = [];
  page.on('dialog', (d) => { said.push(d.message()); d.dismiss().catch(() => {}); });
  return said;
}

test('a record\'s lock is its list\'s; the one-per records keep theirs', async ({ page, account }) => {
  await signIn(page, CULTURE, account);
  expect(await page.evaluate(() => ['aiUses::u1', 'values::v1', 'teams::t1', 'meetings::m1', 'rowSettings::r1', 'roleImpact::x', 'useReviews::u', 'notes::n', 'purpose'].map(lockScope)))
    .toEqual(['aiUses', 'values', 'teams', 'meetings', 'rowSettings::r1', 'roleImpact::x', 'useReviews::u', 'notes::n', 'purpose']);
});

test('"+ Add value" on 1.1: the values list is the adder\'s while the new value is open; other lists stay free', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  const said = alerts(otherDevice);
  await openStep(page, '1.1');
  await page.getByRole('button', { name: '+ Add value' }).click();

  await openStep(otherDevice, '1.1');
  const addB = otherDevice.getByRole('button', { name: '+ Add value' });
  await expect(addB).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.getByRole('button', { name: '+ Add commitment' })).toBeEnabled();   // a different list
  await page.waitForTimeout(14_000);   // past the click's 12 s: the open record is what keeps it now
  await expect(addB).toBeDisabled();
  expect(await otherDevice.evaluate(() => { const n = (data.values || []).length; CUL.culValueAdd(); return (data.values || []).length - n; })).toBe(0);
  expect(said.join(' | ')).toMatch(/is editing/);

  await openStep(page, '1.2');   // the adder leaves the page: the lock goes
  await expect(addB).toBeEnabled({ timeout: 30_000 });
});

test('"+ Add a team" on 1.2 keeps a colleague out of the team list until the team is added', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  await openStep(page, '1.2');
  await page.getByRole('button', { name: '+ Add a team' }).click();
  const name = 'Client Services ' + Date.now().toString(36);
  await page.locator('#culAddDraft').fill(name);

  await openStep(otherDevice, '1.2');
  const addB = otherDevice.getByRole('button', { name: '+ Add a team' });
  await expect(addB).toBeDisabled({ timeout: 30_000 });
  await expect(otherDevice.locator('.collab-lock-mark').first()).toContainText('is editing');

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.poll(() => otherDevice.evaluate((n) => (data.teams || []).some((t) => t.name === n), name), { timeout: 30_000 }).toBe(true);   // the colleague has it
  await expect(addB).toBeEnabled({ timeout: 30_000 });
  await expect.poll(async () => ((await serverValue(page, 'ai-culture', 'teams')) || []).filter((t) => t.name === name).length, { timeout: 20_000 }).toBe(1);
});

test('Culture 1.2 (CU-01): two teams\' scores entered in the same round at the same moment both stay', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  for (const p of [page, otherDevice]) await p.evaluate(() => go('step', '1.2'));
  const row = async () => (((await serverValue(page, 'ai-culture', 'pulseRounds')) || []).find((r) => r && r.id === 'cu01r') || {}).results;
  await page.evaluate(() => { data.pulseRounds = (data.pulseRounds || []).filter((r) => r.id !== 'cu01r').concat([{ id: 'cu01r', name: 'CU-01 round', group: 'employees', results: { t1: { avg: { x: 3 } }, t2: { avg: { x: 3 } } } }]); saveData(); });
  await expect.poll(async () => JSON.stringify(await row()), { timeout: 30_000 }).toBe(JSON.stringify({ t1: { avg: { x: 3 } }, t2: { avg: { x: 3 } } }));
  await expect.poll(() => otherDevice.evaluate(() => !!(data.pulseRounds || []).find((r) => r.id === 'cu01r')), { timeout: 30_000 }).toBe(true);
  await Promise.all([
    page.evaluate(() => { const r = data.pulseRounds.find((x) => x.id === 'cu01r'); r.results.t1.avg.x = 2; saveData(); }),
    otherDevice.evaluate(() => { const r = data.pulseRounds.find((x) => x.id === 'cu01r'); r.results.t2.avg.x = 4; saveData(); }),
  ]);
  await expect.poll(async () => { const r = await row(); return r ? r.t1.avg.x + '/' + r.t2.avg.x : '-'; }, { timeout: 30_000 }).toBe('2/4');
  await page.waitForTimeout(3000);
  await page.evaluate(() => { data.pulseRounds = data.pulseRounds.filter((r) => r.id !== 'cu01r'); saveData(); });
});

test('Culture 1.2 (CU-01): a team\'s score cells lock that round and team only', async ({ page, account }) => {
  await signIn(page, CULTURE, account);
  expect(await page.evaluate(() => [idToRecordKey('prg_baseline:employees_t1_r1a'), idToRecordKey('prgR_baseline:employees_t1'), idToRecordKey('prg_baseline:employees_t2_r1a'), lockScope('pulseScore::baseline:employees|t1')]))
    .toEqual(['pulseScore::baseline:employees|t1', 'pulseScore::baseline:employees|t1', 'pulseScore::baseline:employees|t2', 'pulseScore::baseline:employees|t1']);
});

test('Culture 1.2 (CU-01b): a click on one team\'s score cell locks that team, and a colleague on another team stays free', async ({ page, account }) => {
  await signIn(page, CULTURE, account);
  const r = await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'cu01bHost';
    host.innerHTML = CUL.culCellNum('prg_baseline:employees_t1_r1a', 'baseline:employees', 'prbaseemployees', '', '', '1.0 to 5.0', 't1')
      + CUL.culCellNum('prg_baseline:employees_t2_r1a', 'baseline:employees', 'prbaseemployees', '', '', '1.0 to 5.0', 't2')
      + CUL.culCellNum('prgR_baseline:employees_t2', 'baseline:employees', 'prbaseemployees', '', '', 'number', 't2 n')
      + CUL.culCellNum('prgC_baseline:employees_t2_q1_a1', 'baseline:employees', 'prbaseemployees', '', '', 'number', 't2 c');
    document.getElementById('app').appendChild(host);
    const keys = Array.from(host.querySelectorAll('input')).map((e) => e.getAttribute('data-lock'));
    return { keys, scoped: keys.map((k) => lockScope(k)) };
  });
  expect(r.keys).toEqual(['pulseScore::baseline:employees|t1', 'pulseScore::baseline:employees|t2', 'pulseScore::baseline:employees|t2', 'pulseScore::baseline:employees|t2']);
  expect(r.scoped).toEqual(r.keys);   // not folded into the whole 'pulseRounds' list
});
