# Merch: pay online with a Shift4 payment link (design)

Status: approach and design approved in chat, 2026-12-31. Nothing built yet.

## Why
Guests should be able to pay for a shirt up front, so it is sold before pickup.
Today "Reserve My Order" opens the contact form without the bag: that page
ignores the `subject` in the link and never reads the cart, so the bar gets no
shirts, sizes or total.

## Goals
- One button takes the guest from their exact bag to a Shift4 checkout page.
- The bar gets every paid order (who, what, sizes, total, pickup number).
- Money lands in the bar's own Shift4 account.

## Non-goals
- Shipping, live stock counts, discount codes, refunds from the site (refunds
  are done in Shift4).

## Anti-goals
- No Shift4 key in the website or this repo. Both are readable by others.
- The guest's browser never decides the price or whether an order is paid.
- No changes to the live giveaway script. A merch mistake must not break it.

## Approaches (picked: 1)
1. **Create a link per order through a private helper (picked).** Exact bag,
   exact total, one payment. Needs Shift4 credentials and a helper.
2. Hand-made links, one per shirt and size. No credentials or helper, but no
   combined bag, and every price or size change is manual. This is the
   fallback if the credentials can't be had.
3. Keep "pay at the bar" and only fix the lost order details. Simplest, but
   nothing is paid up front.

## Design
**Merch page**
- (Updated: the merch page was rebuilt the same day. Pay online now uses that
  page's own order form: name, email, optional phone.)
- The bag asks for a name plus a phone or email. The button reads
  "Pay & Reserve".
- It sends product ids, sizes and quantities to the helper (no prices), then
  goes to the checkout address the helper returns.
- "Pay at the bar" copy changes to "pay online, pick up at the bar".
- If the helper fails, the bag is kept and the guest sees a plain message.

**Private helper** (a new, separate Google Apps Script with its own Sheet)
- Holds the price list, allowed sizes, tax rate and Shift4 token. The token
  lives in Script Properties, never in code.
- Rejects unknown products, sold-out sizes and bad quantities.
- Works out the total, asks Shift4 for a one-payment link that expires in an
  hour, saves the order as "pending", and only then sends the guest to pay.
- Marks an order "paid" only after asking Shift4 about the link it saved. The
  return address saying `status=success` is only a prompt to go check.
- Rechecks pending orders on a timer, for guests who pay and close the tab.
- On the first move to "paid", emails the bar once. Repeats do nothing.

**After payment**
- A pickup page shows the pickup number and items, and empties the bag. Until
  Shift4 confirms, it says "checking your payment", not "paid".

**Elsewhere**
- Privacy page: merch orders collect a name and contact, and Shift4 handles
  the card.

## Builder's calls
- Google Apps Script, because the giveaway form already runs on it and it
  needs no new hosting or bill.
- The new button stays off until the helper address is filled in, so this can
  be merged before the credentials arrive.
- Order emails go to the bar's public address, as a setting.

- No webhook. A one-payment link becomes `completed` when it is paid, so
  checking the saved link on return and every 5 minutes is enough.

## Needed from the owner
- **Client GUID, from Shift4.** This is the long pole. Their docs say it comes
  from a Shift4 "API Analyst" and identifies a "certified" interface, so ask
  the Shift4 rep: "I want to create payment links through your REST API for my
  own merchant account. How do I get a Client GUID, and is certification
  needed?" Also ask which InterfaceName and CompanyName to send.
- **Auth Token**, from the Lighthouse Transaction Manager Account
  Administrator. In production it works once and expires within days, so get it
  last. Both go straight into the helper, not into chat.
- **Sales tax rate**, or word that $35 already includes tax. The helper refuses
  to create links until this is set. We do not guess it.

## Confirmed in Shift4's docs (docs.shift4.com, read 2026-12-31)
- `POST https://api.shift4.com/api/rest/v1/paymentlinks/create` takes
  `paymentLink.lineItems[].product` (`name`, `currencyCode`, `amount.total` in
  dollars), `returnUrl`, `vendorReference`, `restrictions.payments.limit` and
  `restrictions.dates.expiresAt`. The link is at `result[0].paymentLink.url`.
- There is no quantity or tax field. Quantity goes in the item name with the
  line total, and tax is its own line. So Shift4 will not report merch tax as
  tax. The order Sheet records it separately for the bookkeeper.
- `GET /paymentlinks/retrieve` with a `PaymentLinkId` header returns the
  status and `restrictions.payments.count`.
- The return address gets `checkout_session_id`. `GET /checkoutsessions/retrieve`
  turns that into the link id.

## To confirm first when building
- That the merch page can read the helper's reply. The giveaway page's notes
  say a browser can't read Apps Script replies, and it sends without reading.
  If that holds, use a different small host for the helper.
