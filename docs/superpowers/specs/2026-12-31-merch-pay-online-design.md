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
- Works out the total, saves the order as "pending", and asks Shift4 for a
  one-payment link with an expiry.
- Marks an order "paid" only after asking Shift4 directly. A return address
  saying `status=success` or an incoming webhook is only a prompt to go check.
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

## Needed from the owner
- Client GUID (from Shift4) and Auth Token (from the Lighthouse Transaction
  Manager admin), entered straight into the helper, not sent in chat.
- The sales tax rate, or word that $35 already includes tax. The helper refuses
  to create links until this is set. We do not guess it.

## To confirm before building
- Exact Shift4 field names: line items and quantity, tax, payment limit,
  expiry, return address, and how payment status is read back. So far these
  come from search summaries, not the docs themselves.
- That the merch page can read the helper's reply. The giveaway page's notes
  say a browser can't read Apps Script replies, and it sends without reading.
  Test this first. If it fails, use a different small host for the helper.
