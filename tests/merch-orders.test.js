'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { setup, linkMade, linkState, session } = require('./helpers/fake-google');

const API = 'https://api.shift4.com/api/rest/v1';
const twoDills = JSON.stringify([{ id: 'big-dill-tee', size: 'M', qty: 2 }]);
const guest = { action: 'create', name: 'Pat Guest', phone: '303-555-0100', email: 'pat@example.com', items: twoDills };

/** A world with one order already placed and waiting for payment. */
function placed(overrides = {}) {
  const w = setup();
  w.replies.push(linkMade());
  assert.equal(w.post({ ...guest, ...overrides }).result, 'success');
  w.requests.length = 0;
  return w;
}
const ask = (w) => w.post({ action: 'status', session: 'chse_1' });

/* ---------------- placing an order ---------------- */

test('asks Shift4 for a one-payment link for the exact order', () => {
  const w = setup();
  w.replies.push(linkMade());
  const before = Date.now();
  w.post(guest);

  assert.equal(w.requests.length, 1);
  const [r] = w.requests;
  assert.equal(r.method, 'POST');
  assert.equal(r.url, `${API}/paymentlinks/create`);
  assert.deepEqual(r.headers, {
    AccessToken: 'SECRET-ACCESS-TOKEN', InterfaceVersion: '1.0',
    InterfaceName: 'Test Interface', CompanyName: 'Test Company'
  });

  const { vendorReference, restrictions, ...rest } = r.body.paymentLink;
  assert.deepEqual(rest, {
    lineItems: [
      { product: { name: 'Big Dill Tee (M) x 2', currencyCode: 'USD', amount: { total: 70 } } },
      { product: { name: 'Sales tax', currencyCode: 'USD', amount: { total: 5.6 } } }
    ],
    returnUrl: 'https://thespottedjames.com/merch-pickup.html'
  });
  assert.match(vendorReference, /^TSJ-[BCDFGHJKMNPQRTVWXYZ2346789]{4}$/);
  assert.equal(vendorReference, w.orders[0]['Pickup #']);
  assert.equal(restrictions.payments.limit, 1);
  const life = new Date(restrictions.dates.expiresAt) - before;
  assert.ok(Math.abs(life - 60 * 60 * 1000) < 5000, `expires in ${life}ms`);
});

test('tax included: no tax line', () => {
  const w = setup({ TAX: 'included' });
  w.replies.push(linkMade());
  w.post(guest);
  assert.deepEqual(w.requests[0].body.paymentLink.lineItems.map((l) => l.product.name), ['Big Dill Tee (M) x 2']);
});

test('logs the order as pending and hands back the Shift4 address', () => {
  const w = setup();
  w.replies.push(linkMade('link_abc'));
  const reply = w.post(guest);
  assert.equal(reply.result, 'success');
  assert.equal(reply.payUrl, 'https://pay.shift4.com/link_abc');

  assert.equal(w.orders.length, 1);
  const { Created, 'Pickup #': pickup, ...order } = w.orders[0];
  assert.ok(Created instanceof Date || Object.prototype.toString.call(Created) === '[object Date]');
  assert.deepEqual(order, {
    Status: 'pending', Name: 'Pat Guest', Phone: '303-555-0100', Email: 'pat@example.com',
    Items: 'Big Dill Tee (M) x 2', Subtotal: 70, Tax: 5.6, Total: 75.6, 'Link ID': 'link_abc',
    'Paid at': '', 'Bar emailed': '', 'Picked up': ''
  });
  assert.equal(w.outbox.length, 0, 'the bar hears only about paid orders');
});

for (const [what, change] of [
  ['no name', { name: '  ' }],
  ['no phone or email', { phone: '', email: '' }],
  ['a phone that is too short', { phone: '555', email: '' }],
  ['an email that is not one', { phone: '', email: 'pat@' }],
  ['a broken bag', { items: '{oops' }],
  ['no bag', { items: undefined }],
  ['a filled spam trap', { _gotcha: 'x' }],
  ['an unknown action', { action: 'refund' }]
]) {
  test(`refuses ${what} without calling Shift4 or logging anything`, () => {
    const w = setup();
    const reply = w.post({ ...guest, ...change });
    assert.equal(reply.result, 'error');
    assert.ok(reply.message);
    assert.equal(w.requests.length, 0);
    assert.equal(w.orders.length, 0);
  });
}

test('either a phone or an email is enough', () => {
  for (const change of [{ phone: '' }, { email: '' }]) {
    const w = setup();
    w.replies.push(linkMade());
    assert.equal(w.post({ ...guest, ...change }).result, 'success');
  }
});

