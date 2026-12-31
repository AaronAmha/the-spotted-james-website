/*******************************************************************************
 * THE SPOTTED JAMES: MERCH CHECKOUT  (Google Apps Script web app)
 *
 * The merch page sends the shirts, sizes and quantities in a guest's bag.
 * This script prices them, makes a Shift4 payment link for that exact order,
 * and logs it in this Sheet. An order is marked paid only after asking Shift4.
 *
 * Setup steps are in SETUP.md, next to this file in the website repo.
 * Keys and tokens go in Project Settings > Script Properties. Never in here:
 * this file is in the website's repo, where other people can read it.
 *******************************************************************************/


/* What we sell. Keep it the same as merch.html: a price or a sold-out size has
   to change in both places. (tests/merch-pricing.test.js checks they match.) */
var CATALOG = {
  'big-dill-tee':     { name: 'Big Dill Tee',            cents: 3500, sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'] },
  'pool-hall-tee':    { name: 'Nice Rack Tee',           cents: 3500, sizes: ['S', 'M', 'L', 'XL', '2XL'] },
  'been-spotted-tee': { name: "You've Been Spotted Tee", cents: 3500, sizes: ['S', 'M', 'L', 'XL', '2XL'] },
  'great-taste-tee':  { name: 'Great Taste Tee',         cents: 3500, sizes: ['S', 'M', 'L', 'XL'] }
};

/* The bag on merch.html stops at 10 of one shirt and size. */
var MAX_QTY = 10;

/* Shift4 sends the guest here after paying. */
var RETURN_URL = 'https://thespottedjames.com/merch-pickup.html';

/* Payment links and the one-time token swap live at different addresses. */
var LINKS_API = 'https://api.shift4.com/api/rest/v1';
var TOKEN_API = 'https://api.shift4api.net/api/rest/v1';
var INTERFACE_VERSION = '1.0';

/* A link stops working after this long. */
var LINK_MINUTES = 60;

/* Keep checking an unpaid order for this long before closing it. Longer than
   the link lasts, because a card can still be going through as it expires. */
var CLOSE_AFTER_MINUTES = 120;

/* Stop making links when this many are open, so a bot can't flood Shift4. */
var MAX_OPEN_ORDERS = 50;

var TIME_ZONE = 'America/Denver';
var SHEET_NAME = 'Orders';
var HEADERS = ['Created', 'Pickup #', 'Status', 'Name', 'Phone', 'Email', 'Items', 'Subtotal',
               'Tax', 'Total', 'Link ID', 'Paid at', 'Bar emailed', 'Picked up'];


/* ============================= the web address ============================= */

/** The merch page and the pickup page post here. Always answers with JSON. */
function doPost(e) {
  try {
    var data = (e && e.parameter) || {};
    // Hidden field that only bots fill in.
    if (trim_(data._gotcha)) throw guestError_("That didn't go through. Please try again.");
    if (data.action === 'create') return json_(createOrder_(data));
    if (data.action === 'status') return json_(orderStatus_(data));
    throw guestError_("That didn't go through. Please try again.");
  } catch (err) {
    if (err && err.guest) return json_({ result: 'error', message: err.message });
    console.error('Merch checkout: ' + err);
    return json_({ result: 'error', message: "Checkout isn't working right now. Please try again, or message us." });
  }
}

/** Open the web app address in a browser to check it is running. */
function doGet() {
  return json_({ status: 'ok', app: 'The Spotted James merch checkout' });
}


/* ================================= orders ================================= */

/** Prices the bag, makes the Shift4 link, logs the order, returns the link. */
function createOrder_(data) {
  var contact = readContact_(data);
  var settings = settings_();
  var order = priceOrder_(readItems_(data.items), settings.TAX);

  var sheet = sheet_();
  var orders = readOrders_(sheet);
  var open = orders.filter(function (o) {
    return o.Status === 'pending' && minutesOld_(o) < LINK_MINUTES;
  });
  if (open.length >= MAX_OPEN_ORDERS) {
    throw guestError_('Checkout is very busy right now. Please try again in a little while.');
  }

  var pickup = newPickupNumber_(orders);
  var link = createLink_(order, pickup, settings);

  // The guest gets the address only once the order is safely in the Sheet.
  sheet.appendRow([
    new Date(), pickup, 'pending', asText_(contact.name), asText_(contact.phone), asText_(contact.email),
    order.lines.map(function (l) { return l.label; }).join('\n'),
    order.subtotalCents / 100, order.taxCents / 100, order.totalCents / 100,
    link.id, '', '', ''
  ]);
  return { result: 'success', payUrl: link.url };
}

/** What the pickup page shows. Contact details never go back to the browser. */
function orderStatus_(data) {
  var notFound = "We couldn't find that order. If you were charged, message us and we'll sort it out.";
  var sessionId = trim_(data.session);
  if (!/^[\w-]{1,100}$/.test(sessionId)) throw guestError_(notFound);

  var settings = settings_();
  var found = shift4_('get', '/checkoutsessions/retrieve', settings, { CheckoutSessionId: sessionId });
  var linkId = found.paymentLink && found.paymentLink.id;
  var order = linkId && findOrder_(sheet_(), linkId);
  if (!order) throw guestError_(notFound);

  // A guest is asking, so look again even if we had closed this order.
  var status = order.Status;
  if (status === 'pending' || status === 'closed') status = linkStatus_(linkId, settings);
  order = settleOrder_(linkId, status, settings);

  if (order.Status !== 'paid') {
    // Never say "closed" to someone Shift4 says has paid: they might pay twice.
    var paidSession = found.checkoutSession && found.checkoutSession.status === 'paid';
    return { result: 'success', status: status === 'pending' || (status === 'closed' && paidSession) ? 'pending' : 'closed' };
  }
  return {
    result: 'success',
    status: 'paid',
    pickup: order['Pickup #'],
    items: String(order.Items).split('\n'),
    total: dollars_(order.Total)
  };
}

/**
 * Runs on a timer, for guests who pay and never come back to the site.
 * Works through every order, then fails if any had a problem: a failed timer
 * run is what makes Google email the owner.
 */
function sweepOrders() {
  var due = readOrders_(sheet_()).filter(function (o) {
    return o.Status === 'pending' || (o.Status === 'paid' && !o['Bar emailed']);
  });
  if (!due.length) return;

  var settings = settings_();
  var problems = [];
  due.forEach(function (order) {
    try {
      var status = order.Status === 'pending' ? linkStatus_(order['Link ID'], settings) : order.Status;
      order = settleOrder_(order['Link ID'], status, settings);
      if (order.Status === 'paid' && !order['Bar emailed']) problems.push(order['Pickup #'] + ' is paid but the email failed');
    } catch (err) {
      problems.push(order['Pickup #'] + ' could not be checked: ' + err.message);
    }
  });
  if (problems.length) throw new Error('Merch orders need a look. ' + problems.join('; '));
}

/**
 * Records what Shift4 said about one order, and emails the bar once it is paid.
 *   status: what linkStatus_ just answered. Nothing else can make an order paid.
 */
function settleOrder_(linkId, status, settings) {
  var sheet = sheet_();

  // The guest's page and the timer can both get here at once. Re-read inside
  // the lock so only one of them marks the order and sends the email.
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    SpreadsheetApp.flush();   // otherwise the read below may be from before we waited
    var order = findOrder_(sheet, linkId);
    var unpaid = order.Status === 'pending' || order.Status === 'closed';
    if (unpaid && status === 'paid') {
      setCell_(sheet, order, 'Status', 'paid');
      setCell_(sheet, order, 'Paid at', new Date());
    } else if (order.Status === 'pending' && status === 'closed' && minutesOld_(order) > CLOSE_AFTER_MINUTES) {
      setCell_(sheet, order, 'Status', 'closed');
    }
    if (order.Status === 'paid' && !order['Bar emailed']) {
      try {
        emailBar_(order, settings);
        setCell_(sheet, order, 'Bar emailed', new Date());
      } catch (err) {
        // Left blank, so the next timer run tries again.
        console.error('Merch checkout: email failed for ' + order['Pickup #'] + ': ' + err);
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return order;
}

function minutesOld_(order) {
  return (Date.now() - new Date(order.Created).getTime()) / 60000;
}

function emailBar_(order, settings) {
  MailApp.sendEmail({
    to: settings.ORDER_EMAIL,
    subject: 'Merch order ' + order['Pickup #'] + ' paid, ' + dollars_(order.Total),
    body: [
      'Paid online. Please set this aside behind the bar.',
      'Email the guest when it is set aside. The website tells them we will.',
      '',
      'Pickup number: ' + order['Pickup #'],
      'Name: ' + order.Name,
      'Phone: ' + (order.Phone || 'not given'),
      'Email: ' + (order.Email || 'not given'),
      '',
      order.Items,
      '',
      'Total paid: ' + dollars_(order.Total),
      '',
      'Check the pickup number when they collect. No number? Match the name and the phone or email.',
      'Refunds are done in Shift4.'
    ].join('\n')
  });
}

/** Letters and digits that are easy to read out in a loud bar. No vowels, so no words. */
function newPickupNumber_(orders) {
  var chars = 'BCDFGHJKMNPQRTVWXYZ2346789';
  var used = orders.map(function (o) { return o['Pickup #']; });
  var number;
  do {
    number = 'TSJ-';
    for (var i = 0; i < 4; i++) number += chars.charAt(Math.floor(Math.random() * chars.length));
  } while (used.indexOf(number) !== -1);
  return number;
}


/* ============================ what guests send ============================ */

function readContact_(data) {
  var c = {
    name: oneLine_(data.name).slice(0, 100),
    phone: oneLine_(data.phone).slice(0, 40),
    email: oneLine_(data.email).slice(0, 200)
  };
  if (!c.name) throw guestError_('Please add your name.');
  if (!c.phone && !c.email) throw guestError_('Please add a phone number or an email.');
  if (c.phone && (c.phone.match(/\d/g) || []).length < 7) {
    throw guestError_("That phone number doesn't look right. Please check it.");
  }
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) {
    throw guestError_("That email doesn't look right. Please check it.");
  }
  return c;
}

function readItems_(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw guestError_("We couldn't read your bag. Please refresh the page and try again.");
  }
}


/* ================================ pricing ================================ */

/** An error whose message is safe and useful to show the guest. */
function guestError_(message) {
  var e = new Error(message);
  e.guest = true;
  return e;
}

/**
 * Prices a bag from CATALOG. Anything the browser says about price is ignored.
 *   items:      [{ id, size, qty }]
 *   taxSetting: 'included', or the rate as a decimal such as '0.05' for 5%
 * Returns { lines: [{ label, cents }], subtotalCents, taxCents, totalCents }.
 */
function priceOrder_(items, taxSetting) {
  var rate = taxRate_(taxSetting);
  if (!Array.isArray(items) || !items.length) throw guestError_('Your bag is empty.');

  var subtotal = 0;
  var lines = items.map(function (item) {
    var id = item && String(item.id);
    var shirt = Object.prototype.hasOwnProperty.call(CATALOG, id) ? CATALOG[id] : null;
    if (!shirt) throw guestError_('Something in your bag is no longer for sale. Please remove it and try again.');

    var size = String(item.size);
    if (shirt.sizes.indexOf(size) === -1) {
      throw guestError_('Sorry, we are out of the ' + shirt.name + ' in ' + size + '. Please remove it and try again.');
    }
    var qty = item.qty;
    if (typeof qty !== 'number' || qty % 1 !== 0 || qty < 1 || qty > MAX_QTY) {
      throw guestError_('Please check the quantity of the ' + shirt.name + '.');
    }

    var cents = shirt.cents * qty;
    subtotal += cents;
    return { label: shirt.name + ' (' + size + ') x ' + qty, cents: cents };
  });

  var tax = Math.round(subtotal * rate);
  return { lines: lines, subtotalCents: subtotal, taxCents: tax, totalCents: subtotal + tax };
}

/** Reads the TAX setting. Refuses to guess when it is missing or odd. */
function taxRate_(setting) {
  var s = trim_(setting).toLowerCase();
  if (s === 'included') return 0;
  if (/^0?\.\d+$/.test(s) || s === '0') return Number(s);
  throw notSetUp_();
}


/* ================================= Shift4 ================================= */

function createLink_(order, pickup, settings) {
  var lines = order.lines.slice();
  if (order.taxCents) lines.push({ label: 'Sales tax', cents: order.taxCents });

  var made = shift4_('post', '/paymentlinks/create', settings, {}, {
    paymentLink: {
      lineItems: lines.map(function (l) {
        return { product: { name: l.label, currencyCode: 'USD', amount: { total: l.cents / 100 } } };
      }),
      returnUrl: RETURN_URL,
      vendorReference: pickup,
      restrictions: {
        payments: { limit: 1 },
        dates: { expiresAt: new Date(Date.now() + LINK_MINUTES * 60 * 1000).toISOString() }
      }
    }
  });
  var link = made.paymentLink || {};
  if (!link.id || !/^https:\/\/pay\.shift4\.com\//.test(link.url)) {
    throw new Error('Shift4 did not return a payment link.');
  }
  return link;
}

/** 'paid', 'pending' or 'closed'. A one-payment link is completed once paid. */
function linkStatus_(linkId, settings) {
  var link = shift4_('get', '/paymentlinks/retrieve', settings, { PaymentLinkId: linkId }).paymentLink || {};
  var payments = (link.restrictions && link.restrictions.payments) || {};
  if (link.status === 'completed' || payments.count >= 1) return 'paid';
  if (['expired', 'failed', 'deactivated'].indexOf(link.status) !== -1) return 'closed';
  return 'pending';
}

/** Calls the payment links API and returns the first result. */
function shift4_(method, path, settings, headers, body) {
  headers.AccessToken = settings.SHIFT4_ACCESS_TOKEN;
  return send_(method, LINKS_API + path, settings, headers, body);
}

function send_(method, url, settings, headers, body) {
  headers.InterfaceVersion = INTERFACE_VERSION;
  headers.InterfaceName = settings.INTERFACE_NAME;
  headers.CompanyName = settings.COMPANY_NAME;
  var options = { method: method, headers: headers, muteHttpExceptions: true };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }

  var response = UrlFetchApp.fetch(url, options);
  var code = response.getResponseCode();
  var result = null;
  try {
    result = JSON.parse(response.getContentText()).result[0];
  } catch (err) { /* handled below: not the JSON we expect */ }
  if (code !== 200 || !result) {
    var reason = result && result.error && (result.error.longText || result.error.shortText);
    throw new Error('Shift4 answered ' + code + (reason ? ': ' + reason : ' without a usable reply'));
  }
  return result;
}


