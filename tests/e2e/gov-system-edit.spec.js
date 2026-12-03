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

test('G-15: Testing & Evidence marks a retired system and lists it after the live ones, its evidence still readable', async ({ page, account }) => {
  test.setTimeout(120_000);
  await signIn(page, GOVERNANCE, account);
  await page.evaluate(() => {
    const now = Date.now(); const mk = (name, exited) => ({ id: 'sy-g15-' + name.replace(/\W/g, '') + now.toString(36), name, fn: 'x', owner: 'Owner', ttStage: 'evidence',
      testingPlan: { tests: [{ id: 'tt-' + name.replace(/\W/g, '') + now.toString(36), purpose: 'validate', kind: 'claim', claim: 'Claim of ' + name, test: 'Run it', shape: 'once' }] },
      testEvidence: exited ? [{ testId: 'tt-' + name.replace(/\W/g, '') + now.toString(36), outcome: 'Holds', at: now, result: 'Result of ' + name, where: 'QA', by: 'Owner' }] : [],
      exitDecision: exited ? { rationale: 'Replaced', by: 'Owner', at: now, completedAt: now } : undefined });
    data.systems = (data.systems || []).concat([mk('Aaa retired scanner', true), mk('Zzz live scanner', false)]); saveData();
  });
  await page.evaluate(() => go('step', '3.3'));
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step 3.3');
  await page.evaluate(() => { UI.s33Tab = 'evidence'; render(); });
  const text = await page.locator('#app').innerText();
  const live = text.indexOf('Zzz live scanner'), retired = text.indexOf('Aaa retired scanner');
  expect(live).toBeGreaterThan(-1); expect(retired).toBeGreaterThan(live);   // retired after live, though it sorts first by name
  expect(text.slice(retired, retired + 80)).toMatch(/RETIRED/);
  expect(text.slice(retired, retired + 80)).not.toMatch(/NOT YET RUN|OVERDUE/);
  expect(text.slice(live, live + 80)).toMatch(/NOT YET RUN/);
  await page.locator('#app :text("Aaa retired scanner")').first().click();
  await expect(page.locator('#app')).toContainText('Claim of Aaa retired scanner');
});

test('G-16: deleting a system leaves its risks saying so, on the card and in their history', async ({ page, account }) => {
  test.setTimeout(120_000);
  await signIn(page, GOVERNANCE, account);
  const ids = await page.evaluate(() => {
    const now = Date.now(); const s = { id: 'sy-g16-' + now.toString(36), name: 'Old chatbot', fn: 'x', owner: 'Owner' }; const s2 = { id: 'sy-g16b-' + now.toString(36), name: 'New chatbot', fn: 'x', owner: 'Owner' };
    const r = { id: 'rk-g16-' + now.toString(36), name: 'Chatbot misleads customers', description: 'x', source: 'internal', systemId: s.id, status: 'identified' };
    data.systems = (data.systems || []).concat([s, s2]); data.risks = (data.risks || []).concat([r]); saveData(); return { sid: s.id, sid2: s2.id, rid: r.id };
  });
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'systems')) || []).some((s) => s.id === ids.sid), { timeout: 20_000 }).toBe(true);
  await page.evaluate(() => go('step', '1.2'));
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.evaluate((i) => RG.removeSystem(i), ids.sid);
  await expect.poll(async () => (((await serverValue(page, 'ai-governance', 'risks')) || []).find((r) => r.id === ids.rid) || {}).removedSystem?.name, { timeout: 20_000 }).toBe('Old chatbot');
  const r = ((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === ids.rid) || {};
  expect(r.systemId).toBe(null);
  expect((r.history || []).map((h) => h.kind + ':' + h.systemName)).toContain('system-removed:Old chatbot');
  await page.evaluate(() => go('step', '1.3'));
  await expect(page.locator('#app')).toContainText('AI system: Old chatbot — removed from the inventory');
  // attached to another system, the note goes
  await page.evaluate((i) => RG.rcFld(i.rid, 'systemId', i.sid2), ids);
  await expect.poll(async () => (((await serverValue(page, 'ai-governance', 'risks')) || []).find((x) => x.id === ids.rid) || {}).removedSystem || null, { timeout: 20_000 }).toBe(null);
  await expect(page.locator('#app')).toContainText('AI system: New chatbot');
});

