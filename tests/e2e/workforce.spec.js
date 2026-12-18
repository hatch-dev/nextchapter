// @ts-check
/* AI-Ready Workforce (16 Dec 2026): the program opens at its own address, every page and step draws with no script
   error, what is typed is saved to its own workspace (module workforce-readiness) and survives a reload, both sample
   seeds fill the workspace, the Workforce Dashboard's Back returns to the view it showed, and its Ask Danni panel asks
   POST /guide naming this program. The Guide's reply is stubbed here, so the test never reaches Pinecone. */
const { test, expect, signIn, serverWorkspace } = require('./fixtures');

/* PW_WORKFORCE_PATH runs these against the dev install's door: PW_BASE_URL=http://localhost/apps/enterprises/dev/innovation-pipeline/ PW_WORKFORCE_PATH=../workforce */
const WORKFORCE = process.env.PW_WORKFORCE_PATH || 'enterprises/workforce';
const MODULE = 'workforce-readiness';

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page, account }) => {
  await signIn(page, WORKFORCE, account);
});

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection/.test(m.text())) errors.push('console: ' + m.text()); });
  return errors;
}

test('the program opens as AI-Ready Workforce, every page and step with no script errors', async ({ page }) => {
  const errors = watchErrors(page);
  for (const where of ['', '/learn', '/pipeline', '/phase5', '/insights']) {
    await page.goto(WORKFORCE + where);
    await expect(page.locator('#app')).not.toBeEmpty();
    await expect(page.locator('.nav-tab[data-tab="home"]')).toBeVisible({ timeout: 20_000 });   /* booted: the session is known before go() is called */
  }
  await expect(page).toHaveTitle(/AI-Ready Workforce/);
  const PH = await page.evaluate(() => window.WF.PH.map((p) => ({ id: p.id, steps: p.steps.map((s) => s.id), outs: (p.outcomes || []).map((o) => o.id) })));
  expect(PH.length).toBe(5);
  for (const p of PH) {
    await page.evaluate((id) => window.go('phase', id), p.id);
    await expect(page.locator('#app')).not.toBeEmpty();
    for (const s of p.steps) {
      await page.evaluate((id) => window.go('step', id), s);
      await expect(page.locator('#app .zoom-wrap, #app #zoomWrap').first()).toBeAttached();
      expect(await page.locator('#app').innerText(), 'step ' + s).not.toMatch(/^Error\b/m);
    }
    for (const o of p.outs) {
      await page.evaluate((id) => window.go('outcome', id), o);
      await expect(page.locator('#app')).not.toBeEmpty();
    }
  }
  for (const pg of ['mgmt-hub', 'reports', 'portfolio']) {
    await page.evaluate((id) => window.go(id), pg);
    await expect(page.locator('#app')).not.toBeEmpty();
  }
  expect(errors).toEqual([]);
});

test('a typed answer is saved to the Workforce workspace and survives a reload', async ({ page }) => {
  /* A new organization's steps mostly open on "+ Add …" buttons: take the first step that already has a text box. */
  const OPEN = '#app textarea[id]:visible:not([readonly]):not([disabled]), #app input[type="text"][id]:visible:not([readonly]):not([disabled])';
  const steps = await page.evaluate(() => window.WF.PH.flatMap((p) => p.steps.map((s) => s.id)));
  let where = null;
  for (const s of steps) {
    await page.goto(WORKFORCE + '/step/' + s);
    await expect(page.locator('#app .step-title').first()).toContainText(s);
    await page.waitForTimeout(300);
    if (await page.locator(OPEN).count()) { where = s; break; }
  }
  expect(where, 'a step with a text box').toBeTruthy();
  const field = page.locator(OPEN).first();
  await expect(field).toBeEditable();
  const id = await field.getAttribute('id');
  expect(id).toBeTruthy();

  const text = 'Typed by the Workforce e2e test.';
  const saved = page.waitForResponse((r) => /\/api\/workspace(\/patch)?$/.test(new URL(r.url()).pathname)
    && r.request().method() === 'POST' && r.ok() && (r.request().postData() || '').includes(text));
  await field.fill(text);
  await field.blur();
  await saved;

  const { doc } = await serverWorkspace(page, MODULE);
  expect(JSON.stringify(doc)).toContain(text);
  expect(doc.settings).toMatchObject({ aiGuide: true, voice: true });

  await page.reload();
  await expect(page.locator('#' + id)).toHaveValue(text);
});

