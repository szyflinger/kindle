// Executes dist-smoke/smoke.js in a VM that has no Buffer/process/require (like Obsidian iOS)
const vm = require('vm'), fs = require('fs'), path = require('path');
const code = fs.readFileSync(path.join(__dirname, '../../dist-smoke/smoke.js'), 'utf8');
const payload = JSON.stringify({ v: 1, host: 'ler.amazon.com.br', books: [{ asin: 'B1', title: 'Hábitos Atômicos', author: 'Por: James Clear', imageUrl: 'https://x/a._SY160.jpg', lastAnnotatedDate: 'domingo 24 de outubro de 2021', highlights: [{ text: 'Primeira', color: 'yellow', location: '120', page: '12', note: 'n' }] }] });
const clippings = `Atomic Habits (James Clear)\n- Your Highlight on page 12 | location 120-121 | Added on Sunday, October 24, 2021 10:00:00 AM\n\nSome text here\n==========\n`;
const sandbox = {
  console, TextEncoder, TextDecoder, setTimeout, clearTimeout, URL, Date, JSON, Math, Promise,
  moment: require('moment'),
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
const mod = { exports: {} };
const req = (n) => {
  if (n === 'obsidian') return { normalizePath: (p) => p.replace(/\/+/g, '/').replace(/^\//, ''), requestUrl() {}, Notice: class {}, Modal: class {}, Plugin: class {}, PluginSettingTab: class {}, Setting: class {}, addIcon() {} };
  throw new Error('Node module required at runtime: ' + n);
};
vm.createContext(sandbox);
vm.runInContext(`(function(module, exports, require){${code}\n})`, sandbox)(mod, mod.exports, req);
console.log(mod.exports.run(payload, clippings));