for (const missing of ['SHIFT4_ACCESS_TOKEN', 'INTERFACE_NAME', 'COMPANY_NAME', 'TAX', 'ORDER_EMAIL']) {
  test(`says checkout isn't set up when ${missing} is missing`, () => {
    const w = setup({ [missing]: '' });
    assert.match(w.post(guest).message, /set up yet/);
    assert.equal(w.requests.length, 0);
  });
}

for (const [what, reply] of [
  ['an error', { code: 400, body: { result: [{ error: { longText: 'INVALID SHIFT4 THING' } }] } }],
  ['a web page', { code: 200, body: '<html>SHIFT4 down</html>' }],
  ['nothing useful', { code: 200, body: { result: [] } }],
  ['no answer', new Error('Timeout: https://api.shift4.com SHIFT4')],
  ['an address that is not Shift4', linkMade('link_1', 'https://pay.shift4.com.evil.example/x')]
]) {
  test(`Shift4 sends ${what}: nothing logged, plain message`, () => {
    const w = setup();
    w.replies.push(reply);
    const out = w.post(guest);
    assert.equal(out.result, 'error');
    assert.equal(out.payUrl, undefined);
    assert.equal(out.message, "Checkout isn't working right now. Please try again, or message us.");
    assert.equal(w.orders.length, 0);
    assert.ok(w.logs.length, 'the real reason is logged for us');
    assert.doesNotMatch(out.raw + w.logs.join(), /SECRET-ACCESS-TOKEN/);
  });
}

test('names and phones that look like formulas stay text', () => {
  const w = placed({ name: '=1+1', phone: '+13035550100' });
  assert.equal(w.orders[0].Name, '=1+1');
  assert.equal(w.orders[0].Phone, '+13035550100');
});

test('a pickup number already in the Sheet is not used again', () => {
  const w = setup();
  // First two draws give the same number; the third is different.
  const draws = [...Array(8).fill(0), ...Array(4).fill(0.5)];
  w.math.random = () => draws.shift();
  w.replies.push(linkMade('link_1'), linkMade('link_2'));
  w.post(guest);
  w.post(guest);
  assert.deepEqual(w.orders.map((o) => o['Pickup #']), ['TSJ-BBBB', w.orders[1]['Pickup #']]);
  assert.notEqual(w.orders[1]['Pickup #'], 'TSJ-BBBB');
});

test('50 unpaid orders in the last hour: stops making links', () => {
  const w = setup();
  for (let i = 0; i < 50; i++) { w.replies.push(linkMade(`link_${i}`)); w.post(guest); }
  w.requests.length = 0;
  assert.equal(w.post(guest).result, 'error');
  assert.equal(w.requests.length, 0);

  // Old unpaid orders don't count.
  w.sheets.Orders.rows.slice(1).forEach((r) => { r[0] = new Date(Date.now() - 2 * 60 * 60 * 1000); });
  w.replies.push(linkMade('link_new'));
  assert.equal(w.post(guest).result, 'success');
});

/* ---------------- after payment ---------------- */

test('looks up the session, then asks Shift4 about the link we saved', () => {
  const w = placed();
  w.replies.push(session(), linkState('completed', 1));
  ask(w);
  assert.deepEqual(w.requests.map((r) => [r.method, r.url]), [
    ['GET', `${API}/checkoutsessions/retrieve`], ['GET', `${API}/paymentlinks/retrieve`]
  ]);
  assert.equal(w.requests[0].headers.CheckoutSessionId, 'chse_1');
  assert.equal(w.requests[1].headers.PaymentLinkId, 'link_1');
  assert.equal(w.requests[1].headers.AccessToken, 'SECRET-ACCESS-TOKEN');
});

test('paid: tells the guest, marks the Sheet and emails the bar', () => {
  const w = placed();
  w.replies.push(session(), linkState('completed', 1));
  const { raw, ...reply } = ask(w);
  const pickup = w.orders[0]['Pickup #'];
  assert.deepEqual(reply, { result: 'success', status: 'paid', pickup, items: ['Big Dill Tee (M) x 2'], total: '$75.60' });
  assert.doesNotMatch(raw, /Pat|303-555|pat@example/, 'no contact details in the reply');

  assert.equal(w.orders[0].Status, 'paid');
  assert.ok(w.orders[0]['Paid at']);
  assert.ok(w.orders[0]['Bar emailed']);
  assert.equal(w.outbox.length, 1);
  assert.equal(w.outbox[0].to, 'bar@example.com');
  assert.ok(w.outbox[0].subject.includes(pickup));
  for (const part of [pickup, 'Pat Guest', '303-555-0100', 'pat@example.com', 'Big Dill Tee (M) x 2', '$75.60']) {
    assert.ok(w.outbox[0].body.includes(part), `email has ${part}`);
  }
});

test('a counted payment is paid even if the link has not flipped to completed', () => {
  const w = placed();
  w.replies.push(session(), linkState('active', 1));
  assert.equal(ask(w).status, 'paid');
});