/* ================== setup: run these once from the editor ================== */

/** Swaps the one-time Auth Token for the Access Token used from then on. */
function connectShift4() {
  var props = PropertiesService.getScriptProperties();
  var settings = {};
  ['SHIFT4_CLIENT_GUID', 'SHIFT4_AUTH_TOKEN', 'INTERFACE_NAME', 'COMPANY_NAME'].forEach(function (key) {
    settings[key] = trim_(props.getProperty(key));
    if (!settings[key]) throw new Error('Add ' + key + ' in Project Settings > Script Properties, then run this again.');
  });

  var result = send_('post', TOKEN_API + '/credentials/accesstoken', settings, {}, {
    // Shift4 wants the bar's local time with its offset.
    dateTime: Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"),
    credential: { authToken: settings.SHIFT4_AUTH_TOKEN, clientGuid: settings.SHIFT4_CLIENT_GUID }
  });
  var token = result.credential && result.credential.accessToken;
  if (!token) throw new Error('Shift4 did not return an access token.');
  props.setProperty('SHIFT4_ACCESS_TOKEN', token);
  props.deleteProperty('SHIFT4_AUTH_TOKEN');
  console.log('Connected to Shift4.');
}

/** Checks open orders every 5 minutes. Safe to run again. */
function installSweep() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sweepOrders') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sweepOrders').timeBased().everyMinutes(5).create();
}


