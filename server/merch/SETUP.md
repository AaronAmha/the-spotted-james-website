# Setting up the merch checkout

This connects "Pay & Reserve" on the merch page to your Shift4 account. The
button stays off until the last step, so you can stop at any point.

**Never put a key or token in the website, an email or a chat.** They only go
in Script Properties (step 3).

## 1. Ask Shift4 for access

Email Shift4's API support team at **apisupport@shift4.com** (the address on
their developer Support page) with your business name and merchant ID:

> I want to create payment links through your REST API for my own merchant
> account. How do I get a Client GUID, and is certification needed? Which
> InterfaceName and CompanyName should I send?

You need three things from them: the **Client GUID**, the **InterfaceName** and
the **CompanyName**.

There is no practice mode in this code. It talks to the live Shift4 system, so
step 6 uses a real card and then a refund.

## 2. Make the Sheet and add the code

1. Make a new Google Sheet, for example "Merch Orders". Use a new one, not the
   giveaway Sheet. Share it only with people who should see guests' names and
   phone numbers.
2. In it, open **Extensions > Apps Script**.
3. Delete what is there, paste in all of `Code.gs`, and save.

## 3. Fill in the settings

In Apps Script, open **Project Settings** (the gear), then **Script
Properties**, and add:

| Property | What goes in it |
| --- | --- |
| `SHIFT4_CLIENT_GUID` | From Shift4 |
| `INTERFACE_NAME` | From Shift4 |
| `COMPANY_NAME` | From Shift4 |
| `ORDER_EMAIL` | Where paid orders should be emailed |
| `TAX` | The word `included`, because the $35 price already includes sales tax. |
| `SHIFT4_AUTH_TOKEN` | Add this last. Your Lighthouse Transaction Manager Account Administrator makes it. It works once and expires within days. |

## 4. Connect and start the timer

1. At the top of the editor, choose `connectShift4` and press **Run**. Google
   asks for permission the first time: choose your account, then **Advanced**,
   then continue. The log should say "Connected to Shift4." The Auth Token is
   deleted for you. **If it fails**, fix what the message says, get a new Auth
   Token (a failed try can use up the old one), and run it again.
2. Choose `installSweep` and press **Run**. This checks for payments every 5
   minutes, for guests who pay and close the page.
3. Open **Triggers** (the clock, on the left), press the pencil next to
   `sweepOrders`, and set failure notifications to **Notify me immediately**.

## 5. Put it online

1. Press **Deploy > New deployment**, and choose **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**.
3. Copy the address ending in `/exec`. Open it. You should see `"status":"ok"`.
4. That address goes in `PAY_URL`, at the top of `assets/merch-pay.js`. It is
   not a secret. This is what turns paying online on.
5. In the same change, have the wording that says "pay at the bar" updated in the
   places the switch can't reach: the merch section of `index.html`, the three
   description lines at the top of `merch.html`, and the Merch line in `llms.txt`.

## 6. Try it for real

1. Buy one shirt. Check that Shift4's page says $35, the pickup number
   on the site, the email, and that the Sheet row says `paid`.
2. Buy another and close the page right after paying. The email should arrive
   within about 5 minutes.
3. Refund both in Shift4.

## If Google emails you that `sweepOrders` failed

Open the message and read the line that starts "Merch orders need a look."

- **One order, one time:** usually a brief connection problem. It tries again 5
  minutes later. If no second email comes, nothing is wrong.
- **"the email failed":** the order is paid, but the bar was not emailed. The
  details are in the Sheet.
- **"could not be checked" over and over, or "Shift4 answered 401":** Shift4 may
  have turned off your access. Get a new Auth Token, add it as
  `SHIFT4_AUTH_TOKEN`, and run `connectShift4` again. Until then, look up
  payments in Shift4 by the pickup number.

## Day to day

- **A size sells out:** remove it from `CATALOG` in Apps Script. That stops
  sales right away. Then have the website updated to match: `disabled` on that
  size in `merch.html`, and the same `CATALOG` change in `server/merch/Code.gs`.
- **A price changes:** same places. Saved bags pick up the new price on their own.
- **After any change in Apps Script:** Deploy > Manage deployments > pencil >
  Version: **New version** > Deploy. This keeps the same address.
- **Refunds:** do them in Shift4. The Sheet does not update by itself.
- **The Sheet:** don't add, move or remove columns, and leave the Status column
  alone, because the script relies on them. Type in "Picked up" when a guest
  collects, and keep any notes to the right of it. Don't fill a whole column
  with checkboxes, or new orders land below them.
- **Sales tax:** the $35 price includes it, so guests pay exactly $35 and the
  Tax column in the Sheet says 0. Your bookkeeper works out the tax portion from
  the Total column. Neither Shift4 nor the Sheet does that for you.
- **If you ever add tax on top instead:** set `TAX` to the rate as a decimal (5%
  would be `0.05`), and change "Total, sales tax included" in `merch.html`.
- **Turn it off:** set `PAY_URL` back to empty. The form goes back to
  reserving, with payment at the bar.