test('both sample seeds fill the workspace, and every page still draws', async ({ page }) => {
  const errors = watchErrors(page);
  page.on('dialog', (d) => d.accept());
  for (const n of [1, 2]) {
    await page.evaluate((k) => window.WF.wfSeedSet(k), n);
    await expect.poll(async () => (((await serverWorkspace(page, MODULE)).doc || {}).functions || []).length, { timeout: 20_000 }).toBeGreaterThan(0);
    for (const where of ['/phase5', '/pipeline', '/step/1.4', '/step/2.3', '/step/4.3', '/step/5.2', '/step/5.3', '/step/5.4']) {
      await page.goto(WORKFORCE + where);
      await expect(page.locator('#app')).not.toBeEmpty();
    }
  }
  expect(errors).toEqual([]);
});

test('Back on a view opened from the Workforce Dashboard returns to the dashboard view it came from', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.evaluate(() => window.WF.wfSeedSet(1));
  await page.goto(WORKFORCE + '/phase5');
  const board = page.getByText('Open the board →').first();
  await expect(board).toBeVisible();
  await board.click();
  await expect.poll(() => page.evaluate(() => window.UI.p5View)).toMatch(/^board:/);
  const view = await page.evaluate(() => window.UI.p5View);
  await page.evaluate(() => window.go('step', '1.1'));
  await expect.poll(() => page.evaluate(() => window.currentPage)).toBe('step');
  await page.getByRole('button', { name: '← Back' }).first().click();
  await expect.poll(() => page.evaluate(() => window.currentPage)).toBe('phase5');
  await expect.poll(() => page.evaluate(() => window.UI.p5View)).toBe(view);
  await page.getByRole('button', { name: '← Back' }).first().click();
  await expect.poll(() => page.evaluate(() => window.UI.p5View)).toBe(null);
});

test('Ask Danni asks the Guide for this program', async ({ page }) => {
  let body = null;
  await page.route('**/api/guide', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer: 'Start with the Assessment Battery.' }) });
  });
  await page.goto(WORKFORCE + '/step/1.1');
  const fab = page.locator('#coachFab');
  await expect(fab).toBeVisible();
  await expect(fab).toContainText('Ask Danni');
  await fab.click();
  await page.locator('#coachInput').fill('Where do I start?');
  await page.locator('#coachInput').press('Enter');
  await expect(page.locator('#coachPanel')).toContainText('Start with the Assessment Battery.');
  expect(body).toMatchObject({ module: MODULE, question: 'Where do I start?' });
  expect(body.context).toContain('Step 1.1');
});

test('the Help guide opens with the five phases', async ({ page }) => {
  await page.goto(WORKFORCE + '/pipeline');
  await page.evaluate(() => window.openHelp());
  await expect(page.locator('#modalRoot')).toContainText('90 Days to an AI-Ready Workforce');
  await expect(page.locator('#modalRoot')).toContainText('Workforce Dashboard');
  await expect(page.locator('#modalRoot')).toContainText('Evolve');
});

/* 16 Dec 2026 ("colours don't match the prototype"): the build's own tokens and highlights, measured against
   enterprises/dev/workforce-prototype in light and dark. */
test('the build\'s colours: phase palette, donor blue, warm sidebar highlight, Framework lit on 5.x steps', async ({ page }) => {
  const tok = (names) => page.evaluate((n) => { const cs = getComputedStyle(document.body); return n.map((k) => cs.getPropertyValue(k).trim().toUpperCase()); }, names);
  await page.goto(WORKFORCE + '/step/5.2');
  await expect(page.locator('#app .step-title').first()).toContainText('5.2');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  expect(await tok(['--ph1', '--ph2', '--ph3', '--ph4', '--ph5', '--head-blue', '--ref-accent', '--text-faint']))
    .toEqual(['#33667E', '#8E5A3A', '#47795A', '#4A5C6E', '#306058', '#076D9E', '#086A96', '#48545E']);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await tok(['--head-blue', '--gold-pale', '--text-muted', '--text-faint'])).toEqual(['#38B5EF', '#E4EAF5', '#B6C1CD', '#B4BFCC']);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await expect(page.locator('.nav-tab.active')).toHaveAttribute('data-tab', 'pipeline');
  await expect(page.locator('.sidebar-step.active').first()).toHaveCSS('background-color', 'rgba(196, 96, 48, 0.15)');
  await page.locator('.sidebar-home').click();
  await expect.poll(() => page.evaluate(() => window.currentPage)).toBe('overview');
  await expect(page.locator('.sidebar-home')).toHaveClass(/active/);
  await page.goto(WORKFORCE + '/step/1.1');
  await expect(page.locator('#app .btn.bs:visible').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');   /* the build's clear secondary button */
});