/* ============================ settings and Sheet ============================ */

/** Script Properties needed to take an order. Refuses to run half set up. */
function settings_() {
  var props = PropertiesService.getScriptProperties();
  var settings = {};
  ['SHIFT4_ACCESS_TOKEN', 'INTERFACE_NAME', 'COMPANY_NAME', 'ORDER_EMAIL', 'TAX'].forEach(function (key) {
    settings[key] = trim_(props.getProperty(key));
    if (!settings[key]) {
      console.error('Merch checkout: Script Property ' + key + ' is missing.');
      throw notSetUp_();
    }
  });
  return settings;
}

function sheet_() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Every order as an object keyed by column name, plus its row number. */
function readOrders_(sheet) {
  var count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, HEADERS.length).getValues().map(function (values, i) {
    var order = { row: i + 2 };
    HEADERS.forEach(function (h, col) { order[h] = values[col]; });
    return order;
  });
}

function findOrder_(sheet, linkId) {
  return readOrders_(sheet).filter(function (o) { return o['Link ID'] === linkId; })[0] || null;
}

function setCell_(sheet, order, column, value) {
  sheet.getRange(order.row, HEADERS.indexOf(column) + 1).setValue(value);
  order[column] = value;
}


/* ================================ small bits ================================ */

function notSetUp_() {
  return guestError_("Online checkout isn't set up yet. Please message us and we'll sort out your order.");
}

/** The leading ' makes Sheets keep what a guest typed as text, never a formula. */
function asText_(s) {
  return s ? "'" + s : '';
}

function dollars_(n) {
  return '$' + Number(n).toFixed(2);
}

function trim_(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

/** Line breaks become spaces, so a guest can't add lines to the bar's email. */
function oneLine_(v) {
  return trim_(v).replace(/\s+/g, ' ');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
