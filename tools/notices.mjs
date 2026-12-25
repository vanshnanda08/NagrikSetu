// Both connection notices must be on screen, not somewhere down the page.
// They were once laid out inside the page, 1,658px down on an 844px phone.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { API, APP } from './http.mjs';

const sizes = [[390, 844], [768, 1024], [1440, 900]];
const notices = {
  'You are offline.': (context) => context.setOffline(true),
  // The API gives no answer, which is what a sleeping server looks like.
  'Starting the demo server.': (context) => context.route(`${API}/**`, (route) => route.abort()),
};

/** The whole notice is inside the window and nothing is drawn over it. */
async function assertVisible(page, text, where) {
  const notice = page.getByRole('status').filter({ hasText: text });
  await notice.waitFor({ state: 'visible', timeout: 15_000 });
  const box = await notice.evaluate((element) => {
    const { top, bottom, left, right } = element.getBoundingClientRect();
    const front = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return { top, bottom, left, right, width: innerWidth, height: innerHeight, inFront: element.contains(front) };
  });
  const detail = `${where}: "${text}" ${JSON.stringify(box)}`;
  assert.ok(box.top >= 0 && box.bottom <= box.height, `off screen vertically, ${detail}`);
  assert.ok(box.left >= 0 && box.right <= box.width, `off screen horizontally, ${detail}`);
  assert.ok(box.inFront, `covered by something else, ${detail}`);
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [width, height] of sizes) {
    for (const [text, trigger] of Object.entries(notices)) {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      const offline = text.startsWith('You');
      if (!offline) await trigger(context);
      await page.goto(`${APP}/dashboard`, { waitUntil: 'load' });
      if (offline) await trigger(context);
      await assertVisible(page, text, `${width}px`);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await assertVisible(page, text, `${width}px after scrolling`);
      await context.close();
      console.log(`${width}px  ${text}  visible`);
    }
  }
  console.log('Connection notices: 6 combinations passed.');
} finally {
  await browser.close();
}