/* 16 Dec 2026 (the user's phone screenshots): Insights' Back sat under a tall empty band (the header cleared twice),
   and Learn's Back lay on the "Research & Reading" label. Both now sit 32px under the header, line up with the
   section label and clear it, on a phone and on a desktop. */
test('Back on Insights and Learn sits under the header, clear of the section label, phone and desktop', async ({ page }) => {
  for (const width of [393, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const where of ['insights', 'learn']) {
      await page.goto(WORKFORCE + '/pipeline');
      await expect(page.locator('.nav-tab[data-tab="home"]')).toBeVisible({ timeout: 20_000 });
      await page.evaluate((w) => window.go(w), where);
      const back = page.locator('#app button', { hasText: 'Back' }).first();
      await expect(back).toBeVisible();
      await expect.poll(() => page.evaluate(() => !!document.querySelector('#app [data-screen-back].wrap') || window.currentPage !== 'learn')).toBe(true);
      const m = await page.evaluate(() => {
        const navB = Math.max(...[...document.querySelectorAll('nav')].map((e) => e.getBoundingClientRect().bottom));
        const b = [...document.querySelectorAll('#app button')].find((e) => /Back/.test(e.textContent) && e.offsetParent).getBoundingClientRect();
        const l = [...document.querySelectorAll('#app .section-label')].find((e) => e.offsetParent).getBoundingClientRect();
        return { navToBack: b.top - navB, backToLabel: l.top - b.bottom, leftDiff: Math.abs(b.left - l.left) };
      });
      const at = where + ' at ' + width + 'px';
      expect(m.navToBack, at + ': Back under the header').toBeGreaterThanOrEqual(8);
      expect(m.navToBack, at + ': no empty band above Back').toBeLessThanOrEqual(48);
      expect(m.backToLabel, at + ': Back clear of the label').toBeGreaterThanOrEqual(24);
      expect(m.leftDiff, at + ': Back lines up with the label').toBeLessThanOrEqual(2);
    }
  }
});

/* 17 Dec 2026 (the user's phone screenshots): on a phone a step's Next button ran off the right edge, an output's
   title stood one word to a line beside Save as PDF, which was cut off, the home eyebrow touched the tabs, and an
   output with a wide table, rings or a label column made the whole page scroll sideways under the step rail. Now
   nothing on a step or an output is wider than the screen (a wide table or grid scrolls inside its own card), and
   the eyebrow clears the header. */
test('on a phone, step footers, output headers and outputs fit the screen, and the home eyebrow clears the header', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() => window.WF.wfSeedSet(1));
  await page.evaluate(() => window.go('home'));
  const gap = await page.evaluate(() => {
    const navB = Math.max(...[...document.querySelectorAll('nav')].map((e) => e.getBoundingClientRect().bottom));
    return document.querySelector('#app .hero-eyebrow').getBoundingClientRect().top - navB;
  });
  expect(gap, 'home eyebrow below the header').toBeGreaterThanOrEqual(8);
  const places = await page.evaluate(() => window.WF.PH.flatMap((p) => p.steps.map((s) => ['step', s.id]).concat((p.outcomes || []).map((o) => ['outcome', o.id]))));
  for (const [kind, id] of places) {
    await page.evaluate(([k, i]) => window.go(k, i), [kind, id]);
    const m = await page.evaluate(() => {
      const main = document.querySelector('.main-content'), vw = document.documentElement.clientWidth;
      const foot = [...document.querySelectorAll('#app .wf-stepfoot > .btn')].map((b) => Math.round(b.getBoundingClientRect().right));
      const head = [...document.querySelectorAll('#app .wf-dochead button')].map((b) => Math.round(b.getBoundingClientRect().right));
      return { sideways: main.scrollWidth - main.clientWidth, vw, right: Math.max(0, ...foot, ...head) };
    });
    expect(m.sideways, kind + ' ' + id + ': the page does not scroll sideways').toBeLessThanOrEqual(1);
    expect(m.right, kind + ' ' + id + ': footer and header buttons inside the screen').toBeLessThanOrEqual(m.vw);
  }
});

