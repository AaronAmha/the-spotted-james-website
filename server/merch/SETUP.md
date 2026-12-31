# Setting up the merch checkout

This connects "Pay & Reserve" on the merch page to your Shift4 account. The
button stays off until the last step, so you can stop at any point.

**Never put a key or token in the website, an email or a chat.** They only go
in Script Properties (step 3).

## 1. Ask Shift4 for access

Ask your Shift4 rep:

> I want to create payment links through your REST API for my own merchant
> account. How do I get a Client GUID, and is certification needed? Which
> InterfaceName and CompanyName should I send? Is there a test account?

You need three things from them: the **Client GUID**, the **InterfaceName** and
the **CompanyName**.

## 2. Make the Sheet and add the code

1. Make a new Google Sheet, for example "Merch Orders". Use a new one, not the
   giveaway Sheet.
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
| `TAX` | Your sales tax rate as a decimal (5% would be `0.05`), or the word `included` if $35 already includes tax. Check the rate with your bookkeeper. |
| `SHIFT4_AUTH_TOKEN` | Add this last. Your Lighthouse Transaction Manager Account Administrator makes it. It works once and expires within days. |

## 4. Connect and start the timer

1. At the top of the editor, choose `connectShift4` and press **Run**. Google
   asks for permission the first time: choose your account, then **Advanced**,
   then continue. The log should say "Connected to Shift4." The Auth Token is
   deleted for you.
2. Choose `installSweep` and press **Run**. This checks for payments every 5
   minutes, for guests who pay and close the page.

## 5. Put it online

1. Press **Deploy > New deployment**, and choose **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**.
3. Copy the address ending in `/exec`. Open it. You should see `"status":"ok"`.
4. That address goes in `PAY_URL`, at the top of `assets/merch-pay.js`. It is
   not a secret. This is what turns the button on.

## 6. Try it for real

1. Buy one shirt. Check the total and tax on Shift4's page, the pickup number
   on the site, the email, and that the Sheet row says `paid`.
2. Buy another and close the page right after paying. The email should arrive
   within about 5 minutes.
3. Refund both in Shift4.

## Day to day

- **A size sells out:** remove it from `CATALOG` in Apps Script, and add
  `disabled` to that size in `merch.html`. A new price also changes in both.
- **After any change in Apps Script:** Deploy > Manage deployments > pencil >
  Version: **New version** > Deploy. This keeps the same address.
- **Refunds:** do them in Shift4. The Sheet does not update by itself, so note
  it there.
- **Picked up:** the last column is yours to fill in when a guest collects.
- **Sales tax:** Shift4 shows merch tax as an ordinary line, not as tax. Use
  the Tax column in the Sheet for your bookkeeping.
- **Turn it off:** set `PAY_URL` back to empty. The old button returns.
