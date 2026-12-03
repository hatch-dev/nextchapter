// @ts-check
/* ─────────────────────────────────────────────────────────────
   er-saved-states.spec.js — the org chart's saved states (E-02, 3 Dec 2026)

   Saved chart states were a list with no ids, which the sync handles as
   "rows added at the end", and on hosted dev one Save became five
   identical copies. Each state now has an id that every device works out
   the same way (save time + name), copies already stored are folded into
   one when a state is saved, loaded or deleted, and the list shows each
   state once.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const ER = process.env.PW_ER_PATH || 'enterprises/executive-readiness';
const states = async (page) => ((await serverValue(page, 'exec-readiness', 'orgSavedStates')) || []);

test('E-02: stored copies of a saved state show once and fold into one; it loads by id', async ({ page, account }) => {
  test.setTimeout(120_000);
  await signIn(page, ER, account);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.evaluate(() => {
    const snap = { chart: [{ id: 'board', name: 'Board', parentId: '', level: 1 }, { id: 'r1', name: 'Saved role', parentId: 'board', level: 2 }], leaders: [{ id: 'L1', name: 'Saved leader' }], name: 'Quarter plan', savedAt: 1796290746016 };
    data.orgSavedStates = [snap, JSON.parse(JSON.stringify(snap)), JSON.parse(JSON.stringify(snap)), Object.assign({}, snap, { name: 'Other plan', savedAt: 1796290999999 })];
    data.orgChart = [{ id: 'board', name: 'Board', parentId: '', level: 1 }, { id: 'r9', name: 'Current role', parentId: 'board', level: 2 }];
    data.leaders = [{ id: 'L9', name: 'Current leader' }];
    saveData();
  });
  await expect.poll(async () => (await states(page)).length, { timeout: 20_000 }).toBe(4);
  await page.evaluate(() => go('step', '5.1'));
  await expect.poll(() => page.locator('#orgStateSel option').count(), { timeout: 20_000 }).toBe(3);   // the prompt + two states
  const opts = await page.locator('#orgStateSel option').evaluateAll((o) => o.map((x) => x.value + '=' + x.textContent));
  expect(opts.slice(1)).toEqual(['os_1796290746016_Quarterplan=Quarter plan', 'os_1796290999999_Otherplan=Other plan']);
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  await page.locator('#orgStateSel').selectOption('os_1796290746016_Quarterplan');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect.poll(async () => (((await serverValue(page, 'exec-readiness', 'leaders')) || []).map((l) => l.name)).join(','), { timeout: 20_000 }).toBe('Saved leader');
  const st = await states(page);
  expect(st.map((s) => s.id + ':' + s.name)).toEqual(['os_1796290746016_Quarterplan:Quarter plan', 'os_1796290999999_Otherplan:Other plan']);
});

test('E-02: two people saving chart states at the same moment keep both, each once, and later saves add nothing', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, ER, account);
  await signIn(otherDevice, ER, account);
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('State from A') : d.accept()).catch(() => {}));
  otherDevice.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('State from B') : d.accept()).catch(() => {}));
  for (const p of [page, otherDevice]) await p.evaluate(() => go('step', '5.1'));
  await page.evaluate(() => ER.saveOrgState());
  await expect.poll(async () => (await states(page)).map((s) => s.name).join(','), { timeout: 20_000 }).toBe('State from A');
  // B saves once the register is theirs to use, then both keep saving other things
  await expect.poll(async () => { await otherDevice.evaluate(() => { if (!Collab.lockedByOther('orgChart')) ER.saveOrgState(); }); return (await states(page)).length; }, { timeout: 60_000, intervals: [3000] }).toBe(2);
  for (let i = 0; i < 3; i++) {
    await page.evaluate((n) => { data.landscapeNotes = 'A ' + n; saveData(); }, i);
    await otherDevice.evaluate((n) => { data.landscapeNotes = 'B ' + n; saveData(); }, i);
    await page.waitForTimeout(2500);
  }
  await otherDevice.reload(); await page.waitForTimeout(5000);
  const st = await states(page);
  expect(st.map((s) => s.name).sort()).toEqual(['State from A', 'State from B']);
  expect(st.every((s) => /^os_\d+_/.test(s.id))).toBe(true);
});
