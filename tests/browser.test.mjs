/*
 * Real-browser verification.
 *
 * Loads each unpacked extension into a locally installed Chromium browser and
 * asserts what actually renders. Unlike the jsdom tests this exercises the
 * real manifest, the real content-script injection order and the real CSS.
 *
 *   node tests/browser.test.mjs            # brave + edge
 *   node tests/browser.test.mjs edge
 *
 * Notes:
 *  - Chrome 137+ blocks --load-extension under automation, so Chrome is not a
 *    default target. Brave and Edge are the same engine and do load it.
 *  - Fixtures are served over HTTP rather than file://, because unpacked
 *    extensions have no file:// access unless the user opts in per extension.
 *  - Clicks are dispatched in-page: puppeteer's click helper waits for element
 *    stability via requestAnimationFrame, which does not settle in headless.
 */
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const REPO = path.resolve(new URL('..', import.meta.url).pathname);
const TMP = mkdtempSync(path.join(tmpdir(), 'trext-'));

const BROWSERS = {
    chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    brave: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    edge: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
};

const SAMPLE_MD = `# Headless Verification

Some **bold** text and a [link](https://example.com).

## Tasks
- [x] render in a real browser
- [ ] still pending

| col | val |
|-----|-----|
| a   | 1   |

\`\`\`js
const verified = true;
\`\`\`
`;

const SAMPLE_JSON = '{"users":[{"id":1,"name":"Ada"},{"id":2,"name":"Grace"}],"total":2}';

let pass = 0, fail = 0;
const check = (name, cond, detail) => {
    if (cond) { pass++; console.log(`    ok   ${name}`); }
    else { fail++; console.log(`    FAIL ${name}${detail ? ' -> ' + detail : ''}`); }
};

// Serve fixtures with the content types a real server sends. The JSON route
// deliberately has no ".json" in its path - that is the case the old
// extension could not detect.
const server = http.createServer((req, res) => {
    if (req.url.startsWith('/api/users')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(SAMPLE_JSON);
    } else if (req.url.startsWith('/sample.md')) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(SAMPLE_MD);
    } else {
        res.writeHead(204); // favicon and friends: no content, no console noise
        res.end();
    }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

async function withBrowser(exec, extDir, tag, fn) {
    const browser = await puppeteer.launch({
        executablePath: exec,
        headless: 'new',
        userDataDir: path.join(TMP, tag),
        protocolTimeout: 30000,
        args: [
            `--disable-extensions-except=${extDir}`,
            `--load-extension=${extDir}`,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-gpu'
        ]
    });
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        return await fn(page, errors);
    } finally {
        await browser.close();
    }
}

async function testMarkdown(name, exec) {
    console.log(`\n  [${name}] Markdown extension`);
    await withBrowser(exec, path.join(REPO, 'TrMdManager/build/chrome'), `md-${name}`, async (page, errors) => {
        await page.goto(`${BASE}/sample.md`, { waitUntil: 'networkidle0' });
        await page.waitForSelector('.md-body', { timeout: 15000 }).catch(() => {});

        const r = await page.evaluate(() => {
            const h1 = document.querySelector('.md-body h1');
            return {
                toolbar: !!document.querySelector('.md-toolbar'),
                h1: h1?.textContent ?? null,
                bold: !!document.querySelector('.md-body strong'),
                table: !!document.querySelector('.md-body table'),
                code: !!document.querySelector('.md-body pre code'),
                checkboxes: document.querySelectorAll('.md-body input[type=checkbox]').length,
                toc: document.querySelectorAll('.md-toc .md-toc-item').length,
                visible: getComputedStyle(document.documentElement).visibility,
                h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
                placeholder: document.body.innerText.includes('Preview mode requires')
            };
        });

        check('toolbar rendered', r.toolbar);
        check('heading rendered as HTML', r.h1 === 'Headless Verification', r.h1);
        check('bold rendered', r.bold);
        check('table rendered', r.table);
        check('fenced code rendered', r.code);
        check('task checkboxes rendered', r.checkboxes === 2, `got ${r.checkboxes}`);
        check('table of contents built', r.toc >= 1, `got ${r.toc}`);
        check('page is visible', r.visible === 'visible', r.visible);
        check('manifest CSS applied', r.h1Size > 20, `${r.h1Size}px`);
        check('no "preview requires the editor" placeholder', !r.placeholder);

        // Raw / Preview toggle
        await page.evaluate(() =>
            [...document.querySelectorAll('.md-btn')].find((b) => b.textContent === 'Raw').click());
        check('raw view shows source', await page.evaluate(() =>
            !document.querySelector('.md-raw').hidden && document.querySelector('.md-body').hidden));

        await page.evaluate(() =>
            [...document.querySelectorAll('.md-btn')].find((b) => b.textContent === 'Preview').click());
        check('preview toggles back', await page.evaluate(() =>
            !document.querySelector('.md-body').hidden));

        check('no console errors', errors.length === 0, errors.join(' | ').slice(0, 200));
    });
}

