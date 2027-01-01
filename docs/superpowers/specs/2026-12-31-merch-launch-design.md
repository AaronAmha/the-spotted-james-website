# Merch launch: design

## Why
Sell the four shirts, which are printed and in hand (bar, 2026-12-31). Before
this, a shopper's bag was lost at checkout (it opened a blank contact form),
the shirt pictures were about 184px wide, and the page was hidden from search
and the menu.

## Goals
- Someone on a phone sees the slogans first, picks a size and reserves in under
  a minute.
- The bar gets one email that says exactly what to set aside, and for whom.
- People can find the page: menu, home page, Google.

## Non-goals
- No online payment and no shipping. Pay at the bar at pickup.
- "I Support Your Bad Decisions" isn't for sale until the bar says so. (It did, on
  January 1, 2027. See "Lineup change" at the end.)

## Anti-goals
- No made-up facts. Off the page until confirmed: best seller, printed in
  Colorado, heavyweight/vintage wash, fit, the size chart, "bartenders wear
  these", small batches.
- Never lose an order: if sending fails, the bag stays and we show another way
  to send it.

## Approaches (picked: 1)
1. **Order form inside the bag (picked).** Sends through Web3Forms, the service
   the contact form already uses. Nothing new to sign up for.
2. Pass the bag to the contact page. Less work, but an extra page and a form
   full of unrelated fields.
3. Hosted shop (Shopify, Square) with card payment. Worth it if shipping or
   prepay matters later; a monthly cost and a second site to run today.

## Design
**`merch.html`**
1. Short heading: "WEAR THE BAR", $35 each, reserve online, pay at pickup.
2. The four shirts, back print first, with a button to see the front. Four across on
   wide screens, two on tablets, one on phones. Size buttons and "Add to bag" on
   each.
3. How it works: reserve, we email you when it's ready, pay at the bar. Next to
   the real "You've Been Spotted" neon sign photo. Hours, address, 21+ with ID.
4. The bag: lines, total, name, email, optional phone, "Reserve my order". On
   success it shows an order number and the order. On failure it keeps the bag
   and offers an email link with the order already written.

**Elsewhere:** "Merch" in every top menu; a merch band on the home page after
the pool band; privacy policy lists what the order form collects; search
listing on.

**Pictures:** the shirt mockups, enlarged 4x and cropped to the print. Real
photos replace them by overwriting the files in `assets/merch/`.

## Facts
- Shirts: Big Dill (black), Nice Rack (olive), You've Been Spotted (black),
  Great Taste (natural). $35 each. Embroidered front, printed back.
- Sizes as already listed: Big Dill XS to 2XL; the others S to 2XL; Great Taste
  2XL sold out. Real counts still to come from the bar.
- Hours Mon-Thu 6PM-2AM, Fri-Sun 4PM-2AM. 21+ with valid ID.

## Lineup change, January 1, 2027

The bar sent new pictures, front and back, of four shirts. They replace the
shirts and pictures above:

- Bad Decisions (black), Nice Rack (green), Your Mom (black), Big Dill (black).
- You've Been Spotted and Great Taste come off the page. The bar's original
  pictures of them stay in `assets/merch/` (`03_*`, `04_*`).
- "Embroidered" is gone from the descriptions: the new pictures don't show it.
- Still to confirm with the bar: sizes for Bad Decisions and Your Mom (S to 2XL
  for now, like Nice Rack) and that all four are $35.