test('the bar is emailed once, however often we check', () => {
  const w = placed();
  w.replies.push(session(), linkState('completed', 1), session());
  ask(w);
  assert.equal(ask(w).status, 'paid');
  w.gs.sweepOrders();
  assert.equal(w.outbox.length, 1);
});

test('the timer and the guest at the same moment: still one email', () => {
  const w = placed();
  w.whileWaitingForLock = () => {   // the other run gets there first
    const row = w.sheets.Orders.rows[1];
    row[2] = 'paid'; row[11] = new Date(); row[12] = new Date();
  };
  w.replies.push(session(), linkState('completed', 1));
  assert.equal(ask(w).status, 'paid');
  assert.equal(w.outbox.length, 0);
});

test('a guest cannot add lines to the email the bar gets', () => {
  const w = placed({ name: 'Pat\n\nBig Dill Tee (XL) x 20\r\nTotal paid: $700.00', phone: '303 555\n0100' });
  w.replies.push(session(), linkState('completed', 1));
  ask(w);
  const lines = w.outbox[0].body.split(/[\r\n\u2028\u2029]+/);
  assert.equal(lines.filter((l) => /^Big Dill/.test(l)).length, 1);
  assert.equal(lines.filter((l) => /^Total paid/.test(l)).length, 1);
  assert.equal(w.orders[0].Phone, '303 555 0100');
});

test('the bar is told to let the guest know, because the site says we will', () => {
  const w = placed();
  w.replies.push(session(), linkState('completed', 1));
  ask(w);
  assert.match(w.outbox[0].body, /Email the guest when it is set aside\./);
});

test('the email helps staff when a guest has no pickup number', () => {
  const w = placed();
  w.replies.push(linkState('completed', 1));
  w.gs.sweepOrders();   // paid, then closed the page: they never saw the number
  assert.match(w.outbox[0].body, /No number\? Match the name and the phone or email\./);
});

test('not paid yet: pending, with no pickup number', () => {
  const w = placed();
  w.replies.push(session('link_1', 'active'), linkState('active', 0));
  const { raw, ...reply } = ask(w);
  assert.deepEqual(reply, { result: 'success', status: 'pending' });
  assert.equal(w.orders[0].Status, 'pending');
  assert.equal(w.outbox.length, 0);
});

const age = (w, hours) => { w.sheets.Orders.rows[1][0] = new Date(Date.now() - hours * 60 * 60 * 1000); w.sheets.Orders.flush(); };

for (const status of ['expired', 'failed', 'deactivated']) {
  test(`a link that is ${status}: the guest hears it closed, and we keep checking for 2 hours`, () => {
    const w = placed();
    w.replies.push(session('link_1', 'expired'), linkState(status, 0));
    const { raw, ...reply } = ask(w);
    assert.deepEqual(reply, { result: 'success', status: 'closed' });
    assert.equal(w.orders[0].Status, 'pending');

    age(w, 1.9);
    w.replies.push(linkState(status, 0));
    w.gs.sweepOrders();
    assert.equal(w.orders[0].Status, 'pending');

    age(w, 2.1);
    w.replies.push(linkState(status, 0));
    w.gs.sweepOrders();
    assert.equal(w.orders[0].Status, 'closed');
    w.gs.sweepOrders();
    assert.equal(w.outbox.length, 0);
  });
}

test('paid as the link expired: the next sweep still finds it', () => {
  const w = placed();
  w.replies.push(linkState('expired', 0));
  w.gs.sweepOrders();
  w.replies.push(linkState('completed', 1));
  w.gs.sweepOrders();
  assert.equal(w.orders[0].Status, 'paid');
  assert.equal(w.outbox.length, 1);
});

test('a guest coming back to a closed order: we ask Shift4 again, and paid wins', () => {
  const w = placed();
  age(w, 3);
  w.replies.push(linkState('expired', 0));
  w.gs.sweepOrders();
  assert.equal(w.orders[0].Status, 'closed');
  w.replies.push(session(), linkState('completed', 1));
  assert.equal(ask(w).status, 'paid');
  assert.equal(w.orders[0].Status, 'paid');
  assert.equal(w.outbox.length, 1);
});

test('the session says paid but the link does not yet: never tell the guest it closed', () => {
  const w = placed();
  w.replies.push(session('link_1', 'paid'), linkState('expired', 0));
  assert.equal(ask(w).status, 'pending');
});

test('a status staff typed in the Sheet reads as closed to the guest', () => {
  const w = placed();
  w.sheets.Orders.rows[1][2] = 'refunded';
  w.replies.push(session());
  assert.equal(ask(w).status, 'closed');
  assert.equal(w.orders[0].Status, 'refunded');
});

