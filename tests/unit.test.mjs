import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
let pass = 0, fail = 0;

function check(name, cond, detail) {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? ' -> ' + detail : ''}`); }
}

function makeWindow(scripts) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const w = dom.window;
  for (const s of scripts) w.eval(readFileSync(ROOT + s, 'utf8'));
  return w;
}

// ---------------- JSON engine ----------------
console.log('\nJSON engine');
const jw = makeWindow(['TrJsonManager/src/lib/json-engine.js']);
const TrJson = jw.TrJson;

check('parses valid JSON', TrJson.parse('{"a":1}').ok);
check('rejects invalid JSON', !TrJson.parse('{"a":}').ok);
check('empty input is an error, not a crash', !TrJson.parse('   ').ok);

const err = TrJson.parse('{\n  "a": 1,\n  "b": ,\n}').error;
check('reports a line number for bad JSON', err.line !== null, JSON.stringify(err));

check('formats with indent', TrJson.format('{"a":1}', 2).value === '{\n  "a": 1\n}');
check('minifies', TrJson.minify('{\n "a" : 1 \n}').value === '{"a":1}');

const s = TrJson.stats({ a: { b: [1, 2, { c: true }] }, d: null });
check('counts objects', s.objects === 3, `got ${s.objects}`);
check('counts arrays', s.arrays === 1, `got ${s.arrays}`);
check('counts keys', s.keys === 4, `got ${s.keys}`);
check('computes depth', s.depth === 5, `got ${s.depth}`);

// Deep nesting must not blow the stack (the reason stats() is iterative).
let deep = {}, cur = deep;
for (let i = 0; i < 50000; i++) { cur.n = {}; cur = cur.n; }
let deepOk = true;
try { TrJson.stats(deep); } catch (e) { deepOk = false; }
check('50k-deep document does not overflow the stack', deepOk);

// Tree rendering must never interpret user strings as HTML.
const host = jw.document.createElement('div');
TrJson.renderTree(host, { evil: '<img src=x onerror=alert(1)>' }, { collapseDepth: 9 });
check('tree renders without crashing', host.textContent.includes('evil'));
check('malicious string is NOT parsed as HTML', host.querySelector('img') === null);
check('malicious string kept as literal text', host.textContent.includes('<img src=x'));

TrJson.renderTree(host, { a: { b: { c: 1 } } }, { collapseDepth: 9 });
TrJson.setAllCollapsed(host, true);
check('collapse all marks branches collapsed', host.querySelectorAll('.tj-node.is-collapsed').length > 0);
TrJson.setAllCollapsed(host, false);
check('expand all clears collapsed', host.querySelectorAll('.tj-node.is-collapsed').length === 0);

TrJson.renderTree(host, { alpha: 1, beta: 2 }, { collapseDepth: 9 });
const hits = TrJson.filterTree(host, 'alpha');
check('filter finds a match', hits === 1, `got ${hits}`);
check('filter hides non-matching rows', host.querySelectorAll('.tj-node.is-hidden').length > 0);
check('filter with empty query restores all', TrJson.filterTree(host, '') === 0 &&
  host.querySelectorAll('.tj-node.is-hidden').length === 0);

// ---------------- Markdown renderer ----------------
console.log('\nMarkdown renderer');
const mw = makeWindow([
  'TrMdManager/src/lib/marked.min.js',
  'TrMdManager/src/lib/purify.min.js',
  'TrMdManager/src/lib/md-render.js'
]);
const TrMd = mw.TrMarkdown;

check('renders a heading', TrMd.toHtml('# Hello').includes('<h1'));
check('renders bold', TrMd.toHtml('**bold**').includes('<strong>'));
check('renders GFM tables', TrMd.toHtml('| a | b |\n|---|---|\n| 1 | 2 |').includes('<table>'));
check('renders fenced code', TrMd.toHtml('```js\nlet x=1;\n```').includes('<code'));
check('renders task lists', TrMd.toHtml('- [x] done').includes('type="checkbox"'));
check('expands emoji shortcodes', TrMd.toHtml('ship it :rocket:').includes('🚀'));
check('leaves unknown shortcodes alone', TrMd.toHtml(':notarealemoji:').includes(':notarealemoji:'));

// The whole reason DOMPurify is here.
const xss = TrMd.toHtml('# Title\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">');
check('strips <script> from raw HTML in markdown', !/<script/i.test(xss), xss);
check('strips onerror handler', !/onerror/i.test(xss), xss);
check('but keeps the legitimate heading', /<h1[^>]*>Title<\/h1>/.test(xss), xss);

const jsUrl = TrMd.toHtml('[click](javascript:alert(1))');
check('neutralises javascript: links', !/href="javascript:/i.test(jsUrl), jsUrl);

// renderInto post-processing
const mdHost = mw.document.createElement('div');
const heads = TrMd.renderInto(mdHost, '# One\n\n## Two\n\n## Two\n\ntext [x](https://a.com)');
check('returns headings', heads.length === 3, `got ${heads.length}`);
check('assigns slug ids', mdHost.querySelector('#one') !== null);
check('de-duplicates repeated heading ids',
  mdHost.querySelector('#two') && mdHost.querySelector('#two-2'));
check('external links get target=_blank', mdHost.querySelector('a[target="_blank"]') !== null);
check('external links get rel=noopener',
  (mdHost.querySelector('a[rel]')?.getAttribute('rel') || '').includes('noopener'));

const toc = mw.document.createElement('nav');
check('builds a table of contents', TrMd.buildToc(toc, heads) === true && toc.childElementCount === 3);
check('skips TOC for a single heading',
  TrMd.buildToc(toc, TrMd.renderInto(mdHost, '# Only')) === false);

check('slugify handles punctuation', TrMd.slugify('Hello, World!') === 'hello-world');
check('slugify never returns empty', TrMd.slugify('!!!') === 'section');

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
