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
  'big-dill-tee':     { name: 'Big Dill Tee',        cents: 3500, sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'] },
  'pool-hall-tee':    { name: 'Nice Rack Tee',       cents: 3500, sizes: ['S', 'M', 'L', 'XL', '2XL'] },
  'been-spotted-tee': { name: "You've Been Spotted", cents: 3500, sizes: ['S', 'M', 'L', 'XL', '2XL'] },
  'great-taste-tee':  { name: 'Great Taste Tee',     cents: 3500, sizes: ['S', 'M', 'L', 'XL'] }
};

/* The bag on merch.html stops at 99 of one shirt and size. */
var MAX_QTY = 99;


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
  var s = String(setting === null || setting === undefined ? '' : setting).trim().toLowerCase();
  if (s === 'included') return 0;
  if (/^0?\.\d+$/.test(s) || s === '0') return Number(s);
  throw guestError_("Online checkout isn't set up yet. Please message us and we'll sort out your order.");
}
