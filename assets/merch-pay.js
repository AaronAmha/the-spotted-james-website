/* Paying for merch online.
 *
 * Talks to our private helper (server/merch/Code.gs in the repo), which prices
 * the order and makes the Shift4 payment link. Used by merch.html and
 * merch-pickup.html.
 *
 * Paste the helper's address (it ends in /exec) between the quotes to turn
 * online payment on. Empty means off. The address is not a secret, but never
 * put a Shift4 key or token here: anyone can read this file.
 */
var PAY_URL = '';

window.TSJMerchPay = (function () {
  'use strict';

  var TIMEOUT_MS = 20000;
  var DOWN = "Checkout isn't working right now. Your bag is saved. Please try again, or message us.";

  /* Sends form fields and resolves with the helper's reply. Rejects with an
     Error whose message can be shown to the guest. Form fields, not JSON,
     because a Google script can't answer the check browsers make before
     sending JSON to another site. */
  function send(fields) {
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, TIMEOUT_MS);
    return fetch(PAY_URL, { method: 'POST', body: new URLSearchParams(fields), signal: stop.signal })
      .then(function (r) { return r.json(); })
      .catch(function () { throw new Error(DOWN); })
      .then(function (reply) {
        if (!reply || reply.result !== 'success') throw new Error((reply && reply.message) || DOWN);
        return reply;
      })
      .finally(function () { clearTimeout(timer); });
  }

  return {
    isOn: function () { return !!PAY_URL; },

    /* order: { name, phone, email, items: [{ id, size, qty }], gotcha }
       Resolves with { payUrl }, always a Shift4 checkout address. */
    createOrder: function (order) {
      return send({
        action: 'create', name: order.name, phone: order.phone, email: order.email,
        items: JSON.stringify(order.items), _gotcha: order.gotcha || ''
      }).then(function (reply) {
        if (!/^https:\/\/pay\.shift4\.com\//.test(reply.payUrl)) throw new Error(DOWN);
        return { payUrl: reply.payUrl };
      });
    },

    /* session: the checkout_session_id Shift4 adds to the pickup page address.
       Resolves with { status: 'paid' | 'pending' | 'closed', pickup, items, total }. */
    orderStatus: function (session) {
      return send({ action: 'status', session: session });
    }
  };
})();
