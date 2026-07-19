/*
 * Integration tests for the two content scripts.
 *
 * These drive the real takeover path in jsdom: a plain-text document that
 * looks like a .md/.json file, the extension scripts loaded in order, and
 * assertions on what the user ends up seeing. This is the path the Blazor
 * build could not implement (its "preview" printed an apology), so it is
 * worth covering directly.
 */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
let pass = 0, fail = 0;

function check(name, cond, detail) {
    if (cond) { pass++; console.log(`  ok   ${name}`); }
    else { fail++; console.log(`  FAIL ${name}${detail ? ' -> ' + detail : ''}`); }
}

/*
 * Build a document that mimics how Chrome presents a plain-text file: the
 * body is a single <pre> holding the raw source.
 */
function loadPage({ url, contentType, source, scripts, settings }) {
    const dom = new JSDOM('<!doctype html><html><head></head><body><pre></pre></body></html>', {
        url,
        runScripts: 'outside-only',
        pretendToBeVisual: true
    });
    const w = dom.window;

    w.document.querySelector('pre').textContent = source;
    Object.defineProperty(w.document, 'contentType', { value: contentType, configurable: true });

    // Minimal chrome API surface the content scripts touch.
    const messages = [];
    w.chrome = {
        runtime: {
            lastError: undefined,
            sendMessage: (msg, cb) => { messages.push(msg); if (cb) cb({ ok: true }); },
            getURL: (p) => 'chrome-extension://test/' + p
        },
        storage: {
            sync: { get: (defaults, cb) => cb({ ...defaults, ...settings }) }
        }
    };
    w.messages = messages;

    for (const s of scripts) w.eval(readFileSync(ROOT + s, 'utf8'));

    // The scripts run at document_start and defer their work to
    // DOMContentLoaded, exactly as they do in the browser - so wait for it.
    return new Promise((resolve) => {
        if (w.document.readyState === 'complete') { resolve(w); return; }
        w.addEventListener('load', () => setTimeout(() => resolve(w), 0));
    });
}

const MD_SCRIPTS = [
    'TrMdManager/src/lib/marked.min.js',
    'TrMdManager/src/lib/purify.min.js',
    'TrMdManager/src/lib/md-render.js',
    'TrMdManager/src/content/md-handler.js'
];

const JSON_SCRIPTS = [
    'TrJsonManager/src/lib/json-engine.js',
    'TrJsonManager/src/content/json-handler.js'
];

// ---------------------------------------------------------------- Markdown

console.log('\nMarkdown content script');

const MD_SOURCE = [
    '# Project Title',
    '',
    'Some **bold** text with a [link](https://example.com).',
    '',
    '## Section One',
    '',
    '- [x] task done',
    '- [ ] task pending',
    '',
    '## Section Two',
    '',
    '| a | b |',
    '|---|---|',
    '| 1 | 2 |',
    '',
    '```js',
    'const x = 1;',
    '```'
].join('\n');

{
    const w = await loadPage({
        url: "file:///home/user/README.md",
        contentType: "text/plain",
        source: MD_SOURCE,
        scripts: MD_SCRIPTS
    });
    const d = w.document;

    check('renders markdown into the page', d.querySelector('.md-body') !== null);
    check('heading is real HTML, not raw text',
        d.querySelector('.md-body h1')?.textContent === 'Project Title');
    check('bold is rendered', d.querySelector('.md-body strong') !== null);
    check('table is rendered', d.querySelector('.md-body table') !== null);
    check('code block is rendered', d.querySelector('.md-body pre code') !== null);
    check('task list checkboxes are rendered',
        d.querySelectorAll('.md-body input[type="checkbox"]').length === 2);
    check('toolbar is present', d.querySelector('.md-toolbar') !== null);
    check('table of contents is built', d.querySelectorAll('.md-toc .md-toc-item').length >= 2);

    // The old build showed this string instead of a preview - guard against regression.
    check('no "preview requires the editor" placeholder',
        !d.body.textContent.includes('Preview mode requires'));

    check('page is revealed (not left blank)',
        !Array.from(d.querySelectorAll('style')).some(s => s.textContent.includes('visibility:hidden')));

    check('reading time is shown', /\d+ words/.test(d.querySelector('.md-status')?.textContent || ''));
    check('title comes from the first heading', d.title.startsWith('Project Title'));

    // Raw toggle
    d.getElementById; // no-op, keeps intent clear
    const rawBtn = Array.from(d.querySelectorAll('.md-btn')).find(b => b.textContent === 'Raw');
    rawBtn.dispatchEvent(new w.Event('click'));
    check('raw view shows the original source',
        d.querySelector('.md-raw')?.hidden === false && d.querySelector('.md-body').hidden === true);

    const prevBtn = Array.from(d.querySelectorAll('.md-btn')).find(b => b.textContent === 'Preview');
    prevBtn.dispatchEvent(new w.Event('click'));
    check('preview toggles back', d.querySelector('.md-body').hidden === false);

    const editBtn = Array.from(d.querySelectorAll('.md-btn')).find(b => b.textContent === 'Open in editor');
    editBtn.dispatchEvent(new w.Event('click'));
    check('"open in editor" sends the source to the worker',
        w.messages.length === 1 && w.messages[0].action === 'openEditor' &&
        w.messages[0].content.includes('Project Title'));
}

