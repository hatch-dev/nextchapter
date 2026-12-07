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

test('Culture 1.4 (CU-02): a theme a colleague has just started writing in is not removed, even before this page has heard of their lock', async ({ page, otherDevice, account }) => {
  test.setTimeout(120_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  const said = []; page.on('dialog', (d) => { said.push(d.type() + ': ' + d.message()); d.accept().catch(() => {}); });
  const id = await page.evaluate(() => { const id = CUL.culNew('themes'); data.themes = (data.themes || []).concat([{ id, theme: 'CU-02 theme', plan: 'CU-02 plan', planComms: true }]); saveData(); return id; });
  const onServer = async () => ((await serverValue(page, 'ai-culture', 'themes')) || []).some((t) => t && t.id === id);
  await expect.poll(onServer, { timeout: 30_000 }).toBe(true);
  await expect.poll(() => otherDevice.evaluate((i) => (data.themes || []).some((t) => t.id === i), id), { timeout: 30_000 }).toBe(true);
  // the colleague takes the theme from the server; this page has not heard of it yet (its lock watch answers 'nobody')
  await page.route(/\/workspace\/locks\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { locks: [] } }) }));
  const got = await otherDevice.evaluate((i) => new Promise((res) => Collab.claim('themes::' + i, (ok) => res(ok))), id);
  expect(got).toBe(true);
  await page.waitForTimeout(5000);
  expect(await page.evaluate((i) => !!Collab.lockedByOther('themes::' + i), id)).toBe(false);
  await page.evaluate((i) => CUL.culThemeDel(i), id);
  await expect.poll(() => said.join(' | '), { timeout: 15_000 }).toMatch(/Locked .* is editing this record/);
  await page.waitForTimeout(4000);
  expect(await onServer()).toBe(true);
  expect(await page.evaluate((i) => (data.themes || []).some((t) => t.id === i), id)).toBe(true);
  // once the colleague lets go, the removal goes through
  await page.unroute(/\/workspace\/locks\?/);
  await otherDevice.evaluate((i) => Collab.release('themes::' + i), id);
  await page.waitForTimeout(5000);
  said.length = 0;
  await page.evaluate((i) => CUL.culThemeDel(i), id);
  await expect.poll(onServer, { timeout: 30_000 }).toBe(false);
  expect(said.join(' | ')).not.toMatch(/Locked/);
});

test('Culture 2.2 (CU-04): pressing Add while a colleague holds the list adds nothing and says so, even before this page has heard of their lock', async ({ page, otherDevice, account }) => {
  test.setTimeout(120_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  const said = []; page.on('dialog', (d) => { said.push(d.message()); d.accept().catch(() => {}); });
  await page.evaluate(() => { go('step', '2.2'); UI.s22Tab = '2.2a'; UI.recOpen = null; render(); });
  const addBtn = page.locator('button[onclick*="culRecAdd(\'powerMap\',\'culPmAdd\')"]').first();
  await expect(addBtn).toBeVisible();
  const count = () => page.evaluate(() => (data.powerMap || []).length);
  const n0 = await count();
  await page.route(/\/workspace\/locks\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { locks: [] } }) }));
  expect(await otherDevice.evaluate(() => new Promise((res) => Collab.claim('powerMap', (ok) => res(ok))))).toBe(true);
  await page.waitForTimeout(5000);
  expect(await page.evaluate(() => !!Collab.lockedByOther('powerMap'))).toBe(false);
  await addBtn.click();
  await expect.poll(() => said.join(' | '), { timeout: 15_000 }).toMatch(/Locked .* is editing this list\. Nothing was added/);
  await page.waitForTimeout(2000);
  expect(await count()).toBe(n0);
  // the colleague finishes; the next press adds
  await page.unroute(/\/workspace\/locks\?/);
  await otherDevice.evaluate(() => Collab.release('powerMap'));
  await page.waitForTimeout(5000);
  said.length = 0;
  await page.evaluate(() => { UI.recOpen = null; render(); });
  await page.locator('button[onclick*="culRecAdd(\'powerMap\',\'culPmAdd\')"]').first().click();
  await expect.poll(count, { timeout: 15_000 }).toBe(n0 + 1);
  expect(said.join(' | ')).not.toMatch(/Locked/);
  await page.evaluate(() => { const r = (data.powerMap || [])[data.powerMap.length - 1]; if (r) { Store.removeRec('powerMap', r.id); saveData(); } });
});

