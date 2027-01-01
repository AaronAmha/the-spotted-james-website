'use strict';
// Serves the site from disk and opens it in Chromium. Needs Playwright.
// Nothing leaves this machine: the merch helper and Shift4 are stand-ins.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const TYPES = {
  '.html': 'text/html', '.txt': 'text/plain', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2'
};
const HELPER = 'https://helper.test/exec';

async function startSite() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    fs.readFile(file, (err, data) => {
      res.writeHead(err ? 404 : 200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(err ? 'not found' : data);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();

  /**
   * Opens a page.
   *   on:     whether the helper address is filled in
   *   helper: (fields) => reply object, 'offline', or { raw } for a non-JSON body
   *   pay:    'page' to land on a stand-in for Shift4, 'stay' to not leave
   * The returned page has .sent (what the helper was sent), .mailed (orders
   * the pay-at-the-bar form emailed through Web3Forms) and .errors.
   */
  async function open(url, { width = 390, height = 844, on = false, helper = () => 'offline', pay = 'page', bag, clock } = {}) {
    const context = await browser.newContext({ viewport: { width, height } });
    context.setDefaultTimeout(5000);
    const page = await context.newPage();
    page.sent = [];
    page.mailed = [];
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(String(e)));

    await context.route('**/*', (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    if (on) {
      await context.route('**/assets/merch-pay.js', (route) => {
        const js = fs.readFileSync(path.join(ROOT, 'assets/merch-pay.js'), 'utf8');
        const set = js.replace("var PAY_URL = '';", `var PAY_URL = '${HELPER}';`);
        if (set === js) throw new Error('PAY_URL line not found in merch-pay.js');
        return route.fulfill({ contentType: 'text/javascript', body: set });
      });
    }
    await context.route(HELPER, async (route) => {
      const request = route.request();
      page.sent.push({ type: request.headers()['content-type'], ...Object.fromEntries(new URLSearchParams(request.postData())) });
      const reply = await helper(page.sent.at(-1), page.sent.length);
      if (reply === 'offline') return route.abort();
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json',
        body: reply.raw ?? JSON.stringify(reply)
      });
    });
    await context.route('https://api.web3forms.com/**', (route) => {
      page.mailed.push(route.request().postDataJSON());
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"success":true}' });
    });
    await context.route('https://pay.shift4.com/**', (route) => (pay === 'stay'
      ? route.fulfill({ status: 204 })
      : route.fulfill({ contentType: 'text/html', body: '<h1>Shift4 checkout</h1>' })));

    if (clock) await page.clock.install();
    if (bag) {
      await page.goto(`${origin}/robots.txt`);
      await page.evaluate((b) => localStorage.setItem('tsj-merch-cart-v2', JSON.stringify(b)), bag);
    }
    await page.goto(`${origin}/${url}`);
    page.bag = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsj-merch-cart-v2') || '[]'));
    return page;
  }

  return { origin, open, stop: async () => { await browser.close(); server.close(); } };
}

module.exports = { startSite };
