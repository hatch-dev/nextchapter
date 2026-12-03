// @ts-check
/* ─────────────────────────────────────────────────────────────
   gov-regime-doc.spec.js — a regime's standards document, uploaded on
   one device, opens on another (GOV-MU-006, G-08, 3 Dec 2026)

   The picker takes PDF and Word documents, but every document was
   opened as a PDF, so a colleague opening a Word document got "Failed to
   load PDF document". A PDF opens in a tab; anything else downloads
   under the name it was uploaded with. Either way it is the same bytes.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const GOVERNANCE = process.env.PW_GOV_PATH || 'enterprises/responsible-ai-governance';

async function openRegime(page, gid) {
  await page.evaluate(() => go('step', '2.4'));
  await expect.poll(() => page.evaluate(() => currentPage + ' ' + currentStep)).toBe('step 2.4');
  await page.evaluate((g) => { UI.c24Tab = 'reg'; UI.regOpen = g; render(); }, gid);
}

test('G-08: a Word document uploaded by A downloads for B under its own name; a PDF opens in a tab', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  const gid = 'reg-g08-' + Date.now().toString(36);
  await page.evaluate((g) => { data.regimes = (data.regimes || []).concat([{ id: g, name: 'Document regime', type: 'regulation', summary: '', obligations: [], scoping: { judgment: 'applies', reason: 'Test', by: 'Tester', at: Date.now() } }]); saveData(); }, gid);
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'regimes')) || []).some((g) => g.id === gid), { timeout: 20_000 }).toBe(true);
  await openRegime(page, gid);

  const docx = { name: 'Standard clauses.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK\u0003\u0004 word document bytes ' + 'x'.repeat(500)) };
  await page.locator('#app input[type=file][onchange*="regimeDocPicked"]').first().setInputFiles(docx);
  await expect.poll(async () => ((((await serverValue(page, 'ai-governance', 'regimes')) || []).find((g) => g.id === gid) || {}).doc || {}).name, { timeout: 20_000 }).toBe(docx.name);

  await expect.poll(() => otherDevice.evaluate((g) => !!(((data.regimes || []).find((x) => x.id === g) || {}).doc), gid), { timeout: 30_000 }).toBe(true);
  await openRegime(otherDevice, gid);
  const chip = otherDevice.locator('#app button[onclick*="viewRegimeDoc"]').first();
  const [download] = await Promise.all([otherDevice.waitForEvent('download'), chip.click()]);
  expect(download.suggestedFilename()).toBe(docx.name);
  const fs = require('fs');
  expect(fs.readFileSync(await download.path()).equals(docx.buffer)).toBe(true);

  // A replaces it with a PDF: B's press opens a tab with exactly those bytes.
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.locator('#app button[onclick*="removeRegimeDoc"]').click();
  await expect.poll(async () => !!((((await serverValue(page, 'ai-governance', 'regimes')) || []).find((g) => g.id === gid) || {}).doc), { timeout: 20_000 }).toBe(false);
  const pdf = { name: 'Standard.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% test bytes ' + 'y'.repeat(500) + '\n%%EOF') };
  await page.locator('#app input[type=file][onchange*="regimeDocPicked"]').first().setInputFiles(pdf);
  await expect.poll(() => otherDevice.evaluate((g) => ((((data.regimes || []).find((x) => x.id === g) || {}).doc) || {}).name, gid), { timeout: 30_000 }).toBe(pdf.name);
  await openRegime(otherDevice, gid);
  await otherDevice.evaluate(() => { window.__opened = []; const o = window.open; window.open = function (u) { window.__opened.push(u); return o.apply(this, arguments); }; });
  const [tab] = await Promise.all([otherDevice.context().waitForEvent('page'), otherDevice.locator('#app button[onclick*="viewRegimeDoc"]').first().click()]);
  expect(tab).toBeTruthy();
  const got = await otherDevice.evaluate(async () => { const r = await fetch(window.__opened[0]); const b = await r.blob(); return { type: b.type, bytes: Array.from(new Uint8Array(await b.arrayBuffer())) }; });
  expect(got.type).toBe('application/pdf');
  expect(Buffer.from(got.bytes).equals(pdf.buffer)).toBe(true);
});