test('Culture 5.2 (CU-05): a re-check a colleague has just started revising is not closed, even before this page has heard of their lock', async ({ page, otherDevice, account }) => {
  test.setTimeout(120_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  const said = []; page.on('dialog', (d) => { said.push(d.message()); d.accept().catch(() => {}); });
  const ID = 'rcCU05';
  await page.evaluate((id) => { data.rechecks = (data.rechecks || []).filter((k) => k.id !== id && !(Number(k.row) === 1 && k.status === 'underway')).concat([{ id, row: 1, started: '2026-12-01', ledBy: 'Owner', due: '2026-12-29', status: 'underway', findings: 'found', action: 'act' }]); saveData(); }, ID);
  const stored = async () => (((await serverValue(page, 'ai-culture', 'rechecks')) || []).find((k) => k && k.id === ID) || {}).status;
  await expect.poll(stored, { timeout: 30_000 }).toBe('underway');
  await expect.poll(() => otherDevice.evaluate((id) => !!(data.rechecks || []).find((k) => k.id === id), ID), { timeout: 30_000 }).toBe(true);
  // the form's two boxes, as the Tracker card draws them
  const boxes = () => page.evaluate((id) => { ['f', 'a'].forEach((x) => { if (!document.getElementById('tkrc_' + x + '_' + id)) { const t = document.createElement('textarea'); t.id = 'tkrc_' + x + '_' + id; t.value = x === 'f' ? 'found' : 'act'; document.body.appendChild(t); } }); }, ID);
  await page.route(/\/workspace\/locks\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { locks: [] } }) }));
  expect(await otherDevice.evaluate((id) => new Promise((res) => Collab.claim('rechecks::' + id, (ok) => res(ok))), ID)).toBe(true);
  await page.waitForTimeout(5000);
  expect(await page.evaluate((id) => !!Collab.lockedByOther('rechecks::' + id), ID)).toBe(false);
  await boxes();
  await page.evaluate(() => CUL.culTkCloseRecheck(1));
  await expect.poll(() => said.join(' | '), { timeout: 15_000 }).toMatch(/Locked .* is editing this re-check\. It was not closed/);
  await page.waitForTimeout(3000);
  expect(await stored()).toBe('underway');
  // the colleague lets go; the close goes through
  await page.unroute(/\/workspace\/locks\?/);
  await otherDevice.evaluate((id) => Collab.release('rechecks::' + id), ID);
  await page.waitForTimeout(5000);
  said.length = 0;
  await boxes();
  await page.evaluate(() => CUL.culTkCloseRecheck(1));
  await expect.poll(stored, { timeout: 30_000 }).toBe('done');
  expect(said.join(' | ')).not.toMatch(/Locked/);
  await page.evaluate((id) => { Store.removeRec('rechecks', id); saveData(); }, ID);
});

