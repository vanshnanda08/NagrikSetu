// Faults found after the 28 December release, checked on screen. The data comes from the API under test; what a check
// needs to be different (a long landmark, a refusal, a signed-in supervisor) is answered inside the browser, so nothing
// is written. Pass part of a name to run only those checks.
import { chromium } from 'playwright';
import { expect } from 'playwright/test';
import assert from 'node:assert/strict';
import { API, APP, json } from './http.mjs';

const HOME = { latitude: 30.329, longitude: 76.3725, accuracy: 8 };
const ANY_ORIGIN = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const WAIT = 15_000;
const items = (await json('/public/issues?limit=25')).items;
const issue = await json(`/public/issues/${items[0].id}`);
const reports = await json(`/public/issues/${issue.id}/reports`);
const categories = await json('/categories');
const browser = await chromium.launch({ channel: 'chrome' });

async function open({ width = 1280, height = 720, role = null, geo = null } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  if (role) {
    await context.route(`${APP}/api/auth/refresh`, (route) => route.fulfill({
      json: { accessToken: 'check', userId: '00000000-0000-4000-8000-000000000001', fullName: 'Check Person', role },
    }));
    // The made-up token is never sent to the server.
    await context.route(`${API}/**`, (route) => {
      const headers = { ...route.request().headers() };
      delete headers.authorization;
      return route.continue({ headers });
    });
  }
  return { context, page };
}
/** Answers one API path, after any catch-all, with the given data. */
const answer = (context, path, body, status = 200) => context.route((url) => url.href.split('?')[0] === API + path, (route) =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: ANY_ORIGIN })
    : route.fulfill({ status, json: body, headers: ANY_ORIGIN }));
const text = (page) => page.locator('body').innerText();
const widerThanWindow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function photo(page) {
  const data = await page.evaluate(() => Object.assign(document.createElement('canvas'), { width: 600, height: 400 }).toDataURL('image/jpeg').split(',')[1]);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') });
}

