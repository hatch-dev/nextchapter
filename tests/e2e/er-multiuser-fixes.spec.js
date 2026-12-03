// @ts-check
/* ─────────────────────────────────────────────────────────────
   er-multiuser-fixes.spec.js — Executive Readiness, 3 Dec 2026

   E-04  two people set two roles to report to each other at once: the
         chart was stored with a loop. Edit role now takes the chart's
         lock at the click, and so do the Reports-to selectors.
   E-07  an import went ahead under a colleague's open edit and their
         save landed on top. Import (and Reset) wait while anyone edits.
   E-08  a principle removed while a colleague tagged it to a role left
         a tag pointing at nothing. Removal waits for the role editor and
         takes the principle off every role; a save keeps only live ones.
   E-11  re-linking an account to another leader copied the first
         leader's reflection into the second. Personal writes go only to
         the leader the page was drawn for; a change of link reloads.

   Two browsers with no shared storage, the owner signed in on both:
   edit locks are per tab, not per person (as collaboration.spec.js).
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');
const ER = process.env.PW_ER_PATH || 'enterprises/executive-readiness';

async function seedChart(page) {
  await page.evaluate(() => {
    data.orgChart = [{ id: 'board', name: 'Board', parentId: '', level: 1 },
      { id: 'rx', name: 'Role X', parentId: 'board', level: 2, taggedValues: [], members: [] },
      { id: 'ry', name: 'Role Y', parentId: 'board', level: 2, taggedValues: [], members: [] }];
    data.orgValues = [{ id: 'v1', principle: 'Humans decide', domain: (data.orgValues && data.orgValues[0] && data.orgValues[0].domain) || 'people' }];
    data.leaders = [{ id: 'L1', name: 'Leader One' }, { id: 'L2', name: 'Leader Two' }];
    saveData();
  });
  await expect.poll(async () => ((await serverValue(page, 'exec-readiness', 'orgChart')) || []).length, { timeout: 20_000 }).toBe(3);
}
async function openRoleEdit(p, id) {
  await p.evaluate(() => go('step', '5.1'));
  await p.evaluate((i) => { UI.orgSelected = i; UI.orgEditId = null; render(); }, id);
  return p.locator('#app button[onclick*="orgEditId=\'' + id + '\'"]').first();
}
function alerts(p) { const said = []; p.on('dialog', (d) => { said.push(d.message()); d.accept().catch(() => {}); }); return said; }

test('E-04: Edit role takes the chart; a colleague cannot open a role at the same time, so no loop', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, ER, account); await signIn(otherDevice, ER, account);
  await seedChart(page);
  await expect.poll(() => otherDevice.evaluate(() => (data.orgChart || []).length), { timeout: 30_000 }).toBe(3);
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  const saidB = alerts(otherDevice); alerts(page);
  await (await openRoleEdit(page, 'rx')).click();                       // A presses Edit role on X, nothing typed yet
  await expect(page.locator('#org_parent')).toBeVisible();
  const bEdit = await openRoleEdit(otherDevice, 'ry');
  await expect(bEdit).toBeDisabled({ timeout: 30_000 });                 // B's Edit role greys out
  await otherDevice.evaluate(() => { const b = document.querySelector('#app button[onclick*="orgEditId=\'ry\'"]'); b.disabled = false; b.click(); });
  expect(saidB.join(' | ')).toMatch(/is editing/);                       // a click that beat the greying out is refused
  await otherDevice.evaluate(() => ER.assignRoleParent('ry', 'rx'));     // so is the on-chart Reports-to
  await expect.poll(() => saidB.length, { timeout: 5_000 }).toBeGreaterThan(1);
  // A saves X -> Y; then B, free again, tries Y -> X: refused as a loop, against A's change
  await page.locator('#org_parent').selectOption('ry');
  await page.evaluate(() => { const b = [...document.querySelectorAll('#app button')].find((e) => /saveOrgRole2/.test(e.getAttribute('onclick') || '')); b.click(); });
  await expect.poll(async () => (((await serverValue(page, 'exec-readiness', 'orgChart')) || []).find((r) => r.id === 'rx') || {}).parentId, { timeout: 20_000 }).toBe('ry');
  await expect.poll(() => otherDevice.evaluate(() => !Collab.lockedByOther('orgChart') && ((data.orgChart || []).find((r) => r.id === 'rx') || {}).parentId === 'ry'), { timeout: 40_000 }).toBe(true);
  saidB.length = 0;
  await otherDevice.evaluate(() => ER.assignRoleParent('ry', 'rx'));
  expect(saidB.join(' | ')).toMatch(/reporting loop/);
  const chart = (await serverValue(page, 'exec-readiness', 'orgChart')) || [];
  expect([chart.find((r) => r.id === 'rx').parentId, chart.find((r) => r.id === 'ry').parentId]).toEqual(['ry', 'board']);
});

test('E-07: an import waits while a colleague is editing, and says who', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ER, account); await signIn(otherDevice, ER, account);
  await seedChart(page);
  await expect.poll(() => otherDevice.evaluate(() => (data.orgChart || []).length), { timeout: 30_000 }).toBe(3);
  const said = alerts(page);
  // B is in the role editor (holds the chart)
  await (await openRoleEdit(otherDevice, 'rx')).click();
  await otherDevice.locator('#org_name').click(); await otherDevice.locator('#org_name').pressSequentially(' edited', { delay: 20 });
  await expect.poll(() => page.evaluate(() => (Collab.othersLocks() || []).length), { timeout: 30_000 }).toBeGreaterThan(0);
  const file = await page.evaluate(() => JSON.stringify({ app: 'nextchapter-pipeline', type: 'workspace-state', schema: 'pipeline-v3', module: 'exec-readiness', data: Object.assign({}, data, { leaders: [{ id: 'L9', name: 'Imported leader' }] }) }));
  await page.evaluate((t) => applyImportedState(t), file);
  expect(said.join(' | ')).toMatch(/replaces everything in this program, and .* editing it right now/);
  await page.waitForTimeout(3000);
  expect((((await serverValue(page, 'exec-readiness', 'leaders')) || []).map((l) => l.name)).join(',')).toBe('Leader One,Leader Two');
});

test('E-08: a principle cannot be removed under an open role editor, and removing it takes it off every role', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, ER, account); await signIn(otherDevice, ER, account);
  await seedChart(page);
  await page.evaluate(() => { data.orgChart.find((r) => r.id === 'ry').taggedValues = ['v1']; saveData(); });
  await expect.poll(async () => (((await serverValue(page, 'exec-readiness', 'orgChart')) || []).find((r) => r.id === 'ry') || {}).taggedValues, { timeout: 20_000 }).toEqual(['v1']);
  await expect.poll(() => otherDevice.evaluate(() => (data.orgValues || []).length), { timeout: 30_000 }).toBe(1);
  // B opens role X, ticks the principle, holds the chart
  await (await openRoleEdit(otherDevice, 'rx')).click();
  await otherDevice.locator('#app [onclick*="toggleOrgValue(\'v1\'"]').first().click();
  await otherDevice.locator('#org_name').click();
  await expect.poll(() => page.evaluate(() => !!Collab.lockedByOther('orgChart')), { timeout: 30_000 }).toBe(true);
  const said = alerts(page);
  await page.evaluate(() => ER.removeOrgValue(0));
  expect(said.join(' | ')).toMatch(/is editing/);
  expect(((await serverValue(page, 'exec-readiness', 'orgValues')) || []).length).toBe(1);
  // B saves (tagged), lets go; now the removal goes through and takes it off both roles
  await otherDevice.evaluate(() => { const b = [...document.querySelectorAll('#app button')].find((e) => /saveOrgRole2/.test(e.getAttribute('onclick') || '')); b.click(); });
  await expect.poll(async () => (((await serverValue(page, 'exec-readiness', 'orgChart')) || []).find((r) => r.id === 'rx') || {}).taggedValues, { timeout: 20_000 }).toEqual(['v1']);
  await expect.poll(() => page.evaluate(() => !Collab.lockedByOther('orgChart') && ((data.orgChart || []).find((r) => r.id === 'rx') || {}).taggedValues.length === 1), { timeout: 40_000 }).toBe(true);
  await page.evaluate(() => { go('step', '3.4'); ER.removeOrgValue(0); });
  await expect.poll(async () => { const c = (await serverValue(page, 'exec-readiness', 'orgChart')) || []; return JSON.stringify([((await serverValue(page, 'exec-readiness', 'orgValues')) || []).length, c.find((r) => r.id === 'rx').taggedValues, c.find((r) => r.id === 'ry').taggedValues]); }, { timeout: 20_000 }).toBe(JSON.stringify([0, [], []]));
  // a stale tick of a removed principle is dropped when a role is saved
  await (await openRoleEdit(otherDevice, 'ry')).click();
  await otherDevice.evaluate(() => { const b = [...document.querySelectorAll('#app button')].find((e) => /saveOrgRole2/.test(e.getAttribute('onclick') || '')); b.click(); });
  await page.waitForTimeout(3000);
  expect((((await serverValue(page, 'exec-readiness', 'orgChart')) || []).find((r) => r.id === 'ry') || {}).taggedValues).toEqual([]);
});

test('E-11: re-linking to another leader does not carry the first leader\'s reflection over; the page reloads for the new link', async ({ page, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ER, account);
  await seedChart(page);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.evaluate(() => { ER.linkUserToLeader('L1', currentUserId, currentUserId); render(); });
  await page.evaluate(() => { UI.mfTab = 'atrophy'; go('step', '1.4'); });
  const box = page.locator('#ms_selfAudit');
  await expect(box).toBeEnabled({ timeout: 20_000 });
  await box.click(); await box.pressSequentially('Leader One own reflection', { delay: 10 }); await box.blur();
  await expect.poll(async () => (((await serverValue(page, 'exec-readiness', 'mindsetStudy')) || {}).L1 || {}).selfAudit, { timeout: 20_000 }).toBe('Leader One own reflection');
  // re-link to Leader Two while the 1.4 page is open, then move on (the harvest runs on the way out)
  const reloaded = page.waitForEvent('load', { timeout: 30_000 });
  await page.evaluate(() => { ER.linkUserToLeader('L2', currentUserId, currentUserId); go('step', '1.4'); });
  await reloaded;
  await page.waitForFunction(() => typeof currentUserId !== 'undefined' && currentUserId && document.querySelector('.nav-tab'), null, { timeout: 60_000 });
  await page.evaluate(() => { UI.mfTab = 'atrophy'; go('step', '1.4'); });
  await expect(page.locator('#ms_selfAudit')).toHaveValue('', { timeout: 20_000 });
  const ms = (await serverValue(page, 'exec-readiness', 'mindsetStudy')) || {};
  expect(((ms.L2 || {}).selfAudit || '')).toBe('');
  const leaders = (await serverValue(page, 'exec-readiness', 'leaders')) || [];
  expect(leaders.find((l) => l.id === 'L2').userId).toBeTruthy();
});

test('E-04 (server): two saves that would make a reporting loop at the same moment: the second is refused and its writer told', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, ER, account); await signIn(otherDevice, ER, account);
  await seedChart(page);
  await expect.poll(() => otherDevice.evaluate(() => (data.orgChart || []).length), { timeout: 30_000 }).toBe(3);
  const saidA = alerts(page), saidB = alerts(otherDevice);
  // straight into the documents, past every lock and every page's own check, at once
  await Promise.all([
    page.evaluate(() => { data.orgChart.find((r) => r.id === 'rx').parentId = 'ry'; saveData(); Store.flushNow(); }),
    otherDevice.evaluate(() => { data.orgChart.find((r) => r.id === 'ry').parentId = 'rx'; saveData(); Store.flushNow(); }),
  ]);
  await expect.poll(() => saidA.concat(saidB).join(' | '), { timeout: 30_000 }).toMatch(/reporting loop/);
  const chart = (await serverValue(page, 'exec-readiness', 'orgChart')) || [];
  const p = Object.fromEntries(chart.map((r) => [r.id, r.parentId]));
  expect(p.rx === 'ry' && p.ry === 'rx').toBe(false);
  expect([p.rx, p.ry].filter((v) => v !== 'board').length).toBe(1);   // exactly one of the two changes stands
  // and the refused page now shows the stored chart
  const refused = saidA.some((m) => /reporting loop/.test(m)) ? page : otherDevice;
  await expect.poll(() => refused.evaluate(() => { const m = {}; data.orgChart.forEach((r) => { m[r.id] = r.parentId; }); return m.rx === 'ry' && m.ry === 'rx'; }), { timeout: 20_000 }).toBe(false);
});
