// What a report draft remembers, and which place it is sent with.
// Every POST /reports and photo upload is answered inside the browser: no report is created.
import { chromium } from 'playwright';
import { expect } from 'playwright/test';
import assert from 'node:assert/strict';
import { API, APP, json } from './http.mjs';

const HOME = { latitude: 30.329, longitude: 76.3725, accuracy: 8 };
const AWAY = { latitude: 30.317, longitude: 76.396, accuracy: 8 }; // 2.6 km away
const NEAR = { latitude: 30.3294, longitude: 76.3725, accuracy: 8 }; // 44 m away
const category = (await json('/categories'))[0].code;
const browser = await chromium.launch({ channel: 'chrome' });
const WAIT = 15_000;

/** A fresh device. `answers` are given to report submissions in order; the last one repeats.
 * Status 0 drops the connection. The background sender is off unless asked for, so nothing leaves the browser. */
async function device(at, answers = [{ status: 201 }], { sender = false } = {}) {
  const context = await browser.newContext({ geolocation: at, permissions: ['geolocation'] });
  if (!sender) await context.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = () => Promise.reject(new Error('Background sender is off in this check'));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  const sent = [];
  await context.route('https://api.cloudinary.com/**', (route) => route.fulfill({
    json: { secure_url: 'https://res.cloudinary.com/local/image/upload/v1/test.jpg' }, headers: { 'access-control-allow-origin': '*' },
  }));
  await context.route(`${API}/reports`, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.continue();
    const headers = request.headers();
    sent.push({ ...request.postDataJSON(), key: headers['idempotency-key'], signedIn: Boolean(headers.authorization) });
    const { status } = answers[Math.min(sent.length, answers.length) - 1];
    if (!status) return route.abort();
    return route.fulfill({
      status, headers: { 'access-control-allow-origin': '*' },
      json: status === 201
        ? { publicRef: 'CT-2099-000001', issueId: crypto.randomUUID(), reportId: 'test', status: 'NEW', clusterDecision: 'CREATED', reportCount: 1, distinctReporterCount: 1 }
        : { status, detail: `Test answer ${status}` },
    });
  });
  return { context, page, sent };
}
async function openReport(page) {
  await page.goto(`${APP}/report`);
  await page.locator('.report-location').waitFor();
}
const located = (page) => page.getByText(/Located to within/).waitFor();
const chooseCategory = (page) => page.getByRole('combobox', { name: /What is the problem/ }).selectOption(category);
async function addPhoto(page) {
  const data = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 400 });
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#ccc'; paint.fillRect(0, 0, 600, 400);
    paint.fillStyle = '#333'; paint.fillRect(150, 100, 200, 150);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  await page.locator('input[type=file]').first().setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') });
  await page.locator('figure img').first().waitFor();
}
const send = (page) => page.locator('.report-submit button[type=submit]').click();
const success = (page) => page.waitForURL('**/report/success/**');
const savedDraft = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('civictrack-offline', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const get = open.result.transaction('drafts').objectStore('drafts').get('report');
    get.onsuccess = () => { open.result.close(); resolve(get.result ?? null); };
  };
}));
/** Puts back exactly what an older version of the app stored. */
const storeDraft = (page, draft) => page.evaluate((value) => new Promise((resolve, reject) => {
  const open = indexedDB.open('civictrack-offline', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('drafts', 'readwrite');
    tx.objectStore('drafts').put(value, 'report');
    tx.oncomplete = () => { open.result.close(); resolve(); };
  };
}), draft);
/** A new citizen in the local database. */
async function register() {
  const person = { email: `draft-${crypto.randomUUID()}@example.test`, password: 'draft-check-password' };
  await json('/auth/register', { method: 'POST', body: { ...person, fullName: 'Draft check' } });
  return person;
}
/** Signs in from the report form itself, the way a guest would. */
async function signInOnForm(page, button = 'Sign in first') {
  const person = await register();
  await page.locator('.report-submit').getByRole('button', { name: button }).click();
  await submitSignIn(page, person);
}
async function submitSignIn(page, person) {
  const dialog = page.locator('dialog.ct-dialog');
  await dialog.getByLabel('Email').fill(person.email);
  await dialog.getByLabel('Password').fill(person.password);
  await dialog.locator('button[type=submit]').click();
  await page.getByRole('button', { name: 'Your account' }).waitFor();
}
/** Signed in through the app's own route, before any page is opened. */
async function signIn(context) {
  const person = await register();
  const response = await context.request.post(`${APP}/api/auth/login`, { data: person });
  assert.equal(response.status(), 200);
  return { ...person, userId: (await response.json()).userId };
}
/** Saves a report in the outbox, the way the form does when there is no connection. */
const saveJob = (page, job) => page.evaluate((value) => new Promise((resolve, reject) => {
  const open = indexedDB.open('civictrack-offline', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put(value);
    tx.oncomplete = () => { open.result.close(); resolve(); };
  };
}), { id: crypto.randomUUID(), userId: null, body: { photoUrl: 'https://res.cloudinary.com/local/image/upload/v1/test.jpg' },
  blob: null, cloud: '', preset: '', createdAt: Date.now(), nextAttempt: 0, attempts: 0, state: 'pending', ...job });