/* Directive of 16 Dec 2026 (v3, "Danni, the Terms of Use screen, and fixes found while writing the knowledge base"),
   applied 18 Dec 2026: what reaches this program online. The Guide, the Terms of Use screen and the menus are the
   shell's; the rest came across with a fresh port (tools/port-ai-workforce.js) of the changed reference build. */
test('the 16 Dec 2026 directive: Danni, no tour, Terms of Use, Report Manager, closing lines and the fixes', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  let body = null;
  await page.route('**/api/guide', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer: 'Begin with 1.1.' }) });
  });
  await page.evaluate(() => window.WF.wfSeedSet(1));
  await expect.poll(async () => (((await serverWorkspace(page, MODULE)).doc || {}).functions || []).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.goto(WORKFORCE + '/step/1.1');
  await expect(page.locator('#coachFab')).toBeVisible({ timeout: 45_000 });   /* the first load of a seeded workspace takes ~15 s on the hosted server */

  /* Part 1: Ask Danni, its opening, its reply heading, and a request with no prompt, model or reply cap */
  await page.locator('#coachFab').click();
  const panel = page.locator('#coachPanel');
  await expect(panel).toContainText('Ask Danni');
  await expect(panel).toContainText('Welcome to AI-Ready Workforce. I’m Danni, your AI guide. Ask me how to complete any step, or for ideas drawn from our research and publications.');
  await page.locator('#coachInput').fill('Where do I start?');
  await page.locator('#coachInput').press('Enter');
  await expect(panel).toContainText('Begin with 1.1.');
  await expect(panel).toContainText('Danni');
  expect(body.model).toBeUndefined();
  expect(body.max_tokens).toBeUndefined();
  expect(JSON.stringify(body)).not.toContain('You are the AI Guide');

  /* 2.1 no tour; 2.2e Terms of Use in the account menu */
  await expect(page.locator('#wfTour')).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.wfTourSync)).toBe('undefined');
  await page.evaluate(() => window.toggleUserMenu());
  await expect(page.getByRole('menuitem', { name: /Terms of Use/ }).first()).toBeVisible();
  await page.evaluate(() => window.closeUserMenu());

  /* 2.3 every output described by its own lead line; 2.4 the Report Manager lead */
  const descs = await page.evaluate(() => ['out-readiness', 'out-futures', 'out-capbase', 'out-gaps', 'out-direction', 'out-processes', 'out-roles', 'out-charters', 'out-resilience', 'out-closure', 'out-learning', 'out-succession', 'out-rhythm', 'out-day90', 'out-review']
    .map((id) => window.WF.rcUnitDesc({ kind: 'output', id })));
  expect(descs.every((d) => d && !/Placeholder/.test(d))).toBe(true);
  expect(new Set(descs).size).toBe(15);
  expect(descs[3]).toBe('Where the people the organization’s AI projects need run ahead of the people it has, which gaps come first, and the teams whose competencies need building.');
  await page.evaluate(() => window.go('reports'));
  await expect(page.locator('#app')).toContainText('Compile the outputs, the Module Management page, and team members’ personal records');

  /* 2.5 Phases 2 to 4 close with their own lines */
  const closing = await page.evaluate(() => [2, 3, 4].map((n) => [window.WF.PHASE_WRAPUPS[n], window.WF.PHASE_COMPLETE_MSG[n]]));
  closing.forEach(([w, m], i) => { expect(w).toMatch(new RegExp('^Phase ' + (i + 2) + ' complete\\.')); expect(m).toMatch(/complete\./); });

  /* 2.6 Insights names The Coming Wave */
  await page.evaluate(() => { window.go('insights'); window.WF.setInsightsTab('worth'); });
  await expect(page.locator('#app')).toContainText('The Coming Wave');
  await expect(page.locator('#app')).not.toContainText('The Coming Round');

  /* 2.8 the Redesign Direction output prints no lens rows */
  await page.evaluate(() => window.go('outcome', 'out-direction'));
  await expect(page.locator('#app')).toContainText('The balance of cost, quality, and people');
  expect(await page.locator('#app').innerText()).not.toMatch(/(Cost|Quality|People) \(\d+%\)/);

  /* 2.9 review item 3 counts a partner's handover milestone that is due and met */
  const ms = await page.evaluate(() => {
    const p = (window.data.partners || [])[0]; if (!p) return 'no partner';
    const keep = p.milestones; p.milestones = [{ id: 'ms-test', text: 'Hand over the model', due: '2026-01-15', met: true }];
    const out = JSON.stringify(window.WF.wfRvFigures('gaps', 'quarterly')); p.milestones = keep; return out;
  });
  expect(ms).toContain('The 1 handover milestone due so far has been met');

  /* 2.10 no developer comment in the oversight settings; 2.11b Analytics' last bar */
  expect(await page.evaluate(() => window.WF.wfDbOvSettings())).not.toContain('/* 30 Nov');
  await page.goto(WORKFORCE + '/step/5.4');
  await expect(page.locator('#app')).toContainText('Closed since the first list of gaps');

  /* 2.15 the two Learn cards open on faisalhoque.com */
  await page.goto(WORKFORCE + '/learn');
  await expect(page.locator('a[href="https://faisalhoque.com/what-ai-reskilling-really-requires/"]')).toHaveCount(1);
  await expect(page.locator('a[href="https://faisalhoque.com/ai-transformation-requires-redesigning-work-not-cutting-roles/"]')).toHaveCount(1);
});

