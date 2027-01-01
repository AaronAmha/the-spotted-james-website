'use strict';
// In-memory stand-ins for the Google services Code.gs uses.
const { loadGs } = require('./load-gs');

class FakeSheet {
  constructor() { this.rows = []; this.cache = new Map(); }

  // Apps Script may hand back an earlier read of the same cells until flush().
  flush() { this.cache.clear(); }

  // Sheets reads typed-in text: a leading ' means "this is text" and is not
  // part of the value, and a leading = or + starts a formula.
  static read(v) {
    if (typeof v !== 'string') return v;
    if (v.startsWith("'")) return v.slice(1);
    return /^[=+]/.test(v) ? '#FORMULA!' : v;
  }

  getLastRow() { return this.rows.length; }
  appendRow(row) { this.cache.clear(); this.rows.push(row.map(FakeSheet.read)); }
  getRange(row, col, height = 1, width = 1) {
    return {
      getValues: () => {
        const key = [row, col, height, width].join();
        if (!this.cache.has(key)) {
          this.cache.set(key, this.rows.slice(row - 1, row - 1 + height).map((r) => r.slice(col - 1, col - 1 + width)));
        }
        return this.cache.get(key).map((r) => r.slice());
      },
      setValue: (v) => { this.cache.clear(); this.rows[row - 1][col - 1] = FakeSheet.read(v); }
    };
  }
  setFrozenRows() {}

  /** Orders as objects keyed by the header row. */
  orders() {
    const [head, ...rows] = this.rows;
    return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }
}

const PROPS = {
  SHIFT4_ACCESS_TOKEN: 'SECRET-ACCESS-TOKEN',
  INTERFACE_NAME: 'Test Interface',
  COMPANY_NAME: 'Test Company',
  TAX: '0.08', // made up for the tests
  ORDER_EMAIL: 'bar@example.com'
};

function setup(props = {}) {
  const world = {
    sheets: {},
    props: { ...PROPS, ...props },
    requests: [],
    replies: [],     // each: { code, body } | Error | (request) => either
    outbox: [],
    mailBroken: false,
    locked: false,
    whileWaitingForLock: null, // what another run does before we get the lock
    logs: [],
    triggers: [],
    math: Object.assign(Object.create(Math), { random: Math.random }),
    get orders() { return world.sheets.Orders ? world.sheets.Orders.orders() : []; }
  };

  const log = (...a) => world.logs.push(a.map(String).join(' '));
  const book = {
    getSheetByName: (n) => world.sheets[n] || null,
    insertSheet: (n) => (world.sheets[n] = new FakeSheet())
  };

  world.gs = loadGs({
    console: { log, error: log, warn: log },
    Math: world.math,
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush: () => Object.values(world.sheets).forEach((s) => s.flush()) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in world.props ? world.props[k] : null),
        setProperty: (k, v) => { world.props[k] = v; },
        deleteProperty: (k) => { delete world.props[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() { if (world.locked) throw new Error('already locked'); world.whileWaitingForLock?.(); world.locked = true; },
        releaseLock() { world.locked = false; }
      })
    },
    MailApp: {
      sendEmail(message) {
        if (world.mailBroken) throw new Error('Service invoked too many times for one day: email.');
        world.outbox.push(message);
      }
    },
    UrlFetchApp: {
      fetch(url, options = {}) {
        const request = {
          url,
          method: (options.method || 'get').toUpperCase(),
          headers: { ...options.headers },
          body: options.payload ? JSON.parse(options.payload) : undefined
        };
        world.requests.push(request);
        if (!world.replies.length) throw new Error(`Unexpected request: ${request.method} ${url}`);
        let reply = world.replies.shift();
        if (typeof reply === 'function') reply = reply(request);
        if (reply instanceof Error) throw reply;
        if (reply.code >= 400 && !options.muteHttpExceptions) throw new Error(`Request failed: ${reply.code}`);
        return {
          getResponseCode: () => reply.code,
          getContentText: () => (typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body))
        };
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType(type) { this.type = type; return this; } })
    },
    ScriptApp: {
      getProjectTriggers: () => world.triggers.slice(),
      deleteTrigger: (t) => { world.triggers = world.triggers.filter((x) => x !== t); },
      newTrigger: (fn) => ({
        timeBased: () => ({
          everyMinutes: (minutes) => ({
            create: () => world.triggers.push({ minutes, getHandlerFunction: () => fn })
          })
        })
      })
    },
    Utilities: {
      // Only the one format Code.gs asks for. Like Java's XXX, writes Z for UTC.
      formatDate(date, zone, format) {
        if (format !== "yyyy-MM-dd'T'HH:mm:ss.SSSXXX") throw new Error(`Unsupported format ${format}`);
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
          timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, timeZoneName: 'longOffset'
        }).formatToParts(date).map((x) => [x.type, x.value]));
        const offset = p.timeZoneName.replace('GMT', '') || 'Z';
        return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.${p.fractionalSecond}${offset}`;
      }
    }
  });

  world.post = (parameter) => {
    Object.values(world.sheets).forEach((s) => s.flush()); // a new run starts with fresh reads
    const out = world.gs.doPost({ parameter });
    return { ...JSON.parse(out.text), raw: out.text };
  };
  return world;
}

/* ---- Shift4 replies, in the shapes shown on docs.shift4.com ---- */
const ok = (result) => ({ code: 200, body: { result: [{ dateTime: '2026-05-13T09:18:23.283-07:00', ...result }] } });

const linkMade = (id = 'link_1', url = `https://pay.shift4.com/${id}`) =>
  ok({ paymentLink: { id, status: 'active', url } });

const linkState = (status, count = 0, id = 'link_1') =>
  ok({ paymentLink: { id, status, url: `https://pay.shift4.com/${id}`, restrictions: { payments: { limit: 1, count } } } });

// Session statuses: active, paid, expired, failed. (Links use different words.)
const session = (linkId = 'link_1', status = 'paid') =>
  ok({ paymentLink: { id: linkId }, checkoutSession: { id: 'chse_1', status } });

module.exports = { setup, linkMade, linkState, session };