const checks = {
  async 'a failed photo upload is reported, not saved as offline'() {
    const { context, page } = await open({ geo: HOME });
    await context.route('https://api.cloudinary.com/**', (route) => route.fulfill({ status: 500, json: {}, headers: ANY_ORIGIN }));
    await page.goto(`${APP}/report`);
    await photo(page);
    await page.getByRole('combobox', { name: /What is the problem/ }).selectOption(categories[0].code);
    await page.getByText(/Located to within/).waitFor();
    await page.locator('.report-submit button[type=submit]').click();
    await expect(page.locator('.report-submit [role=alert]')).toContainText('photo could not be uploaded');
    await expect(page.getByRole('heading', { name: 'Report a problem' })).toBeVisible();
  },
  async 'a missing photo stays inside the map panel'() {
    const { context, page } = await open();
    await context.route(/res\.cloudinary\.com/, (route) => route.abort());
    await page.goto(`${APP}/issues?view=map`);
    await page.getByText('View these issues as a list').click();
    await page.getByText(/CT-\d{4}-/).first().click();
    const panel = page.locator('.issue-detail-panel');
    await panel.getByRole('img', { name: /photo unavailable/ }).waitFor();
    assert.ok(await panel.evaluate((e) => e.scrollWidth - e.clientWidth) <= 1, 'the panel scrolls sideways');
  },
  async 'the map panel uses public words and names the complaint a merged one joined'() {
    const { context, page } = await open();
    await context.route(/\/public\/issues\/bbox/, async (route) => {
      const real = await (await route.fetch()).json();
      const merged = (one) => ({ ...one, mergedIntoId: issue.id, mergedIntoRef: 'CT-2099-000001', distinctReporterCount: 0 });
      await route.fulfill({ json: Array.isArray(real) ? real.map(merged) : { ...real, items: real.items.map(merged) }, headers: ANY_ORIGIN });
    });
    await context.route(/\/history$/, (route) => route.fulfill({ headers: ANY_ORIGIN, json: [{ fromStatus: 'NEW', toStatus: 'ACKNOWLEDGED', actorRole: 'SUPERVISOR', note: null, createdAt: new Date().toISOString() }] }));
    await page.goto(`${APP}/issues?view=map`);
    await page.getByText('View these issues as a list').click();
    await page.getByText(/CT-\d{4}-/).first().click();
    const panel = page.locator('.issue-detail-panel');
    await expect(panel).toContainText('Seen by the department');
    await expect(panel).toContainText('CT-2099-000001');
    await expect(panel).not.toContainText('0 people');
  },
  async 'the first report of a group has no distance from its own middle'() {
    const { context, page } = await open();
    await answer(context, `/public/issues/${issue.id}/reports`, [{ ...reports[0], clusterDecision: 'NEW_ISSUE', clusterDistanceM: 272, effectiveRadiusM: 151 }]);
    await page.goto(`${APP}/issues/${issue.id}/cluster`);
    await expect(page.getByRole('button', { name: /#1/ })).toContainText('First report');
    await expect(page.getByRole('button', { name: /#1/ })).not.toContainText('272');
  },
  async 'a page past the end of the list says so'() {
    const { page } = await open();
    await page.goto(`${APP}/issues?offset=100000`);
    await expect(page.getByText('There is nothing on this page.')).toBeVisible();
  },
  async 'a ward that is not an id is ignored'() {
    const { page } = await open();
    await page.goto(`${APP}/issues?ward=abc`);
    await page.getByText(/CT-\d{4}-|issues · showing/).first().waitFor();
    assert.doesNotMatch(await text(page), /UUID/);
  },
  async 'a number with a slash is not reported as a broken service'() {
    const { page } = await open();
    await page.goto(`${APP}/dashboard`);
    const box = page.getByRole('textbox').first();
    await box.fill('ABC/DEF');
    await box.press('Enter');
    await expect(page.getByText('Complaint numbers look like')).toBeVisible();
  },
  async 'a long landmark does not widen the page, and near is not doubled'() {
    const { context, page } = await open({ width: 390, height: 844 });
    const long = 'near ' + 'y'.repeat(190);
    await answer(context, `/public/issues/${issue.id}/reports`, [{ ...reports[0], landmark: long }]);
    await page.goto(`${APP}/issues/${issue.id}`);
    await page.getByText(long).first().waitFor({ state: 'attached' });
    assert.ok(await widerThanWindow(page) <= 0, 'the page scrolls sideways');
    assert.doesNotMatch(await text(page), /near near/i);
  },
  async 'offline, the report form says why problem types are missing'() {
    const { context, page } = await open({ width: 390, height: 844 });
    await context.route(`${API}/categories**`, (route) => route.abort('internetdisconnected'));
    // The page hears that the connection dropped only once it is running, which its first request shows.
    const asked = page.waitForRequest(`${API}/categories`);
    await page.goto(`${APP}/report`);
    await asked;
    await context.setOffline(true);
    await expect(page.getByText('cannot load without a connection')).toBeVisible({ timeout: 30_000 });
  },
  async 'the report form stays when the map cannot be fetched'() {
    const { context, page } = await open({ width: 390, height: 844 });
    await context.route(/\/_next\/static\/.*\.js$/, async (route) => {
      const response = await route.fetch();
      return (await response.text()).includes('leaflet-container') ? route.abort('internetdisconnected') : route.fulfill({ response });
    });
    await page.goto(`${APP}/report`);
    await expect(page.getByText('The map could not be loaded')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Report a problem' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: /What is the problem/ })).toBeVisible();
  },
  async 'a message below the fold of the report form is brought into view'() {
    const { page } = await open({ width: 1024, height: 544 });
    await page.goto(`${APP}/report`);
    await photo(page);
    await page.locator('figure img').first().waitFor();
    await page.locator('.report-submit button[type=submit]').click();
    await expect(page.getByText('A location is required.')).toBeInViewport({ ratio: 1 });
  },
  async 'the audit log shows entries in a small laptop window'() {
    const { context, page } = await open({ width: 1152, height: 608, role: 'ADMIN' });
    const entry = { at: new Date().toISOString(), kind: 'STATUS', issueId: issue.id, issueRef: issue.publicRef, category: 'Pothole', action: 'NEW → ACKNOWLEDGED', fromStatus: 'NEW', toStatus: 'ACKNOWLEDGED', level: null, actorRole: 'SUPERVISOR', actorName: 'Check Person', note: null };
    await answer(context, '/admin/audit', { items: Array(50).fill(entry), total: 50, offset: 0, limit: 50 });
    await page.goto(`${APP}/admin?view=audit`);
    await page.locator('.audit-table tbody tr').first().waitFor();
    const seen = await page.locator('.audit-table').evaluate((box) => [...box.querySelectorAll('tbody tr')].filter((row) => row.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom + 1).length);
    assert.ok(seen >= 2, `${seen} whole entries are visible`);
  },
  async 'the dashboard Report button shows on phone and tablet, not laptop'() {
    for (const [width, shown] of [[390, true], [768, true], [1023, true], [1024, false], [1440, false]]) {
      const { context, page } = await open({ width, height: 900 });
      await page.goto(`${APP}/dashboard`);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      await page.waitForLoadState('networkidle').catch(() => {});
      await expect(page.locator('.phone-report')).toBeVisible({ visible: shown });
      assert.ok(await widerThanWindow(page) <= 0);
      await context.close();
    }
  },
  async 'a tracked complaint does not push the dashboard past a laptop window'() {
    const { page } = await open();
    await page.goto(`${APP}/dashboard`);
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    await page.waitForLoadState('networkidle').catch(() => {});
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await height();
    const box = page.locator('#complaint-number');
    await box.fill(issue.publicRef);
    await box.press('Enter');
    await expect(page.locator('.complaint-tracker-result')).toBeInViewport({ ratio: 1 });
    assert.equal(await height(), before);
    await page.getByRole('button', { name: 'Close the result' }).click();
    await expect(page.locator('.complaint-tracker-result')).toHaveCount(0);
  },
  async 'offline, a menu page opened for the first time still opens'() {
    for (const [name, heading] of [['Report a problem', 'Report a problem'], ['Explore issues', 'Explore issues']]) {
      const { context, page } = await open({ width: 390, height: 844 });
      // The browser keeps a fetched page for five minutes unless told otherwise, so look later than that.
      await context.clock.install();
      await page.goto(`${APP}/dashboard`);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(1500);
      await context.clock.fastForward('10:00');
      await context.setOffline(true);
      await page.getByRole('button', { name: /menu/i }).click();
      await page.locator('#site-nav').getByRole('link', { name: heading }).click();
      await page.waitForURL(name === 'Report a problem' ? '**/report' : '**/issues');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
      if (name === 'Report a problem') await expect(page.getByRole('combobox', { name: /What is the problem/ })).toBeVisible();
      await context.close();
    }
  },
  async 'a ticket number in the address opens the complaint'() {
    const { page } = await open();
    await page.goto(`${APP}/issues/${issue.publicRef}`);
    await page.waitForURL(`**/issues/${issue.id}`);
  },
  async 'a refusal has no Try again, and a server error is not called a lost connection'() {
    const { context, page } = await open();
    const list = /\/public\/issues\?/;
    await context.route(list, (route) => route.fulfill({ status: 403, json: { status: 403, detail: 'Not for this account.' }, headers: ANY_ORIGIN }));
    await page.goto(`${APP}/issues`);
    await expect(page.getByText('Not for this account.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await context.unroute(list);
    await context.route(list, (route) => route.fulfill({ status: 500, body: '', headers: ANY_ORIGIN }));
    await page.reload();
    await expect(page.getByText('Something went wrong on the server')).toBeVisible({ timeout: 30_000 });
  },
  async 'moderation tools are not offered to another department'() {
    const { context, page } = await open({ role: 'SUPERVISOR' });
    await answer(context, `/issues/${issue.id}/access`, { canAct: false });
    await page.goto(`${APP}/issues/${issue.id}`);
    await page.getByRole('tab', { name: 'Details' }).click();
    await page.getByRole('link', { name: 'How these reports were grouped' }).waitFor();
    await expect(page.getByText('Staff tools')).toHaveCount(0);
    for (const path of ['', '/cluster']) {
      await page.goto(`${APP}/supervisor/issues/${issue.id}${path}`);
      await expect(page.getByText('belongs to another department or ward')).toBeVisible();
    }
  },
  async 'split and merge are not offered once a complaint is finished'() {
    const { context, page } = await open({ role: 'SUPERVISOR' });
    await answer(context, `/issues/${issue.id}/access`, { canAct: true });
    await answer(context, `/public/issues/${issue.id}`, { ...issue, status: 'PENDING_VERIFICATION', mergedIntoId: null });
    await page.goto(`${APP}/supervisor/issues/${issue.id}/cluster`);
    await expect(page.getByText('only be split or merged while a complaint is open')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Split' })).toHaveCount(0);
  },
};

let failed = 0;
try {
  for (const [name, check] of Object.entries(checks).filter(([name]) => name.includes(process.argv[2] ?? ''))) {
    try { await check(); console.log(`PASS  ${name}`); }
    catch (error) { failed += 1; console.log(`FAIL  ${name}\n      ${String(error.message).split('\n')[0]}`); }
    finally { await Promise.all(browser.contexts().map((context) => context.close())); }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
