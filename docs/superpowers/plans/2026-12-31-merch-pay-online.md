# Merch Pay Online Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guest pays for their exact merch bag on a Shift4 checkout page, and the bar gets the paid order.

**Architecture:** The static merch page posts product ids, sizes and quantities to a new, separate Google Apps Script. The script prices the order, creates a one-payment Shift4 link, and logs the order in its own Sheet. An order becomes paid only when the script asks Shift4 about the link it saved, on the guest's return and on a 5-minute timer.

**Tech Stack:** Plain HTML/JS (GitHub Pages), Google Apps Script, Shift4 REST API, Node 22 `node:test`, preinstalled Playwright.

**Spec:** `docs/superpowers/specs/2026-12-31-merch-pay-online-design.md`

## Global Constraints

- No credential in the repo or website. Script Properties only.
- Prices, sizes, tax and paid status are decided by the helper, never the browser.
- Do not touch `assets/giveaway/APPS_SCRIPT.gs` or its deployment.
- With `PAY_URL` empty, the merch page looks and behaves exactly as it does today.
- Browser posts are `application/x-www-form-urlencoded` (Apps Script can't answer a preflight).
- Site copy uses plain sentences, no long dashes. Pickup only, no shipping.
- No npm dependencies. `server/` and `tests/` stay off the live site.
- Money is integer cents inside the helper, dollars only in Shift4 requests and text.
- No tax rate is written down anywhere as fact. Tests use a made-up `0.08`.

## Review Focus

1. Guest presses Back from Shift4: the bag is intact and the button works again. (Task 3)
2. Name starting with `=` or phone starting with `+`: stored in the Sheet as text, not a formula. (Task 2)
3. Bag saved weeks ago holds a size now sold out: the message names the shirt and size, and the bag is kept. (Tasks 1, 3)
4. Shift4 returns an error, HTML or a non-Shift4 address: no order row, no redirect, a plain message. (Task 2)
5. The bar's email fails to send: the order stays paid and the email is retried on the next sweep. (Task 2)

---

### Task 1: Reply check, and pricing an order

**Files:**
- Create: `server/merch/Code.gs`, `tests/helpers/load-gs.js`, `tests/merch-pricing.test.js`
- Modify: `_config.yml` (`exclude: [docs, server, tests]`, and its comment)

**Interfaces:**
- Produces (`Code.gs`, all `var`/`function` so `vm` exposes them):
  - `CATALOG`: `{ [id]: { name: string, cents: number, sizes: string[] } }`
  - `priceOrder_(items, taxSetting)` with `items: [{id, size, qty}]`, `taxSetting: string` returning `{ lines: [{label, cents}], subtotalCents, taxCents, totalCents }`
  - `guestError_(message)` returns an `Error` with `.guest === true`; only these messages reach guests
- Produces (`load-gs.js`): `loadGs(fakes = {})` returns the `vm` context after running `Code.gs` with `fakes` as globals

- [ ] **Step 1: Check a browser can read an Apps Script reply.** Needs `script.google.com` and `script.googleusercontent.com` allowed in this environment. With Playwright on a page served from `https://thespottedjames.com` (routed locally), `fetch` the live giveaway script by POST with only `formType=cors-check`. The script rejects unknown types before writing, so no row is added. Expected: the JSON body is readable. **If the browser blocks the reply, stop and tell the owner: the helper needs a different host.**
- [ ] **Step 2: Write the failing tests** in `tests/merch-pricing.test.js`

```js
test('two sizes, tax added', () => {
  const o = gs.priceOrder_([{id:'big-dill-tee',size:'M',qty:2},{id:'pool-hall-tee',size:'L',qty:1}], '0.08');
  assert.equal(o.lines[0].label, 'Big Dill Tee (M) x 2');
  assert.equal(o.lines[0].cents, 7000);
  assert.deepEqual([o.subtotalCents, o.taxCents, o.totalCents], [10500, 840, 11340]);
});
test('tax rounds to the cent', () => assert.equal(gs.priceOrder_(oneTee, '0.08845').taxCents, 310));
test('tax included adds nothing', () => assert.equal(gs.priceOrder_(oneTee, 'included').totalCents, 3500));
for (const bad of ['', undefined, 'abc', '8', '-0.1'])
  test(`refuses tax setting ${bad}`, () => assert.throws(() => gs.priceOrder_(oneTee, bad), /set up yet/));
test('a price sent by the browser is ignored', () =>
  assert.equal(gs.priceOrder_([{id:'big-dill-tee',size:'M',qty:1,price:1}], 'included').totalCents, 3500));
test('sold-out size is named', () =>
  assert.throws(() => gs.priceOrder_([{id:'great-taste-tee',size:'2XL',qty:1}], 'included'), /Great Taste Tee in 2XL/));
for (const qty of [0, -1, 1.5, 100, 'x'])
  test(`refuses qty ${qty}`, () => assert.throws(() => gs.priceOrder_([{id:'big-dill-tee',size:'M',qty}], 'included')));
test('refuses an empty bag, an unknown id, and "constructor" as an id', ...); // three assert.throws
test('CATALOG matches merch.html', ...); // every [data-product]: id, data-name, data-price * 100, and enabled sizes are deepEqual
```

- [ ] **Step 3: Run** `node --test tests/merch-pricing.test.js`. Expected: FAIL, `Code.gs` missing.
- [ ] **Step 4: Implement** `CATALOG`, `guestError_`, `priceOrder_`. A numeric tax setting is valid from 0 up to but not including 1. Not set: "Online checkout isn't set up yet."
- [ ] **Step 5: Run again.** Expected: PASS.
- [ ] **Step 6: Commit** `Merch checkout: price an order on the server side`

### Task 2: Create links, confirm payment, tell the bar

**Files:**
- Modify: `server/merch/Code.gs`
- Create: `server/merch/SETUP.md`, `tests/merch-orders.test.js`, `tests/helpers/fake-google.js`

**Interfaces:**
- Consumes: Task 1.
- Produces, by urlencoded POST to `/exec`, always answering JSON:
  - `action=create`, `name`, `phone`, `email`, `items` (JSON string), `_gotcha` returns `{result:'success', payUrl}`
  - `action=status`, `session` returns `{result:'success', status:'paid'|'pending'|'closed', pickup?, items?: string[], total?: string}`; the last three only when paid
  - any failure returns `{result:'error', message}`
- Produces, run by the owner in the editor: `connectShift4()`, `installSweep()`. Run by the timer: `sweepOrders()`
- Script Properties: `SHIFT4_CLIENT_GUID`, `SHIFT4_AUTH_TOKEN`, `SHIFT4_ACCESS_TOKEN`, `INTERFACE_NAME`, `COMPANY_NAME`, `TAX`, `ORDER_EMAIL`
- Sheet tab `Orders`: `Created | Pickup # | Status | Name | Phone | Email | Items | Subtotal | Tax | Total | Link ID | Paid at | Bar emailed | Picked up` (last column is for staff)

- [ ] **Step 1: Write `fake-google.js`**: in-memory Sheet, properties, lock, mail outbox (can be told to throw), and a `UrlFetchApp` that records requests and replies from a queue.
- [ ] **Step 2: Write the failing tests** in `tests/merch-orders.test.js`, one per line:
  - create sends exactly one POST to `https://api.shift4.com/api/rest/v1/paymentlinks/create` with headers `AccessToken`, `InterfaceVersion: 1.0`, `InterfaceName`, `CompanyName`, and this body for two Big Dill M at `0.08`:

```js
{ paymentLink: {
  lineItems: [
    { product: { name: 'Big Dill Tee (M) x 2', currencyCode: 'USD', amount: { total: 70 } } },
    { product: { name: 'Sales tax', currencyCode: 'USD', amount: { total: 5.6 } } } ],
  returnUrl: 'https://thespottedjames.com/merch-pickup.html',
  vendorReference: pickup,               // /^TSJ-[BCDFGHJKMNPQRTVWXYZ2346789]{4}$/
  restrictions: { payments: { limit: 1 }, dates: { expiresAt: /* now + 60 min, ISO */ } } } }
```

  - tax `included` sends no tax line
  - create appends one `pending` row before replying, and `payUrl` equals the link's `url`
  - needs a name, and a phone (7+ digits) or a valid email; a filled `_gotcha` calls nothing and writes nothing
  - a Shift4 400, an HTML body, a thrown fetch, or a `url` not starting `https://pay.shift4.com/`: `result:'error'`, no row, and the message contains no Shift4 text or token
  - name `=1+1` and phone `+13035550100` are stored as text (leading `'`)
  - pickup numbers don't repeat one already in the Sheet
  - 50 pending orders already open: create is refused without calling Shift4
  - status looks up the session, then its `paymentLink.id`, then retrieves that link; `completed` or `restrictions.payments.count >= 1` is `paid`
  - `active` is `pending`; `expired`, `failed`, `deactivated` are `closed`; a session for a link not in the Sheet is an error; no reply contains name, phone or email
  - paid sets `Paid at` and emails `ORDER_EMAIL` once, however many times status and sweep run
  - mail throws: status is still `paid`, `Bar emailed` is blank, and the next `sweepOrders()` sends it
  - one order failing inside `sweepOrders()` doesn't stop the others
  - `connectShift4()` posts `{dateTime, credential:{authToken, clientGuid}}` to `https://api.shift4api.net/api/rest/v1/credentials/accesstoken`, with `dateTime` ending in a numeric offset, not `Z`; saves the access token and deletes the auth token; on failure keeps the auth token and throws a readable error
- [ ] **Step 3: Run** `node --test tests/merch-orders.test.js`. Expected: FAIL.
- [ ] **Step 4: Implement.** `create` makes the link, then writes the row, then replies. The pending-to-paid change and the email run under `LockService`. Unexpected errors are logged and answered with "Checkout isn't working right now. Please try again, or message us."
- [ ] **Step 5: Run** `node --test tests/*.test.js`. Expected: PASS.
- [ ] **Step 6: Write `SETUP.md`** for a non-developer: what to ask Shift4 (from the spec), new Sheet, paste the code, fill the properties, run `connectShift4` then `installSweep`, deploy as a web app (Execute as: Me, Access: Anyone), where the address goes, how to change a price or sold-out size in both places, how to refund in Shift4.
- [ ] **Step 7: Commit** `Merch checkout: create Shift4 links and confirm payment`

### Task 3: Merch page checkout

**Files:**
- Create: `assets/merch-pay.js`, `tests/merch-page.test.js`, `tests/helpers/site.js` (static server plus Playwright page; can replace `PAY_URL` and answer for the helper)
- Modify: `merch.html` (bag drawer footer, pickup section, hero lead if it mentions paying, cart script)

**Interfaces:**
- Consumes: the Task 2 POST contract.
- Produces: `var PAY_URL = '';` at the top of `merch-pay.js`, and `window.TSJMerchPay = { isOn(): boolean, createOrder({name, phone, email, items, gotcha}): Promise<{payUrl}>, orderStatus(session): Promise<{status, pickup, items, total}> }`. Rejections carry a message that is safe to show. 20-second timeout.

- [ ] **Step 1: Write the failing tests** in `tests/merch-page.test.js`, at 390px and 1280px wide:
  - `PAY_URL` empty: button reads "Reserve My Order" and links to `contact.html?subject=Merch%20Order`, the form is hidden, and "Pay at the bar when you collect." shows
  - on: button reads "Pay & Reserve"; name, phone and email fields show; the pickup copy says "Pay online, then pick it up at the bar."; the drawer note says "Any sales tax is shown before you pay."; no "Pay when you grab it" is visible
  - submit posts `items` with only `id`, `size`, `qty`, and goes to `payUrl`
  - missing name, or neither phone nor email: message shown, no request
  - helper error or no network: message shown, bag unchanged, button enabled
  - `payUrl` not starting `https://pay.shift4.com/`: no navigation, message shown
  - double click sends one request; after Back (`pageshow`), the button is enabled and the bag intact
  - with the drawer open, Tab stays inside it and the page has no sideways scroll
- [ ] **Step 2: Run** `node --test tests/merch-page.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing the page's existing field, button and note styles.
- [ ] **Step 4: Run again.** Expected: PASS. Look at screenshots of the open bag at both widths.
- [ ] **Step 5: Commit** `Merch page: Pay & Reserve, off until the helper address is set`

### Task 4: Pickup page and privacy copy

**Files:**
- Create: `merch-pickup.html` (header, footer and layout from `confirmation.html`; `noindex`; not in `sitemap.xml`), `tests/merch-pickup.test.js`
- Modify: `privacy.html`

**Interfaces:**
- Consumes: `TSJMerchPay.orderStatus`, the cart key `tsj-merch-cart-v2`.

- [ ] **Step 1: Write the failing tests:**
  - no `checkout_session_id`: "No order to show here." with a link to `merch.html`, and no request
  - `status=success` in the address but the helper says pending: shows "Checking your payment", never "paid"
  - pending then paid: shows "You're all set", the pickup number, items and total, and the bag is emptied
  - pending for 60 seconds (faked clock, asked every 4 seconds): "We haven't seen your payment yet. If you were charged, message us and we'll sort it out." and the bag is kept
  - closed: "That checkout closed before it was paid." with a link back, and the bag is kept
  - items are written as text, so `<img onerror>` in one does not become markup
  - privacy page: the "paid in person at the bar" sentence is replaced and the date updated
- [ ] **Step 2: Run** `node --test tests/merch-pickup.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Privacy copy, true whether the switch is on or off:
  - collected: "**Merch orders** (merch.html): when you order online, your name, your phone or email, and what you ordered."
  - payment: "Merch is pickup only. When you pay online, you enter your card on a page run by **Shift4**, our payment company. We never see or store your card number."
  - Google's line adds merch orders to what the private spreadsheet holds; retention: "Merch orders are kept for as long as we need them for tax records."
- [ ] **Step 4: Run** `node --test tests/*.test.js`. Expected: PASS. Look at screenshots of each state at 390px.
- [ ] **Step 5: Commit** `Merch pickup page and privacy copy`

### Task 5: Go live (needs the owner's credentials; not part of the build)

- [ ] **Step 1:** Owner follows `server/merch/SETUP.md` and sends the `/exec` address. The address is not secret.
- [ ] **Step 2:** Set `PAY_URL`, run `node --test tests/*.test.js`, commit, and merge when the owner says so.
- [ ] **Step 3:** Owner buys one shirt for real. Expected: right total and tax on Shift4's page, the pickup page shows a number, one email arrives, the Sheet row is `paid`. Repeat once closing the tab after paying: the email still arrives within about 5 minutes.
- [ ] **Step 4:** Owner refunds both in Shift4.