/* Directive of 17 Dec 2026 (UAT fixes, Paul's rulings), applied 18 Dec 2026 through a fresh port of the changed
   reference build. Part 2: step 2.2 names the projects that have no process to design and why, and can be completed
   with a tick when none is ready; the tick (data.processNone) is saved, and cleared once a project is ready. */
test('the 17 Dec 2026 directive: step 2.2 lists projects with no process, the tick completes it and clears itself', async ({ page }) => {
  page.on('dialog', (d) => d.accept().catch(() => { }));
  await page.evaluate(() => window.WF.wfSeedSet(1));
  await expect.poll(async () => (((await serverWorkspace(page, MODULE)).doc || {}).functions || []).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const team = await page.evaluate(() => {
    const t = (window.data.teams || []).filter((x) => x && String(x.name || '').trim())[0];
    const mk = (id, name, stage, teams, fx) => ({ id, name, stage, area: 'active', userTeamIds: teams, teamEffects: fx });
    window.data.projects = [mk('pt-a', 'Alpha', 'exploration', [], {}), mk('pt-b', 'Beta', 'operational', [t.id], {}),
      mk('pt-c', 'Gamma', 'development', [t.id], { [t.id]: 'tasks' }), mk('pt-d', 'Delta', 'blueSky', [], {})];
    window.data.processes = [];   /* the sample's processes belong to its own projects, replaced above */
    delete (window.data.completedSteps || {})['2.2']; delete window.data.processNone;
    window.saveData(); return String(t.name).trim();
  });
  await page.evaluate(() => window.go('step', '2.2'));
  const app = page.locator('#app');
  await expect(app).toContainText('A project appears here once it has reached the Exploration portfolio and, on its project card, at least one team under “Teams whose work it would change” has “How AI will change this team’s work” set to “They share the work with AI (Collaboration)” or “AI does the work, and they oversee it (Autonomous AI)”.');
  const list = page.locator('[data-pd-none]');
  await expect(list).toContainText('Projects with no process to design yet');
  await expect(list).toContainText('Alpha lists no team whose work it would change, so it has no process to design.');
  await expect(list).toContainText('The card for Beta does not yet say how its AI changed the work of the ' + team + ' team.');
  await expect(list).toContainText('The AI in Gamma only does defined tasks for its teams or informs their work, so it has no process to design.');
  await expect(list).not.toContainText('Delta');
  await expect(list.getByRole('button', { name: 'Open project' })).toHaveCount(3);
  await expect(app).not.toContainText('No project is ready for a process yet');
  let alertText = '';
  page.once('dialog', (d) => { alertText = d.message(); });
  await page.getByRole('button', { name: /Mark step complete/ }).first().click();
  await expect.poll(() => alertText).toContain('Design at least one process, or tick the box to confirm that no current AI project has a process to design.');
  expect(await page.evaluate(() => window.WF.isStepDone('2.2'))).toBe(false);

  /* the tick is saved with the organization's data, and the step can then be marked complete */
  await page.locator('#pd_none_tick').check();
  await expect.poll(async () => ((await serverWorkspace(page, MODULE)).doc || {}).processNone, { timeout: 20_000 }).toBe(true);
  await page.getByRole('button', { name: /Mark step complete/ }).first().click();
  await expect.poll(() => page.evaluate(() => window.WF.isStepDone('2.2'))).toBe(true);

  /* Open project: the portfolio with the card open, and Back returns to 2.2 */
  await list.locator('[data-pd-none-project="pt-a"]').getByRole('button', { name: 'Open project' }).click();
  await expect.poll(() => page.evaluate(() => [window.currentPage, window.UI.pjOpen].join(' '))).toBe('portfolio pt-a');
  await page.getByRole('button', { name: /Back/ }).first().click();
  await expect.poll(() => page.evaluate(() => window.currentPage + ' ' + window.currentStep)).toBe('step 2.2');

  /* page 5.3 has the list and no tick box */
  await page.evaluate(() => window.go('step', '5.3'));
  await expect(page.locator('[data-pd-none]')).toBeVisible();
  await expect(page.locator('#pd_none_tick')).toHaveCount(0);

  /* the Process Designs output says why it is empty */
  await page.evaluate(() => window.go('outcome', 'out-processes'));
  await expect(app).toContainText('No current AI project shares a team’s work or does it under the team’s oversight, so no process has been designed.');

  /* a project becomes ready: the tick is cleared, in the page and the saved data; the step stays complete; the dashboard names it */
  await page.evaluate(() => { const g = window.data.projects.filter((p) => p.id === 'pt-c')[0]; g.teamEffects[g.userTeamIds[0]] = 'shares'; window.saveData(); window.go('step', '2.2'); });
  await expect(page.locator('#pd_none_tick')).toHaveCount(0);
  expect(await page.evaluate(() => window.data.processNone)).toBe(false);
  await expect.poll(async () => ((await serverWorkspace(page, MODULE)).doc || {}).processNone, { timeout: 20_000 }).toBe(false);
  expect(await page.evaluate(() => window.WF.isStepDone('2.2'))).toBe(true);
  await page.evaluate(() => window.go('phase5'));
  await expect(app).toContainText('Gamma now needs its process designed.');
  await app.getByRole('button', { name: 'Open the Process Designer →' }).first().click();
  await expect.poll(() => page.evaluate(() => window.currentPage + ' ' + window.currentStep)).toBe('step 5.3');
});

/* Part 1 and Part 3 of the same directive: a dropdown's choice shows at once (run this one in Firefox too), a team
   added inside a function leaves it open, Edit on step 1.3's entries, Delete and the plain Target maturity row in
   step 2.1, and the next-tab buttons of steps 1.1, 1.5, 2.1, 3.1 and 3.3. */
test('the 17 Dec 2026 directive: dropdown choice shows at once, and the smaller fixes', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  /* Part 1, as the directive asks it confirmed: step 1.2, a function from "Common functions" appears with no further click */
  await page.evaluate(() => window.go('step', '1.2'));
  const common = page.getByRole('combobox', { name: 'Common functions' }).first();
  const pick = await common.locator('option').nth(1).textContent();
  await common.selectOption({ index: 1 });
  await expect(page.locator('#app')).toContainText(pick.trim(), { timeout: 1500 });
  await expect.poll(() => page.evaluate((n) => (window.data.functions || []).some((f) => f && f.name === n), pick.trim()), { timeout: 1500 }).toBe(true);

  await page.evaluate(() => window.WF.wfSeedSet(1));
  await expect.poll(async () => (((await serverWorkspace(page, MODULE)).doc || {}).functions || []).length, { timeout: 20_000 }).toBeGreaterThan(1);

  /* 3.1-3.3: a team added inside an open function leaves the function open; Close on the team closes the team only */
  const fid = await page.evaluate(() => { const f = window.data.functions.filter((x) => x && String(x.name || '').trim())[0]; window.UI.ftSel = f.id; window.UI.ftTeam = null; window.go('step', '1.2'); return f.id; });
  await page.evaluate((id) => window.WF.wfFtTeamNew(id), fid);
  expect(await page.evaluate(() => [window.UI.ftSel, !!window.UI.ftTeam])).toEqual([fid, true]);
  expect(await page.locator('#ftpanel').count()).toBe(1);
  await page.evaluate(() => window.WF.wfFtTeamSel(window.UI.ftTeam));
  expect(await page.evaluate(() => [window.UI.ftSel, window.UI.ftTeam])).toEqual([fid, null]);

  /* 3.4-3.5: step 1.3, Edit before × on every entry; the text itself is plain */
  await page.evaluate(() => window.go('step', '1.3'));
  const edits = page.locator('.wf-il li .wf-il-e');
  expect(await edits.count()).toBeGreaterThan(0);
  expect(await page.locator('.wf-il li .tx[role="button"]').count()).toBe(0);
  expect(await page.locator('.wf-il li .tx').first().evaluate((e) => getComputedStyle(e).cursor)).not.toBe('text');

  /* 3.6-3.8: step 2.1, a function's open card: plain Target maturity row, one bold name, Delete beside Close */
  await page.evaluate((id) => { window.UI.dirTab = 'start'; window.UI.flOpen = id; window.go('step', '2.1'); }, fid);
  const ro = page.locator('.wf-pick4.ro span');
  if (await ro.count()) {
    const st = await ro.evaluateAll((S) => S.map((e) => { const c = getComputedStyle(e); return [c.backgroundImage, c.backgroundColor, c.fontWeight]; }));
    expect(st.every((s) => s[0] === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(s[1]))).toBe(true);
    expect(st.filter((s) => +s[2] >= 700).length).toBeLessThanOrEqual(1);
  }
  await expect(page.getByRole('button', { name: 'Delete', exact: true }).first()).toBeVisible();

  /* 3.10-3.15: the next-tab buttons, and where they land */
  for (const [step, label] of [['1.1', 'Go to the Building Capability tab →'], ['1.5', 'Go to the Priority Gaps tab →'], ['2.1', 'Go to the Where to Start tab →'], ['3.1', 'Go to the Oversight Group tab →'], ['3.3', 'Go to the Competency Training tab →']]) {
    await page.evaluate((s) => { window.UI.btTab = null; window.UI.p1Tab = {}; window.UI.dirTab = null; window.UI.hyTab = null; window.UI.cdTab = null; window.go('step', s); }, step);
    const b = page.getByRole('button', { name: label });
    await expect(b, 'step ' + step).toHaveCount(1);
    await b.click();
    await expect(page.getByRole('button', { name: label }), 'step ' + step + ' moved on').toHaveCount(0);
    const land = await page.evaluate(() => { const nav = document.querySelector('nav').getBoundingClientRect().bottom; const a = document.activeElement; return { nav, bar: a ? a.getBoundingClientRect().top : -1, tab: a && (a.getAttribute('aria-selected') === 'true' || a.classList.contains('bp')), text: a ? a.textContent : '' }; });
    expect(land.tab, 'step ' + step + ': the keyboard is on the tab now shown').toBe(true);
    expect(land.text, 'step ' + step).toContain(label.replace(/^Go to the | tab →$/g, ''));
    expect(land.bar - land.nav, 'step ' + step + ': the tab bar sits under the top bar').toBeLessThan(80);
  }
});