test('G-13: restoring a system from the Retirement archive brings it and the risks retired with it back intact', async ({ page, account }) => {
  test.setTimeout(150_000);
  await signIn(page, GOVERNANCE, account);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  const ids = await page.evaluate(() => {
    const now = Date.now(); const s = { id: 'sy-g13-' + now.toString(36), name: 'Scanner G13', fn: 'x', owner: 'Owner', exitDecision: { rationale: 'Replaced', by: 'Owner', at: now } };
    const mk = (n, extra) => Object.assign({ id: 'rk-g13-' + n + now.toString(36), name: 'Risk ' + n, description: 'x', source: 'internal', systemId: s.id, status: 'assessed', litL: 3, litI: 4, litT: 2,
      selection: { decision: 'advance' }, assessRec: { classification: 'manage', at: now }, classification: 'manage',
      mgmtPlan: { plans: [{ name: 'Plan ' + n, type: 'prevention', owner: 'Owner', actions: [{ action: 'Act ' + n }] }] }, history: [{ kind: 'rapid-screen', pinnedAt: now - 1000, litL: 2, litI: 2, litT: 2 }] }, extra || {});
    data.systems = (data.systems || []).concat([s]);
    data.risks = (data.risks || []).concat([mk('a'), mk('b'), mk('c', { dismissed: { by: 'Owner', at: now, reason: 'Duplicate', origin: 'manage' } })]);
    saveData(); return { sid: s.id, a: 'rk-g13-a' + now.toString(36), b: 'rk-g13-b' + now.toString(36), c: 'rk-g13-c' + now.toString(36) };
  });
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'systems')) || []).some((s) => s.id === ids.sid), { timeout: 20_000 }).toBe(true);
  const strip = (r) => { const c = JSON.parse(JSON.stringify(r)); delete c.resolution; delete c.history; return c; };
  const before = Object.fromEntries(((await serverValue(page, 'ai-governance', 'risks')) || []).filter((r) => [ids.a, ids.b].includes(r.id)).map((r) => [r.id, strip(r)]));
  // retire: execute the exit (a and b archive with it), archive the system
  await page.evaluate((i) => { RG.completeExit(i); }, ids.sid);
  await page.evaluate((i) => RG.archiveSystem(i), ids.sid);
  await expect.poll(async () => !!(((await serverValue(page, 'ai-governance', 'systems')) || []).find((s) => s.id === ids.sid) || {}).archived, { timeout: 20_000 }).toBe(true);
  // restore it from 4.3's Retirement archive
  await page.evaluate(() => go('step', '4.3'));
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step 4.3');
  await expect.poll(() => page.evaluate(() => _clickHold < Date.now()), { timeout: 20_000 }).toBe(true);
  await page.getByRole('button', { name: /Retirement archive/ }).click();
  await page.getByRole('button', { name: 'Restore to the list' }).first().click();
  await expect.poll(async () => { const s = ((await serverValue(page, 'ai-governance', 'systems')) || []).find((x) => x.id === ids.sid) || {}; return [!!s.archived, !!s.exitDecision, (s.pastExits || []).length].join(','); }, { timeout: 20_000 }).toBe('false,false,1');
  const risks = (await serverValue(page, 'ai-governance', 'risks')) || [];
  for (const id of [ids.a, ids.b]) {
    const r = risks.find((x) => x.id === id);
    expect(r.resolution).toBeUndefined();
    expect(strip(r)).toEqual(before[id]);   // scores, plans, actions, attachment all as they were
    expect((r.history || []).map((h) => h.kind)).toEqual(['rapid-screen', 'revive']);
  }
  expect(!!risks.find((x) => x.id === ids.c).dismissed).toBe(true);   // dismissed on its own: stays archived
  expect(await page.evaluate((i) => RG.getPortfolios().manage.filter((r) => [i.a, i.b].includes(r.id)).length, ids)).toBe(2);
});
