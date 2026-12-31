'use strict';
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert');
const { startSite } = require('./helpers/site');

describe('merch page', { concurrency: 4 }, () => {
let site;
before(async () => { site = await startSite(); });
after(() => site.stop());

const BAG = [{ id: 'big-dill-tee', name: 'Big Dill Tee', price: 35, image: 'assets/merch/01_big_dill_back.jpg', size: 'M', qty: 2 }];
const PAY_URL = 'https://pay.shift4.com/link_1';
const paid = () => ({ result: 'success', payUrl: PAY_URL });

async function openBag(options) {
  const page = await site.open('merch.html', { bag: BAG, ...options });
  // Not page.click: the header button pulses, so it never counts as "still".
  await page.locator(options?.width >= 900 ? '#cart-open' : '#sticky-open').evaluate((b) => { b.focus(); b.click(); });
  await page.waitForSelector('#cart-drawer.is-open');
  await page.waitForFunction(() => !document.getElementById('cart-drawer').getAnimations({ subtree: true }).length);
  return page;
}
const button = (page) => page.getByRole('button', { name: 'Pay & Reserve' });
const fill = async (page, { name = 'Pat Guest', phone = '303-555-0100', email = '' } = {}) => {
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Phone').fill(phone);
  await page.getByLabel('Email', { exact: true }).fill(email);
};
const message = (page) => page.locator('#pay-note');

for (const width of [390, 1280]) {
  test(`off: the bag works as it does today (${width}px)`, async () => {
    const page = await openBag({ width });
    const link = page.getByRole('link', { name: 'Reserve My Order' });
    assert.ok(await link.isVisible());
    assert.equal(await link.getAttribute('href'), 'contact.html?subject=Merch%20Order');
    assert.equal(await page.getByLabel('Name').isVisible(), false);
    assert.equal(await button(page).isVisible(), false);
    const text = await page.innerText('body');
    assert.match(text, /Pay at the bar when you collect\./);
    assert.match(text, /Pay when you grab it\./);
    assert.doesNotMatch(text, /Pay online/i);
    assert.deepEqual(page.errors, []);
  });

  test(`on: asks for a name and contact, and says pay online (${width}px)`, async () => {
    const page = await openBag({ width, on: true });
    assert.ok(await button(page).isVisible());
    for (const label of ['Name', 'Phone']) assert.ok(await page.getByLabel(label).isVisible());
    assert.ok(await page.getByLabel('Email', { exact: true }).isVisible());
    assert.equal(await page.getByText('Reserve My Order').isVisible(), false);
    const text = await page.innerText('body');
    assert.match(text, /Pay online, then pick it up at the bar\./);
    assert.match(text, /Any sales tax is shown before you pay\./);
    assert.doesNotMatch(text, /Pay when you grab it|Pay at the bar/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    assert.deepEqual(page.errors, []);
  });
}

test('sends only shirts, sizes and quantities, then goes to Shift4', async () => {
  const page = await openBag({ on: true, helper: paid });
  await fill(page);
  await button(page).click();
  await page.waitForURL(PAY_URL);
  assert.equal(page.sent.length, 1);
  const [{ type, items, ...sent }] = page.sent;
  assert.match(type, /^application\/x-www-form-urlencoded/);
  assert.deepEqual(sent, { action: 'create', name: 'Pat Guest', phone: '303-555-0100', email: '', _gotcha: '' });
  assert.deepEqual(JSON.parse(items), [{ id: 'big-dill-tee', size: 'M', qty: 2 }]);
});

for (const [what, who, expected] of [
  ['no name', { name: ' ' }, /name/i],
  ['no phone or email', { phone: '', email: '' }, /phone number or an email/i]
]) {
  test(`${what}: says so and sends nothing`, async () => {
    const page = await openBag({ on: true, helper: paid });
    await fill(page, who);
    await button(page).click();
    assert.match(await message(page).innerText(), expected);
    assert.equal(page.sent.length, 0);
  });
}

const DOWN = /Checkout isn't working right now\. Your bag is saved\./;
for (const [what, helper, expected] of [
  ['a sold-out size', () => ({ result: 'error', message: 'Sorry, we are out of the Big Dill Tee in M. Please remove it and try again.' }), /out of the Big Dill Tee in M/],
  ['no connection', () => 'offline', DOWN],
  ['a reply that is not JSON', () => ({ raw: '<html>Google error</html>' }), DOWN],
  ['an address that is not Shift4', () => ({ result: 'success', payUrl: 'https://pay.shift4.com.evil.example/' }), DOWN],
  ['a script address', () => ({ result: 'success', payUrl: 'javascript:alert(1)' }), DOWN]
]) {
  test(`${what}: explains, keeps the bag, and can be tried again`, async () => {
    const page = await openBag({ on: true, helper });
    const here = page.url();
    await fill(page);
    await button(page).click();
    await page.waitForFunction(() => document.getElementById('pay-note').textContent);
    assert.match(await message(page).innerText(), expected);
    assert.equal(page.url(), here);
    assert.deepEqual(await page.bag(), BAG);
    assert.ok(await button(page).isEnabled());
  });
}

test('no answer in 20 seconds: gives up and says so', async () => {
  const page = await openBag({ on: true, clock: true, helper: () => new Promise(() => {}) });
  await fill(page);
  await button(page).click();
  await page.waitForFunction(() => document.getElementById('pay-submit').disabled);
  await page.clock.runFor(21000);
  await page.waitForFunction(() => document.getElementById('pay-note').textContent);
  assert.match(await message(page).innerText(), DOWN);
  assert.ok(await button(page).isEnabled());
});

test('a double click places one order', async () => {
  const page = await openBag({ on: true, pay: 'stay', helper: paid });
  await fill(page);
  await page.evaluate(() => {
    const b = document.getElementById('pay-submit');
    b.click(); b.click();
  });
  await page.waitForTimeout(300);
  assert.equal(page.sent.length, 1);
  assert.ok(await page.locator('#pay-submit').isDisabled(), 'stays off while the browser is leaving');
});

test('Back from Shift4: the bag is there and the button works', async () => {
  const page = await openBag({ on: true, helper: paid });
  await fill(page);
  await button(page).click();
  await page.waitForURL(PAY_URL);
  await page.goBack();
  assert.deepEqual(await page.bag(), BAG);
  assert.ok(await page.locator('#pay-submit').isEnabled());

  // Phones often restore the page exactly as it was left, button and all.
  const frozen = await openBag({ on: true, pay: 'stay', helper: paid });
  await fill(frozen);
  await button(frozen).click();
  await frozen.waitForTimeout(200);
  assert.ok(await frozen.locator('#pay-submit').isDisabled());
  await frozen.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  assert.ok(await button(frozen).isEnabled());
});

test('Back after paying: the paid shirts are gone, so they are not bought twice', async () => {
  const page = await openBag({ on: true, pay: 'stay', helper: paid });
  await fill(page);
  await button(page).click();
  await page.waitForTimeout(200);
  // The pickup page empties the saved bag, then the phone restores this page as it was left.
  await page.evaluate(() => {
    localStorage.removeItem('tsj-merch-cart-v2');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  assert.match(await page.innerText('#cart-body'), /Your bag is empty/);
  assert.equal(await page.locator('#pay-form').isVisible(), false);
});

test('an empty bag has nothing to pay', async () => {
  const page = await openBag({ on: true, width: 1280, bag: [] });
  assert.equal(await page.locator('#pay-form').isVisible(), false);
});

test('Tab stays inside the open bag', async () => {
  const page = await openBag({ on: true });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'cart-close');
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.getElementById('cart-drawer').contains(document.activeElement)), `tab ${i + 1}`);
  }
});

test('phone on its side: the pay button can still be reached', async () => {
  const page = await openBag({ on: true, width: 700, height: 340, pay: 'stay', helper: paid });
  await fill(page);
  await button(page).click({ timeout: 3000 });
  await page.waitForTimeout(200);
  assert.equal(page.sent.length, 1);
});

test('the spam trap is hidden from people', async () => {
  const page = await openBag({ on: true });
  assert.equal(await page.locator('#pay-form [name="_gotcha"]').isVisible(), false);
});
});