/* 18 Dec 2026 (the user: "this screen is missing from dev and live", the build's Phase Five · Evolve page with its
   video): the sidebar's phase headings 1 to 5 each open their phase page, as Workforce-app.js goPhase does; 5.1's
   own row opens the Workforce Dashboard. */
test('the sidebar heading "5. Evolve" opens the Phase Five page with its video, like headings 1 to 4', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.go('overview'));
  const heads = page.locator('.sidebar .sidebar-phase-head');
  await expect(heads).toHaveCount(5);
  const names = ['One · Map', 'Two · Design', 'Three · Develop', 'Four · Embed', 'Five · Evolve'];
  for (let n = 1; n <= 5; n++) {
    await page.evaluate(() => { window.UI.navOpenSet = {}; window.renderSidebar(); });
    await heads.nth(n - 1).click();
    await expect.poll(() => page.evaluate(() => window.currentPage + ' ' + window.currentPhase.id)).toBe('phase ' + n);
    await expect(page.locator('#app .overview-video-label')).toHaveText('Phase ' + names[n - 1]);
    await expect(page.locator('#app video source')).toHaveAttribute('src', 'assets/media/workforce-readiness/work-phase-' + n + '.mp4');
  }
  await page.locator('.sidebar [onclick]', { hasText: /5\.1\s*Workforce Dashboard/ }).first().click();
  await expect.poll(() => page.evaluate(() => window.currentPage)).toBe('phase5');
});