async function testJson(name, exec) {
    console.log(`\n  [${name}] JSON extension`);
    await withBrowser(exec, path.join(REPO, 'TrJsonManager/build/chrome'), `json-${name}`, async (page, errors) => {
        await page.goto(`${BASE}/api/users`, { waitUntil: 'networkidle0' });
        await page.waitForSelector('.tj-toolbar', { timeout: 15000 }).catch(() => {});

        const r = await page.evaluate(() => {
            const key = document.querySelector('.tj-key');
            return {
                toolbar: !!document.querySelector('.tj-toolbar'),
                nodes: document.querySelectorAll('.tj-tree .tj-node').length,
                status: document.querySelector('.tj-status')?.textContent ?? null,
                stats: document.querySelector('.tj-stats')?.innerText ?? '',
                visible: getComputedStyle(document.documentElement).visibility,
                keyColour: key ? getComputedStyle(key).color : null,
                leaked: typeof window.TrJson
            };
        });

        check('takes over JSON served without a .json URL', r.toolbar);
        check('tree nodes rendered', r.nodes > 5, `got ${r.nodes}`);
        check('reports valid JSON', r.status === 'valid', r.status);
        check('statistics shown', r.stats.includes('Depth'), r.stats.slice(0, 60));
        check('page is visible', r.visible === 'visible', r.visible);
        check('syntax colours applied', r.keyColour && r.keyColour !== 'rgb(0, 0, 0)', r.keyColour);
        check('engine stays in the isolated world', r.leaked === 'undefined', r.leaked);

        const before = await page.evaluate(() => document.querySelectorAll('.tj-node.is-collapsed').length);
        await page.evaluate(() => document.querySelector('.tj-tree .tj-toggle').click());
        const after = await page.evaluate(() => document.querySelectorAll('.tj-node.is-collapsed').length);
        check('toggle collapses a branch', after === before + 1, `${before} -> ${after}`);

        await page.evaluate(() => document.querySelector('.tj-tree .tj-toggle').click());
        check('toggle expands it again', await page.evaluate(
            () => document.querySelectorAll('.tj-node.is-collapsed').length) === before);

        check('no console errors', errors.length === 0, errors.join(' | ').slice(0, 200));
    });
}

const requested = process.argv.slice(2);
const targets = requested.length ? requested : ['brave', 'edge'];

for (const name of targets) {
    const exec = BROWSERS[name];
    if (!exec) { console.log(`\nSkipping unknown browser: ${name}`); continue; }
    console.log(`\n=== ${name} ===`);
    try {
        await testMarkdown(name, exec);
        await testJson(name, exec);
    } catch (err) {
        fail++;
        console.log(`  ERROR in ${name}: ${err.message}`);
    }
}

server.close();
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