test('Culture (CU-06): a team removed from records that used it shows as "Removed team: <name>", and the confirmation says the scores go', async ({ page, account }) => {
  test.setTimeout(120_000);
  await signIn(page, CULTURE, account);
  const said = []; page.on('dialog', (d) => { said.push(d.message()); d.accept().catch(() => {}); });
  const ids = await page.evaluate(() => {
    const tm = CUL.culNew('teams'), cv = CUL.culNew('conversations'), pm = CUL.culNew('powerMap'), pr = CUL.culNew('pulseRounds');
    data.teams = (data.teams || []).concat([{ id: tm, name: 'CU-06 Team', headcount: 5 }, { id: CUL.culNew('teams'), name: 'CU-06 Other', headcount: 5 }]);
    data.conversations = (data.conversations || []).concat([{ id: cv, date: '2026-12-01', leader: 'L', team: tm, learned: 'CU-06 conversation', rows: [] }]);
    data.powerMap = (data.powerMap || []).concat([{ id: pm, name: 'CU-06 Person', team: tm, reach: 'own', stance: 'guide', whyListen: [], reachTeams: [], rows: [] }]);
    data.pulseRounds = (data.pulseRounds || []).concat([{ id: pr, name: 'CU-06 round', group: 'employees', results: { [tm]: { avg: { r1a: 4 } } } }]);
    saveData(); return { tm, cv, pm, pr };
  });
  await page.evaluate((i) => CUL.culTeamDel(i), ids.tm);
  await expect.poll(() => said.join(' | '), { timeout: 10_000 }).toMatch(/Remove this team\? It will be removed from 2 records that link to it, which will show .Removed team: CU-06 Team.\. Its questionnaire scores will be deleted from 1 round\./);
  const rec = await page.evaluate((i) => ({ cv: (data.conversations.find((c) => c.id === i.cv) || {}), pm: (data.powerMap.find((p) => p.id === i.pm) || {}), pr: (data.pulseRounds.find((r) => r.id === i.pr) || {}).results }), ids);
  expect(rec.cv.team).toBe(''); expect(rec.cv.teamGone).toBe('CU-06 Team');
  expect(rec.pm.team).toBe(''); expect(rec.pm.teamGone).toBe('CU-06 Team');
  expect(rec.pr[ids.tm]).toBeUndefined();
  // the conversation, read and edit
  await page.evaluate((i) => { go('step', '1.3'); UI.s13Tab = '1.3d'; render(); CUL.culRecOpen('conversations', i); }, ids.cv);
  await expect(page.locator('#recbox_conversations')).toContainText('Removed team: CU-06 Team');
  await page.evaluate((i) => { UI.recOpen = { coll: 'conversations', id: i, edit: true }; render(); }, ids.cv);
  await expect(page.locator('[id="cv_team_' + ids.cv + '"] option:checked')).toHaveText('Removed team: CU-06 Team');
  // the Power Map row
  await page.evaluate(() => { go('step', '2.2'); UI.s22Tab = '2.2a'; UI.recOpen = null; render(); });
  await expect(page.locator('#app')).toContainText('Removed team: CU-06 Team');
  // choosing a team again drops the marker
  await page.evaluate((i) => { const t = (data.teams || []).find((x) => x && x.name === 'CU-06 Other'); CUL.fldSave('cv_team_' + i, t.id); }, ids.cv);
  expect(await page.evaluate((i) => (data.conversations.find((c) => c.id === i) || {}).teamGone, ids.cv)).toBeUndefined();
  await page.evaluate((i) => { Store.removeRec('conversations', i.cv); Store.removeRec('powerMap', i.pm); Store.removeRec('pulseRounds', i.pr); (data.teams || []).filter((t) => t && t.name === 'CU-06 Other').forEach((t) => Store.removeRec('teams', t.id)); saveData(); }, ids);
});

test('Culture 2.4 (CU-07): an observation whose meeting is removed keeps the meeting\'s name as it was, not an older typed name', async ({ page, account }) => {
  test.setTimeout(90_000);
  await signIn(page, CULTURE, account);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  const ids = await page.evaluate(() => {
    const mt = CUL.culNew('meetings'), ob = CUL.culNew('observations');
    data.meetings = (data.meetings || []).concat([{ id: mt, name: 'CU-07 Monday Planning Huddle', observations: [ob] }]);
    data.observations = (data.observations || []).concat([{ id: ob, date: '2026-12-03', setting: 'meeting', settingOther: '', observed: 'CU-07 observed', rows: ['1'], meeting: mt, meetingOther: 'CU-07 Monday Huddle' }]);
    saveData(); return { mt, ob };
  });
  await page.evaluate((m) => CUL.culMtDel(m), ids.mt);
  await expect.poll(() => page.evaluate((m) => (data.meetings || []).some((x) => x && x.id === m), ids.mt), { timeout: 15_000 }).toBe(false);
  const ob = await page.evaluate((o) => { const r = (data.observations || []).find((x) => x && x.id === o) || {}; return { meeting: r.meeting, other: r.meetingOther }; }, ids.ob);
  expect(ob).toEqual({ meeting: 'other', other: 'CU-07 Monday Planning Huddle' });
  await expect.poll(async () => ((await serverValue(page, 'ai-culture', 'observations')) || []).filter((o) => o && o.id === ids.ob).map((o) => o.meetingOther)[0], { timeout: 30_000 }).toBe('CU-07 Monday Planning Huddle');
  await page.evaluate((o) => { Store.removeRec('observations', o); saveData(); }, ids.ob);
});

test('Culture 2.5 (CU-08): a blank new role left open when the page reloads is removed from the server', async ({ page, account }) => {
  test.setTimeout(150_000);
  await signIn(page, CULTURE, account);
  await openStep(page, '2.5');
  const id = await page.evaluate(() => { CUL.culRiRoleAdd(); const r = (data.roles || [])[data.roles.length - 1]; return r && r._inlineDraft ? r.id : null; });
  expect(id).toBeTruthy();
  const onServer = async () => ((await serverValue(page, 'ai-culture', 'roles')) || []).some((r) => r && r.id === id);
  await expect.poll(onServer, { timeout: 30_000 }).toBe(true);   // the draft reached the server, as it did before the fix
  await page.reload();
  await expect.poll(onServer, { timeout: 100_000, intervals: [2000] }).toBe(false);
});

