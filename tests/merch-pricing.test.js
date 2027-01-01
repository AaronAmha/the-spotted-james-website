'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadGs } = require('./helpers/load-gs');

const gs = loadGs();
const oneTee = [{ id: 'big-dill-tee', size: 'M', qty: 1 }];

// Tax settings below are made up for the tests. They are not Boulder's rate.

test('two sizes, tax added', () => {
  const o = gs.priceOrder_([
    { id: 'big-dill-tee', size: 'M', qty: 2 },
    { id: 'pool-hall-tee', size: 'L', qty: 1 }
  ], '0.08');
  assert.equal(o.lines[0].label, 'Big Dill Tee (M) x 2');
  assert.equal(o.lines[0].cents, 7000);
  assert.equal(o.lines[1].label, 'Nice Rack Tee (L) x 1');
  assert.deepEqual([o.subtotalCents, o.taxCents, o.totalCents], [10500, 840, 11340]);
});

test('tax rounds to the cent', () => {
  assert.equal(gs.priceOrder_(oneTee, '0.08845').taxCents, 310);
});

test('tax included adds nothing', () => {
  const o = gs.priceOrder_(oneTee, 'included');
  assert.deepEqual([o.taxCents, o.totalCents], [0, 3500]);
});

for (const bad of ['', undefined, null, 'abc', '8', '1', '-0.1', '0.08x']) {
  test(`refuses to price without a usable tax setting: ${JSON.stringify(bad)}`, () => {
    assert.throws(() => gs.priceOrder_(oneTee, bad), (e) => e.guest === true && /set up yet/.test(e.message));
  });
}

test('a price sent by the browser is ignored', () => {
  assert.equal(gs.priceOrder_([{ id: 'big-dill-tee', size: 'M', qty: 1, price: 1, cents: 1 }], 'included').totalCents, 3500);
});

test('a size we do not have is named, so the guest knows what to remove', () => {
  assert.throws(
    () => gs.priceOrder_([{ id: 'pool-hall-tee', size: 'XS', qty: 1 }], 'included'),
    (e) => e.guest === true && /Nice Rack Tee in XS/.test(e.message));
});

for (const qty of [0, -1, 1.5, 100, 'x', null]) {
  test(`refuses quantity ${JSON.stringify(qty)}`, () => {
    assert.throws(() => gs.priceOrder_([{ id: 'big-dill-tee', size: 'M', qty }], 'included'), (e) => e.guest === true);
  });
}

for (const [name, items] of [
  ['an empty bag', []],
  ['something that is not a list', { id: 'big-dill-tee' }],
  ['an empty line', [null]],
  ['an unknown shirt', [{ id: 'free-tee', size: 'M', qty: 1 }]],
  ['a built-in name used as a shirt', [{ id: 'constructor', size: 'M', qty: 1 }]]
]) {
  test(`refuses ${name}`, () => {
    assert.throws(() => gs.priceOrder_(items, 'included'), (e) => e.guest === true);
  });
}

test('CATALOG matches the shirts, prices and open sizes on merch.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'merch.html'), 'utf8');
  const onPage = {};
  for (const [card, id, name, price] of html.matchAll(
    /<article [^>]*data-product="([^"]+)" data-name="([^"]+)"[^>]* data-price="([^"]+)"[\s\S]*?<\/article>/g)) {
    const inputs = [...card.matchAll(/<input type="radio" name="[^"]+" value="([^"]+)"([^>]*)>/g)];
    onPage[id] = {
      name: name.replace('&rsquo;', "'"),
      cents: Math.round(Number(price) * 100),
      sizes: inputs.filter((m) => !/disabled/.test(m[2])).map((m) => m[1])
    };
  }
  assert.equal(Object.keys(onPage).length, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(gs.CATALOG)), onPage);
});

test('the most of one shirt and size is the same as on merch.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'merch.html'), 'utf8');
  assert.equal(gs.MAX_QTY, Number(html.match(/\bMAX = (\d+)/)[1]));
});