{
    // A .md file carrying hostile HTML must not execute anything.
    const w = await loadPage({
        url: 'file:///home/user/evil.md',
        contentType: 'text/plain',
        source: '# Hi\n\n<script>window.pwned = true;</script>\n<img src=x onerror="window.pwned=true">',
        scripts: MD_SCRIPTS
    });
    check('no script element survives sanitisation',
        w.document.querySelector('.md-body script') === null);
    check('no inline handler survives sanitisation',
        w.document.querySelector('.md-body [onerror]') === null);
    check('nothing executed', w.pwned === undefined);
}

{
    const w = await loadPage({
        url: 'https://example.com/index.html',
        contentType: 'text/html',
        source: 'not markdown',
        scripts: MD_SCRIPTS
    });
    check('leaves ordinary HTML pages completely alone',
        w.document.querySelector('.md-toolbar') === null &&
        w.document.querySelector('pre').textContent === 'not markdown');
}

{
    const w = await loadPage({
        url: 'file:///home/user/README.md',
        contentType: 'text/plain',
        source: MD_SOURCE,
        scripts: MD_SCRIPTS,
        settings: { autoRender: false }
    });
    check('respects the autoRender=off setting',
        w.document.querySelector('.md-toolbar') === null);
}

// -------------------------------------------------------------------- JSON

console.log('\nJSON content script');

{
    const w = await loadPage({
        url: 'https://api.example.com/v1/users',
        contentType: 'application/json',
        source: '{"users":[{"id":1,"name":"Ada"},{"id":2,"name":"Grace"}],"total":2}',
        scripts: JSON_SCRIPTS
    });
    const d = w.document;

    check('takes over a JSON response with no .json extension',
        d.querySelector('.tj-toolbar') !== null);
    check('renders a tree', d.querySelectorAll('.tj-tree .tj-node').length > 0);
    check('shows keys from the document', d.body.textContent.includes('users'));
    check('reports valid', d.querySelector('.tj-status')?.textContent === 'valid');
    check('shows statistics', d.querySelector('.tj-stats')?.textContent.includes('Depth'));
    check('page is revealed',
        !Array.from(d.querySelectorAll('style')).some(s => s.textContent.includes('visibility:hidden')));

    const rawBtn = Array.from(d.querySelectorAll('.tj-btn')).find(b => b.textContent === 'Raw');
    rawBtn.dispatchEvent(new w.Event('click'));
    check('raw view shows original text', d.querySelector('.tj-raw').textContent.includes('"users"'));
}

{
    const w = await loadPage({
        url: 'file:///home/user/broken.json',
        contentType: 'text/plain',
        source: '{\n  "a": 1,\n  "b": ,\n}',
        scripts: JSON_SCRIPTS
    });
    const d = w.document;
    const errText = d.querySelector('.tj-error')?.textContent || '';

    check('invalid JSON shows an error box', d.querySelector('.tj-error') !== null);
    check('error names the line and column', /line 3, column 8/.test(errText), errText);
    // Two .tj-raw panes exist (pretty and raw); assert against the visible one.
    const visibleRaw = Array.from(d.querySelectorAll('.tj-pane'))
        .find((p) => !p.hidden && p.querySelector('.tj-raw'));
    check('invalid JSON still shows the raw text',
        visibleRaw?.textContent.includes('"b"'), visibleRaw?.textContent.slice(0, 40));
    check('invalid JSON reveals the page (not blank)',
        !Array.from(d.querySelectorAll('style')).some(s => s.textContent.includes('visibility:hidden')));
}

{
    const w = await loadPage({
        url: 'https://example.com/page',
        contentType: 'text/html',
        source: '<p>hello</p>',
        scripts: JSON_SCRIPTS
    });
    check('leaves non-JSON pages alone', w.document.querySelector('.tj-toolbar') === null);
}

{
    const w = await loadPage({
        url: 'https://example.com/data.json',
        contentType: 'application/json',
        source: '{"a":1}',
        scripts: JSON_SCRIPTS,
        settings: { autoFormat: false }
    });
    check('respects the autoFormat=off setting',
        w.document.querySelector('.tj-toolbar') === null);
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
