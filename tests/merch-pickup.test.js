'use strict';
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { startSite } = require('./helpers/site');

describe('pickup page', { concurrency: 4 }, () => {
  let site;
  before(async () => { site = await startSite(); });
  after(() => site.stop());

  const BAG = [{ id: 'big-dill-tee', name: 'Big Dill Tee', price: 35, image: 'x.jpg', size: 'M', qty: 2 }];
  const RETURN = 'merch-pickup.html?status=success&checkout_session_id=chse_1';
  const PENDING = { result: 'success', status: 'pending' };
  const PAID = { result: 'success', status: 'paid', pickup: 'TSJ-4K7P', items: ['Big Dill Tee (M) x 2', 'Nice Rack Tee (L) x 1'], total: '$113.40' };
  const arrive = (helper, options) => site.open(RETURN, { on: true, bag: BAG, helper, ...options });
  const main = (page) => page.innerText('main');
  const waitForText = (page, text) => page.locator('main').getByText(text).waitFor();

  for (const url of ['merch-pickup.html', 'merch-pickup.html?status=success']) {
    test(`no order in the address (${url}): says so, asks nothing`, async () => {
      const page = await site.open(url, { on: true, bag: BAG });
      await waitForText(page, 'No order to show here.');
      assert.ok(await page.locator('main a[href="merch.html"]').isVisible());
      assert.equal(page.sent.length, 0);
      assert.deepEqual(await page.bag(), BAG);
      assert.deepEqual(page.errors, []);
    });
  }

  test('the address says success but Shift4 has not confirmed: only "checking"', async () => {
    const page = await arrive(() => PENDING);
    await page.waitForTimeout(300);
    const text = await main(page);
    assert.match(text, /Checking your payment/i);
    assert.doesNotMatch(text, /paid|all set|TSJ-/i);
    const { type, ...sent } = page.sent[0];
    assert.deepEqual(sent, { action: 'status', session: 'chse_1' });
    assert.deepEqual(await page.bag(), BAG);
  });

  test('confirmed a moment later: pickup number, order, total, empty bag', async () => {
    const page = await arrive((_, n) => (n === 1 ? PENDING : PAID), { clock: true });
    await page.waitForTimeout(200);
    await page.clock.runFor(4100);
    await waitForText(page, 'TSJ-4K7P');
    const text = await main(page);
    for (const part of [/You're all set/i, /We'll email you when your order is set aside\./, /Big Dill Tee \(M\) x 2/, /Nice Rack Tee \(L\) x 1/, /\$113\.40/, /1911 11th St/]) {
      assert.match(text, part);
    }
    assert.doesNotMatch(text, /Checking/i);
    assert.deepEqual(await page.bag(), []);
    await page.clock.runFor(20000);
    assert.equal(page.sent.length, 2, 'stops asking once paid');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(page.errors, []);
  });

  for (const [what, helper] of [['still not confirmed', () => PENDING], ['the helper cannot be reached', () => 'offline']]) {
    test(`${what} after a minute: stops, explains, keeps the bag`, async () => {
      const page = await arrive(helper, { clock: true });
      for (let i = 0; i < 18; i++) { await page.waitForTimeout(40); await page.clock.runFor(4000); }
      await waitForText(page, "We haven't seen your payment yet. If you were charged, message us and we'll sort it out.");
      assert.ok(await page.locator('main a[href="contact.html"]').isVisible());
      assert.ok(page.sent.length >= 14 && page.sent.length <= 17, `asked ${page.sent.length} times`);
      const asked = page.sent.length;
      await page.clock.runFor(20000);
      assert.equal(page.sent.length, asked);
      assert.deepEqual(await page.bag(), BAG);
    });
  }

  test('closed before it was paid: says so, keeps the bag', async () => {
    const page = await arrive(() => ({ result: 'success', status: 'closed' }));
    await waitForText(page, 'That checkout closed before it was paid.');
    assert.ok(await page.locator('main a[href="merch.html"]').isVisible());
    assert.deepEqual(await page.bag(), BAG);
  });

  test('item names are shown as text, never run', async () => {
    const page = await arrive(() => ({ ...PAID, items: ['<img src=x onerror="window.hacked=1">'] }));
    await waitForText(page, '<img src=x');
    assert.equal(await page.evaluate(() => window.hacked), undefined);
    assert.equal(await page.locator('main li img').count(), 0);
  });

  test('stays out of search engines and the sitemap', () => {
    const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.match(read('merch-pickup.html'), /<meta name="robots" content="noindex/);
    assert.doesNotMatch(read('sitemap.xml'), /merch-pickup/);
  });

  test('privacy page covers paying online', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'privacy.html'), 'utf8');
    assert.doesNotMatch(html, /paid in person at the bar/);
    assert.match(html, /<strong>Merch orders<\/strong> \(merch\.html\)/);
    assert.match(html, /<strong>Shift4<\/strong>, our payment company\. We never see or store your card number\./);
    assert.match(html, /merch orders paid online, in private spreadsheets we control/);
    assert.match(html, /Last updated December 31, 2026/);
  });
});