/** Answers the background sender instead of the server, so no report is created. */
async function answerSender(context, answer, until = null) {
  const asked = [];
  await context.route('**/api/offline-report', async (route) => {
    asked.push(route.request().postDataJSON());
    await until;
    const { status, ...json } = answer();
    return route.fulfill({ status, json });
  });
  return asked;
}
const settle = (page) => page.waitForTimeout(600);
const near = (body, place) => Math.abs(body.lat - place.latitude) < 1e-6 && Math.abs(body.lng - place.longitude) < 1e-6;
const blank = { categoryCode: null, manualPin: false, description: '', landmark: '', photo: null, photoUrl: null };

const checks = {
  'H1 opening the form saves nothing, and the report goes to the current place': async () => {
    const { context, page, sent } = await device(HOME);
    await openReport(page); await located(page); await settle(page);
    assert.equal(await savedDraft(page), null);
    await context.setGeolocation(AWAY);
    await openReport(page); await located(page);
    await addPhoto(page); await chooseCategory(page); await send(page); await success(page);
    assert.ok(near(sent[0], AWAY), JSON.stringify(sent[0]));
    await context.close();
  },
  'H1 a blank draft left by the older version is ignored and removed': async () => {
    const { context, page, sent } = await device(AWAY);
    await openReport(page); await settle(page);
    await storeDraft(page, { ...blank, lat: HOME.latitude, lng: HOME.longitude, accuracyM: 8 });
    await openReport(page); await located(page); await settle(page);
    assert.equal(await savedDraft(page), null);
    await addPhoto(page); await chooseCategory(page); await send(page); await success(page);
    assert.ok(near(sent[0], AWAY));
    await context.close();
  },
  'H1 a real draft reopened 2.6 km away cannot be sent until a place is chosen': async () => {
    for (const [button, expected] of [['Keep the saved location', HOME], ['Use where I am now', AWAY]]) {
      const { context, page, sent } = await device(HOME);
      await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page); await settle(page);
      assert.equal((await savedDraft(page)).lat, HOME.latitude);
      await context.setGeolocation(AWAY);
      await openReport(page);
      await page.getByText('You are 2.6 km from the place saved with this draft.').waitFor();
      await send(page);
      await page.getByText('Choose which location to send first.').waitFor();
      assert.equal(sent.length, 0);
      await page.getByRole('button', { name: button }).click();
      await send(page); await success(page);
      assert.ok(near(sent[0], expected), button);
      await context.close();
    }
  },
  'H1 a real draft reopened nearby keeps its place without a question': async () => {
    const { context, page, sent } = await device(HOME);
    await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page); await settle(page);
    await context.setGeolocation(NEAR);
    await openReport(page);
    await page.getByText('Using the location saved with your draft.').waitFor();
    await expect(page.getByText('Choose which location to send.')).toHaveCount(0);
    await send(page); await success(page);
    assert.ok(near(sent[0], HOME));
    await context.close();
  },
  'H2 opening the form while signed in does not block the next person': async () => {
    const { context, page, sent } = await device(HOME);
    const { userId } = await signIn(context);
    await openReport(page); await located(page); await settle(page);
    assert.equal(await savedDraft(page), null);
    // What the older version stored for a signed-in person who only looked.
    await storeDraft(page, { ...blank, lat: HOME.latitude, lng: HOME.longitude, accuracyM: 8, ownerId: userId });
    await context.clearCookies();
    await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page);
    await expect(page.getByText(/belongs to its original account/)).toHaveCount(0);
    await send(page); await success(page);
    assert.equal(sent[0].signedIn, false);
    await context.close();
  },
  'H2 a signed-in draft gets its owner with the first thing added': async () => {
    const { context, page, sent } = await device(HOME);
    const { userId } = await signIn(context);
    await openReport(page); await located(page); await chooseCategory(page); await settle(page);
    assert.equal((await savedDraft(page)).ownerId, userId);
    await addPhoto(page); await send(page); await success(page);
    assert.equal(sent[0].signedIn, true);
    await context.close();
  },
  'H3 a refused guest report is sent from the account the person signs in to': async () => {
    const { context, page, sent } = await device(HOME, [{ status: 422 }, { status: 201 }]);
    await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page);
    await send(page); await page.getByText(/Test answer 422/).waitFor();
    await signInOnForm(page);
    await expect(page.locator('.report-submit').getByText(/anonym/i)).toHaveCount(0);
    await send(page); await success(page);
    assert.deepEqual(sent.map((body) => body.signedIn), [false, true]);
    assert.notEqual(sent[0].key, sent[1].key);
    await context.close();
  },
  'H3 a guest report with an unknown result keeps its ID and stays anonymous': async () => {
    const { context, page, sent } = await device(HOME, [{ status: 503 }, { status: 422 }, { status: 201 }]);
    await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page);
    await send(page); await page.getByText(/Test answer 503/).waitFor();
    await page.getByText(/may already have been sent without an account/).waitFor();
    await page.locator('header').getByRole('button', { name: /sign in/i }).first().click();
    await submitSignIn(page, await register());
    await send(page); await page.getByText(/Test answer 422/).waitFor();
    await send(page); await success(page);
    assert.deepEqual(sent.map((body) => body.signedIn), [false, false, false]);
    assert.equal(new Set(sent.map((body) => body.key)).size, 1);
    await context.close();
  },
  'H3 a dropped connection queues the same submission ID and owner': async () => {
    const { context, page, sent } = await device(HOME, [{ status: 0 }]);
    await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page);
    await send(page); await page.waitForURL('**/report/outbox');
    const jobs = await page.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open('civictrack-offline', 1);
      open.onsuccess = () => {
        const all = open.result.transaction('outbox').objectStore('outbox').getAll();
        all.onsuccess = () => { open.result.close(); resolve(all.result.map(({ id, userId }) => ({ id, userId }))); };
      };
    }));
    assert.deepEqual(jobs, [{ id: sent[0].key, userId: null }]);
    await context.close();
  },
  'M1 another person\'s draft is not shown, and can be deleted to start again': async () => {
    const { context, page, sent } = await device(HOME);
    await signIn(context);
    await openReport(page); await located(page); await addPhoto(page); await chooseCategory(page);
    await page.getByLabel('Description (optional)').fill('Only for the first person'); await settle(page);
    await context.clearCookies();
    await page.goto(`${APP}/report`);
    await page.getByText(/unfinished report from another account/).waitFor();
    assert.ok(!(await page.locator('main').innerHTML()).includes('Only for the first person'));
    assert.equal(await page.locator('main img, main form').count(), 0);
    await page.getByRole('button', { name: 'Start a new report' }).click();
    assert.ok(await savedDraft(page), 'one press must not delete it');
    await page.getByRole('button', { name: 'Delete it and start new' }).click();
    await located(page);
    assert.equal(await page.getByLabel('Description (optional)').inputValue(), '');
    assert.equal(await page.locator('figure img').count(), 0);
    await addPhoto(page); await chooseCategory(page); await send(page); await success(page);
    assert.equal(sent[0].signedIn, false);
    await context.close();
  },
  'M5 a report saved offline is sent soon after the connection returns': async () => {
    const { context, page } = await device(HOME, undefined, { sender: true });
    const asked = await answerSender(context, () => ({ status: 201, publicRef: 'CT-2099-000001' }));
    await page.goto(`${APP}/report/outbox`);
    await page.getByText('No reports are waiting on this device.').waitFor();
    await context.setOffline(true);
    // What the sender leaves behind after finding no connection for a while.
    await saveJob(page, { offline: true, attempts: 3, nextAttempt: Date.now() + 240_000 });
    assert.equal(asked.length, 0);
    const back = Date.now();
    await context.setOffline(false);
    await page.getByRole('heading', { name: 'Sent', exact: true }).waitFor({ timeout: 10_000 });
    assert.ok(Date.now() - back < 10_000);
    assert.equal(asked.length, 1);
    await context.close();
  },
  'M6 a report that needs its account waits, then is sent after signing in': async () => {
    const { context, page } = await device(HOME, undefined, { sender: true });
    const person = await signIn(context);
    let back = false;
    const asked = await answerSender(context, () => back
      ? { status: 201, publicRef: 'CT-2099-000001' }
      : { status: 401, detail: 'Sign in to the account that saved this report.', signIn: true });
    await context.clearCookies();
    await page.goto(`${APP}/report/outbox`);
    await page.getByText('No reports are waiting on this device.').waitFor();
    await saveJob(page, { userId: person.userId });
    await page.reload();
    await page.getByRole('heading', { name: 'Waiting for you to sign in' }).waitFor();
    await settle(page);
    assert.equal(asked.length, 1, 'it does not keep asking');
    back = true;
    await page.locator('main').getByRole('button', { name: 'Sign in' }).click();
    await submitSignIn(page, person);
    await page.getByRole('heading', { name: 'Sent', exact: true }).waitFor();
    assert.equal(asked.length, 2);
    await context.close();
  },
  'M7 a page opened with a forced refresh still shows that its report was sent': async () => {
    const { context, page } = await device(HOME, undefined, { sender: true });
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const asked = await answerSender(context, () => ({ status: 201, publicRef: 'CT-2099-000001' }), held);
    await page.goto(`${APP}/report/outbox`);
    await page.getByText('No reports are waiting on this device.').waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    await saveJob(page, {});
    // A forced refresh leaves the page outside the background sender's control.
    const browserControl = await context.newCDPSession(page);
    const loaded = page.waitForEvent('load');
    await browserControl.send('Page.reload', { ignoreCache: true });
    await loaded;
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller), null);
    await page.getByRole('heading', { name: 'Waiting to send' }).waitFor();
    release();
    await page.getByRole('heading', { name: 'Sent', exact: true }).waitFor();
    assert.equal(asked.length, 1);
    await context.close();
  },
};

try {
  for (const [name, check] of Object.entries(checks)) {
    if (process.argv[2] && !name.startsWith(process.argv[2])) continue;
    await check();
    console.log(`PASS ${name}`);
  }
} finally {
  await browser.close();
}
