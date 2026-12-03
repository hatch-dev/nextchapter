// @ts-check
/* ─────────────────────────────────────────────────────────────
   gov-board-settings.spec.js — the Responsible AI Board's next review
   (GOV-MU-007, G-10, 3 Dec 2026)

   The Board settings' Save ran saveEF first; its repaint emptied the
   "Next review date" box before saveEthBoardDate read it, so the date
   never saved, for anyone. And while a colleague edits those settings,
   a review logged on the Board Review page lands in the archive as it
   was logged: both saves land. G-11: the arriving log repainted the
   colleague's page and wiped their unsaved settings; the settings cards
   are data-draft now, so what is typed there survives a colleague's save.
   ───────────────────────────────────────────────────────────── */
const { test, expect, signIn, serverValue } = require('./fixtures');

const GOVERNANCE = process.env.PW_GOV_PATH || 'enterprises/responsible-ai-governance';

async function openBoardSettings(page) {
  await page.evaluate(() => go('step', '5.1'));
  // 5.1 is the Governance Dashboard (on a new workspace it opens as the phase 5 page, which hosts it)
  await expect.poll(async () => { await page.evaluate(() => { UI.dashManage = 'ethboard'; render(); }); return page.locator('#eb_nextReview').count(); }, { timeout: 30_000 }).toBe(1);
}
const board = async (page) => (((await serverValue(page, 'ai-governance', 'ethicalFramework')) || {}).board) || {};

test('G-10: the Board settings save the next review date', async ({ page, account }) => {
  await signIn(page, GOVERNANCE, account);
  await openBoardSettings(page);
  await page.locator('#eb_nextReview').fill('2027-01-14');
  await page.locator('#app button[onclick*="saveEthBoardDate"]').first().click();
  await expect.poll(async () => (await board(page)).nextReview, { timeout: 20_000 }).toBe('2027-01-14');
  await expect(page.locator('#eb_nextReview')).toHaveValue('2027-01-14');
});

test('GOV-MU-007: a Board review logged while a colleague edits the next review: both land', async ({ page, otherDevice, account }) => {
  test.setTimeout(180_000);
  await signIn(page, GOVERNANCE, account);
  await signIn(otherDevice, GOVERNANCE, account);
  // A works down the Board Review agenda.
  await page.evaluate(() => go('ethicsov'));
  await expect(page.getByRole('button', { name: 'Mark Review Complete' })).toBeVisible({ timeout: 30_000 });
  await page.locator('#app button', { hasText: 'Mark reviewed' }).first().click();
  await page.locator('#ethrev_notes').fill('Board agreed to retire two flags');
  // B edits the next review, not saved yet.
  await openBoardSettings(otherDevice);
  await otherDevice.locator('#bd_cadence').selectOption('monthly');
  await otherDevice.locator('#bd_cadenceDetail').fill('Next review adds the vendor audit');
  // picked as the date picker does it: value, then input and change (fill() on a date box fires no input event)
  await otherDevice.locator('#eb_nextReview').evaluate((e) => { e.focus(); e.value = '2027-02-11'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); });
  await expect(otherDevice.locator('#eb_nextReview')).toHaveValue('2027-02-11');
  // A logs the review; then B saves.
  await page.getByRole('button', { name: 'Mark Review Complete' }).click();
  await expect.poll(async () => ((await serverValue(page, 'ai-governance', 'reviewLog')) || []).filter((e) => e.kind === 'ethics').length, { timeout: 20_000 }).toBe(1);
  await expect.poll(() => otherDevice.evaluate(() => (data.reviewLog || []).length), { timeout: 30_000 }).toBe(1);
  await otherDevice.locator('#app button[onclick*="saveEthBoardDate"]').first().click();
  await expect.poll(async () => { const b = await board(page); return [b.cadence, b.cadenceDetail, b.nextReview].join(' | '); }, { timeout: 20_000 }).toBe('monthly | Next review adds the vendor audit | 2027-02-11');
  const log = ((await serverValue(page, 'ai-governance', 'reviewLog')) || []).filter((e) => e.kind === 'ethics');
  expect(log.length).toBe(1);
  expect(log[0].notes).toBe('Board agreed to retire two flags');
  expect(log[0].items[1]).toBe(true);
});