test('Culture (CU-08): another tab\'s blank draft goes once it is 30 minutes old; a fresh one, or one with a name, stays', async ({ page, otherDevice, account }) => {
  test.setTimeout(150_000);
  await signIn(page, CULTURE, account);
  await signIn(otherDevice, CULTURE, account);
  const ids = await page.evaluate(() => {
    const old = CUL.culNew('roles'), fresh = CUL.culNew('roles'), named = CUL.culNew('roles'), at = Date.now();
    data.roles = (data.roles || []).concat([
      { id: old, name: '', _inlineDraft: true, _draftTab: 'tGoneTab', _draftAt: at - 31 * 60 * 1000 },
      { id: fresh, name: '', _inlineDraft: true, _draftTab: 'tLiveTab', _draftAt: at },
      { id: named, name: 'CU-08 Named Role', _inlineDraft: true, _draftTab: 'tGoneTab', _draftAt: at - 31 * 60 * 1000 }]);
    saveData(); return { old, fresh, named };
  });
  const have = async () => { const L = (await serverValue(page, 'ai-culture', 'roles')) || []; return [ids.old, ids.fresh, ids.named].map((i) => L.some((r) => r && r.id === i)); };
  await expect.poll(have, { timeout: 30_000 }).toEqual([true, true, true]);
  await expect.poll(() => otherDevice.evaluate((i) => (data.roles || []).some((r) => r && r.id === i), ids.fresh), { timeout: 30_000 }).toBe(true);
  await otherDevice.evaluate(() => CUL.culDraftReap());   // the minute's sweep, now
  await expect.poll(have, { timeout: 30_000 }).toEqual([false, true, true]);
  await page.evaluate((i) => { [i.fresh, i.named].forEach((x) => Store.removeRec('roles', x)); saveData(); }, ids);
});

test('Culture (CU-09): an Add pressed while the page is redrawn (a colleague\'s change arriving) still adds; if the button has gone, it says nothing was added', async ({ page, account }) => {
  test.setTimeout(90_000);
  await signIn(page, CULTURE, account);
  await openStep(page, '1.1');
  await page.evaluate(() => { const oc = Collab.claim; window._cu09 = 'render'; Collab.claim = function (rk, cb) { return oc.call(Collab, rk, function (ok, name) { if (window._cu09 === 'render') render(); else if (window._cu09 === 'away') go('step', '1.2'); cb(ok, name); }); }; });
  const n = () => page.evaluate(() => (data.values || []).length);
  const n0 = await n();
  await page.getByRole('button', { name: '+ Add value' }).click();
  await expect.poll(n, { timeout: 10_000 }).toBe(n0 + 1);
  await openStep(page, '1.2');   // the blank new value goes when it is left
  await expect.poll(n, { timeout: 10_000 }).toBe(n0);
  await openStep(page, '1.1');
  await page.waitForTimeout(13_000);   // past the first click's 12 s hold, so the next Add asks the server again
  await page.evaluate(() => { window._cu09 = 'away'; });
  await page.getByRole('button', { name: '+ Add value' }).click();
  await expect(page.locator('body')).toContainText('nothing was added', { timeout: 10_000 });
  expect(await n()).toBe(n0);
});

test('Culture (CU-08): a member assigned only one of the steps a list is edited in (roles: 1.2 or 2.5) still clears a stale blank draft there', async ({ page, account }) => {
  test.setTimeout(90_000);
  await signIn(page, CULTURE, account);
  const r = await page.evaluate(() => {   // as a member: not the org's manager; the page's own sweeps see the same
    window.canManageOrg = () => false;
    const refuse = (steps) => { window.stepEditLock = (st) => (steps.indexOf(st) >= 0 ? 'This step is not assigned to you.' : ''); };
    refuse(['1.2', '2.5']);
    const i = CUL.culNew('roles'); data.roles = (data.roles || []).concat([{ id: i, name: '', _inlineDraft: true, _draftTab: 'tGoneTab', _draftAt: Date.now() - 31 * 60 * 1000 }]); saveData();
    const has = () => (data.roles || []).some((x) => x && x.id === i);
    CUL.culDraftReap(); const neither = has();      // assigned neither step: kept
    refuse(['1.2']); CUL.culDraftReap(); const only25 = has();   // assigned 2.5 only: removed
    return { i, neither, only25 };
  });
  expect([r.neither, r.only25]).toEqual([true, false]);
  await page.reload();   // the stubs go with the page
  await expect.poll(async () => ((await serverValue(page, 'ai-culture', 'roles')) || []).some((x) => x && x.id === r.i), { timeout: 30_000 }).toBe(false);
});
