'use strict';
// The real pages talking to the real helper code. Only Google and Shift4 are stand-ins.
const test = require('node:test');
const assert = require('node:assert');
const { startSite } = require('./helpers/site');
const { setup, linkMade, linkState, session } = require('./helpers/fake-google');

test('from picking a shirt to the pickup number', async () => {
  const site = await startSite();
  try {
    const world = setup();
    const helper = ({ type, ...fields }) => {
      const { raw } = world.post(fields);
      return { raw };
    };

    const shop = await site.open('merch.html', { on: true, helper });
    await shop.locator('#big-dill').getByRole('radio', { name: 'XL', exact: true }).check();
    await shop.locator('#big-dill [data-add]').click();   // opens the bag
    await shop.getByRole('button', { name: 'One more Big Dill Tee, size XL' }).click();
    await shop.locator('#o-name').fill("Pat O'Guest");
    await shop.locator('#o-email').fill('pat@example.com');
    await shop.locator('#o-phone').fill('+1 303 555 0100');
    world.replies.push(linkMade());
    await shop.getByRole('button', { name: 'Pay & reserve' }).click();
    await shop.waitForURL('https://pay.shift4.com/link_1');

    const [order] = world.orders;
    assert.equal(order.Status, 'pending');
    assert.equal(order.Name, "Pat O'Guest");
    assert.equal(order.Phone, '+1 303 555 0100');
    assert.equal(order.Items, 'Big Dill Tee (XL) x 2');

    const back = new URL(world.requests[0].body.paymentLink.returnUrl).pathname.slice(1);
    world.replies.push(session(), linkState('completed', 1));
    const pickup = await site.open(`${back}?status=success&checkout_session_id=chse_1`, { on: true, helper });
    await pickup.getByText(order['Pickup #']).waitFor();
    const text = await pickup.innerText('main');
    assert.match(text, /Big Dill Tee \(XL\) x 2/);
    assert.match(text, /\$75\.60/);
    assert.equal(world.outbox.length, 1);
    assert.equal(world.orders[0].Status, 'paid');
  } finally {
    await site.stop();
  }
});
