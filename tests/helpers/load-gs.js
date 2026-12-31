'use strict';
// Runs the Apps Script file in a sandbox, so its functions can be tested in Node.
// Pass stand-ins for Google's services (SpreadsheetApp, UrlFetchApp...) as fakes.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FILE = path.join(__dirname, '..', '..', 'server', 'merch', 'Code.gs');

function loadGs(fakes = {}) {
  const context = vm.createContext({ console, ...fakes });
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), context, { filename: FILE });
  return context;
}

module.exports = { loadGs };
