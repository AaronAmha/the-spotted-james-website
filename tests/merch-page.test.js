'use strict';
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert');
const { startSite } = require('./helpers/site');

describe('merch page', { concurrency: 4 }, () => {
let site;
before(async () => { site = await startSite(); });
after(() => site.stop());

const BAG = [{ id: 'big-dill-tee', size: 'M', qty: 2 }];
const PAY_URL = 'https://pay.shift4.com/link_1';
const paid = () => ({ result: 'success', payUrl: PAY_URL });

async function openBag(options) {
  const page = await site.open('merch.html', { bag: BAG, ...options });
  // Not page.click: the header button pulses, so it never counts as "still".
  await page.locator(options?.width >= 900 ? '#cart-open' : '#sticky-open').evaluate((b) => { b.focus(); b.click(); });
  await page.waitForSelector('#bag.is-open');
  await page.waitForFunction(() => !document.getElementById('bag').getAnimations({ subtree: true }).length);
  return page;
}
const payButton = (page) => page.getByRole('button', { name: 'Pay & reserve' });
const reserveButton = (page) => page.getByRole('button', { name: 'Reserve my order' });
const fill = async (page, { name = 'Pat Guest', email = 'pat@example.com', phone = '303-555-0100' } = {}) => {
  const form = page.locator('#o-form');   // the footer has an "Email" link too
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Phone').fill(phone);
};
const problem = (page) => page.locator('#o-error');
const comeBack = (page) => page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

for (const width of [390, 1280]) {
  test(`off: reserve now, pay at the bar (${width}px)`, async () => {
    const page = await openBag({ width });
    assert.ok(await reserveButton(page).isVisible());
    assert.equal(await payButton(page).count(), 0);
    const text = await page.innerText('body');
    for (const part of [/pay when you pick it up at the bar/, /No card needed\./, /Pay when you grab it\./, /Total, due at pickup/, /Nothing to pay now\./]) {
      assert.match(text, part);
    }
    assert.doesNotMatch(text, /pay online|Shift4|pay here|sales tax/i);
    assert.deepEqual(page.errors, []);
  });

  test(`on: pay now, pick up at the bar (${width}px)`, async () => {
    const page = await openBag({ width, on: true });
    assert.ok(await payButton(page).isVisible());
    assert.equal(await reserveButton(page).count(), 0);
    const text = await page.innerText('body');
    for (const part of [/Pay here and pick yours up at the bar\./, /Pay online\./, /We email you/, /Total, sales tax included/, /\$70/, /card on Shift4's page/]) {
      assert.match(text.replace(/’/g, "'"), part);
    }
    assert.doesNotMatch(text, /due at pickup|No card needed|Nothing to pay now|pay when you|pay at the bar/i);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    assert.deepEqual(page.errors, []);
  });
}

test('off: the order is emailed to the bar, as today', async () => {
  const page = await openBag({ helper: paid });
  await fill(page);
  await reserveButton(page).click();
  await page.getByText(/You.re set, Pat/).waitFor();
  assert.equal(page.mailed.length, 1);
  assert.equal(page.mailed[0].items, '2 x Big Dill Tee (Black), size M');
  assert.equal(page.mailed[0].total, '$70, due at pickup');
  assert.equal(page.sent.length, 0);
  assert.deepEqual(await page.bag(), []);
  await comeBack(page);
  assert.match(await page.innerText('#bag'), /You.re set, Pat/i, 'the confirmation stays up');
});

test('on: sends only shirts, sizes and quantities, then goes to Shift4', async () => {
  const page = await openBag({ on: true, helper: paid });
  await fill(page);
  await payButton(page).click();
  await page.waitForURL(PAY_URL);
  assert.equal(page.sent.length, 1);
  const [{ type, items, ...sent }] = page.sent;
  assert.match(type, /^application\/x-www-form-urlencoded/);
  assert.deepEqual(sent, { action: 'create', name: 'Pat Guest', phone: '303-555-0100', email: 'pat@example.com', _gotcha: '' });
  assert.deepEqual(JSON.parse(items), BAG);
  assert.equal(page.mailed.length, 0, 'the bar is only told once it is paid');
});

for (const [what, who] of [['no name', { name: ' ' }], ['no email', { email: '' }], ['a broken email', { email: 'pat@' }]]) {
  test(`on, ${what}: sends nothing`, async () => {
    const page = await openBag({ on: true, helper: paid });
    await fill(page, who);
    await payButton(page).click();
    await page.waitForTimeout(150);
    assert.equal(page.sent.length, 0);
    assert.ok(await payButton(page).isEnabled());
  });
}

test('on: a bot that ticks the hidden box is flagged', async () => {
  const page = await openBag({ on: true, pay: 'stay', helper: paid });
  assert.equal(await page.locator('#o-bot').isVisible(), false);
  await fill(page);
  await page.evaluate(() => { document.getElementById('o-bot').checked = true; });
  await payButton(page).click();
  await page.waitForTimeout(150);
  assert.ok(page.sent[0]._gotcha);
});

const DOWN = /Checkout isn't working right now\. Your bag is saved\./;
for (const [what, helper, expected] of [
  ['a sold-out size', () => ({ result: 'error', message: 'Sorry, we are out of the Big Dill Tee in M. Please remove it and try again.' }), /out of the Big Dill Tee in M/],
  ['a message with code in it', () => ({ result: 'error', message: '<img src=x onerror=alert(1)>' }), /<img src=x/],
  ['no connection', () => 'offline', DOWN],
  ['a reply that is not JSON', () => ({ raw: '<html>Google error</html>' }), DOWN],
  ['an address that is not Shift4', () => ({ result: 'success', payUrl: 'https://pay.shift4.com.evil.example/' }), DOWN],
  ['a script address', () => ({ result: 'success', payUrl: 'javascript:alert(1)' }), DOWN]
]) {
  test(`on, ${what}: explains, keeps the bag, and can be tried again`, async () => {
    const page = await openBag({ on: true, helper });
    const here = page.url();
    await fill(page);
    await payButton(page).click();
    await problem(page).waitFor();
    assert.match(await problem(page).innerText(), expected);
    assert.equal(page.url(), here);
    assert.deepEqual(await page.bag(), BAG);
    assert.ok(await payButton(page).isEnabled());
    await page.getByRole('button', { name: /^Remove/ }).click();
    assert.deepEqual(await page.bag(), [], 'the bag can be changed again');
  });
}

test('on, no answer in 20 seconds: gives up and says so', async () => {
  const page = await openBag({ on: true, clock: true, helper: () => new Promise(() => {}) });
  await fill(page);
  await payButton(page).click();
  await page.waitForFunction(() => document.getElementById('o-send').disabled);
  await page.clock.runFor(21000);
  await problem(page).waitFor();
  assert.match(await problem(page).innerText(), DOWN);
  assert.ok(await payButton(page).isEnabled());
});

test('on: a double click places one order, and the bag holds still meanwhile', async () => {
  const page = await openBag({ on: true, pay: 'stay', helper: paid });
  await fill(page);
  await page.evaluate(() => {
    const b = document.getElementById('o-send');
    b.click(); b.click();
  });
  await page.waitForTimeout(300);
  assert.equal(page.sent.length, 1);
  assert.ok(await page.locator('#o-send').isDisabled(), 'stays off while the browser is leaving');
  await page.getByRole('button', { name: /^Remove/ }).click();
  assert.deepEqual(await page.bag(), BAG);
});

test('Back from Shift4 without paying: the bag is there and the button works', async () => {
  const page = await openBag({ on: true, helper: paid });
  await fill(page);
  await payButton(page).click();
  await page.waitForURL(PAY_URL);
  await page.goBack();
  assert.deepEqual(await page.bag(), BAG);
  assert.ok(await page.locator('#o-send').isEnabled());

  // Phones often restore the page exactly as it was left, button and all.
  const frozen = await openBag({ on: true, pay: 'stay', helper: paid });
  await fill(frozen);
  await payButton(frozen).click();
  await frozen.waitForTimeout(200);
  assert.ok(await frozen.locator('#o-send').isDisabled());
  await comeBack(frozen);
  assert.ok(await payButton(frozen).isEnabled());
  await payButton(frozen).click();
  await frozen.waitForTimeout(200);
  assert.equal(frozen.sent.length, 2);
});

test('Back after paying: the paid shirts are gone, so they are not bought twice', async () => {
  const page = await openBag({ on: true, pay: 'stay', helper: paid });
  await fill(page);
  await payButton(page).click();
  await page.waitForTimeout(200);
  // The pickup page empties the saved bag, then the phone restores this page as it was left.
  await page.evaluate(() => localStorage.removeItem('tsj-merch-cart-v2'));
  await comeBack(page);
  assert.match(await page.innerText('#bag'), /Nothing in here yet/);
  assert.equal(await page.locator('#o-form').isVisible(), false);
});

test('Tab stays inside the open bag', async () => {
  const page = await openBag({ on: true });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'bag-close');
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.getElementById('bag').contains(document.activeElement)), `tab ${i + 1}`);
  }
});

test('phone on its side: the pay button can still be reached', async () => {
  const page = await openBag({ on: true, width: 700, height: 340, pay: 'stay', helper: paid });
  await fill(page);
  await payButton(page).click({ timeout: 3000 });
  await page.waitForTimeout(200);
  assert.equal(page.sent.length, 1);
});
});