test('a payment link that is not one of our merch orders is refused', () => {
  const w = placed();
  w.replies.push(session('link_someone_elses'));
  const reply = ask(w);
  assert.equal(reply.result, 'error');
  assert.equal(w.requests.length, 1);
});

for (const bad of [undefined, '', 'has spaces', 'x\r\nAccessToken: y', 'a'.repeat(200)]) {
  test(`refuses an odd session id without calling Shift4: ${JSON.stringify(bad)?.slice(0, 30)}`, () => {
    const w = placed();
    assert.equal(w.post({ action: 'status', session: bad }).result, 'error');
    assert.equal(w.requests.length, 0);
  });
}

test('the bar email fails: still paid, and the next sweep sends it', () => {
  const w = placed();
  w.mailBroken = true;
  w.replies.push(session(), linkState('completed', 1));
  assert.equal(ask(w).status, 'paid');
  assert.equal(w.orders[0].Status, 'paid');
  assert.equal(w.orders[0]['Bar emailed'], '');
  assert.equal(w.locked, false);

  // The failed run is what makes Google email the owner.
  assert.throws(() => w.gs.sweepOrders(), new RegExp(w.orders[0]['Pickup #'] + '.*email'));

  w.mailBroken = false;
  w.gs.sweepOrders();
  assert.equal(w.outbox.length, 1);
  assert.ok(w.orders[0]['Bar emailed']);
});

test('sweep finds a payment when the guest never came back', () => {
  const w = placed();
  w.replies.push(linkState('completed', 1));
  w.gs.sweepOrders();
  assert.equal(w.orders[0].Status, 'paid');
  assert.equal(w.outbox.length, 1);
});

test('sweep carries on past an order that fails', () => {
  const w = placed();
  w.replies.push(linkMade('link_2'));
  w.post(guest);
  w.replies.push(new Error('timeout'), linkState('completed', 1, 'link_2'));
  assert.throws(() => w.gs.sweepOrders(), new RegExp(w.orders[0]['Pickup #'] + '.*timeout'), 'then reports it');
  assert.deepEqual(w.orders.map((o) => o.Status), ['pending', 'paid']);
});

test('sweep with no orders yet does nothing', () => {
  const w = setup();
  w.gs.sweepOrders();
  assert.equal(w.requests.length, 0);
});

/* ---------------- setup steps the owner runs ---------------- */

const creds = { SHIFT4_CLIENT_GUID: 'GUID-1', SHIFT4_AUTH_TOKEN: 'AUTH-1', SHIFT4_ACCESS_TOKEN: '' };

test('connectShift4 swaps the one-time token for the lasting one', () => {
  const w = setup(creds);
  w.replies.push({ code: 200, body: { result: [{ credential: { accessToken: 'NEW-TOKEN' } }] } });
  w.gs.connectShift4();

  const [r] = w.requests;
  assert.equal(r.method, 'POST');
  assert.equal(r.url, 'https://api.shift4api.net/api/rest/v1/credentials/accesstoken');
  assert.deepEqual(r.headers, { InterfaceVersion: '1.0', InterfaceName: 'Test Interface', CompanyName: 'Test Company' });
  assert.deepEqual(r.body.credential, { authToken: 'AUTH-1', clientGuid: 'GUID-1' });
  assert.match(r.body.dateTime, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/);

  assert.equal(w.props.SHIFT4_ACCESS_TOKEN, 'NEW-TOKEN');
  assert.ok(!('SHIFT4_AUTH_TOKEN' in w.props));
  assert.doesNotMatch(w.logs.join(), /NEW-TOKEN|AUTH-1/);
});

test('connectShift4 refused: says why and keeps the one-time token', () => {
  const w = setup(creds);
  w.replies.push({ code: 400, body: { result: [{ error: { longText: 'Auth Token expired' } }] } });
  assert.throws(() => w.gs.connectShift4(), /Auth Token expired/);
  assert.equal(w.props.SHIFT4_AUTH_TOKEN, 'AUTH-1');
  assert.equal(w.props.SHIFT4_ACCESS_TOKEN, '');
});

test('connectShift4 names a setting that is missing', () => {
  const w = setup({ ...creds, SHIFT4_CLIENT_GUID: '' });
  assert.throws(() => w.gs.connectShift4(), /SHIFT4_CLIENT_GUID/);
  assert.equal(w.requests.length, 0);
});

test('installSweep sets one 5-minute timer, even when run twice', () => {
  const w = setup();
  w.gs.installSweep();
  w.gs.installSweep();
  assert.deepEqual(w.triggers.map((t) => [t.getHandlerFunction(), t.minutes]), [['sweepOrders', 5]]);
});

test('opening the web app address shows it is running', () => {
  assert.equal(JSON.parse(setup().gs.doGet().text).status, 'ok');
});
