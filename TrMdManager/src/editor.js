'use strict';

const input = document.getElementById('input');
const preview = document.getElementById('preview');
const previewScroll = document.getElementById('previewScroll');
const split = document.getElementById('split');
const status = document.getElementById('status');
const filePicker = document.getElementById('file');

const WELCOME = [
    '# Techie Mark Down Manager',
    '',
    'Type on the left, see it rendered on the right. Everything runs locally.',
    '',
    '## What works',
    '',
    '- **Bold**, *italic*, `inline code` and [links](https://example.com)',
    '- Tables, task lists and fenced code blocks',
    '- Emoji shortcodes like :rocket: and :tada:',
    '',
    '### Task list',
    '',
    '- [x] Render Markdown in the page itself',
    '- [x] Sync the scroll between panes',
    '- [ ] Add your own notes',
    '',
    '### Table',
    '',
    '| Feature | Status |',
    '| ------- | ------ |',
    '| Preview | Works |',
    '| Export  | Works |',
    '',
    '```js',
    'console.log("fenced code blocks too");',
    '```',
    '',
    '> Blockquotes render as you would expect.'
].join('\n');

let syncScroll = true;

function render() {
    window.TrMarkdown.renderInto(preview, input.value);

    const words = input.value.trim() ? input.value.trim().split(/\s+/).length : 0;
    status.textContent = words.toLocaleString() + ' words · ' + input.value.length.toLocaleString() + ' chars';
}

let renderTimer = null;
input.addEventListener('input', function () {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(function () {
        render();
        persist();
    }, 160);
});

// Keep drafts across tab closes.
let saveTimer = null;
function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
        chrome.storage.local.set({ editorDraft: input.value });
    }, 300);
}

/*
 * Proportional scroll sync. Mapping source lines to rendered blocks exactly
 * would need position tracking through marked; matching scroll percentage is
 * approximate but predictable, and good enough for reading along.
 */
let syncing = false;
function linkScroll(from, to) {
    from.addEventListener('scroll', function () {
        if (!syncScroll || syncing) return;
        const fromRange = from.scrollHeight - from.clientHeight;
        const toRange = to.scrollHeight - to.clientHeight;
        if (fromRange <= 0 || toRange <= 0) return;

        syncing = true;
        to.scrollTop = (from.scrollTop / fromRange) * toRange;
        // Released on the next frame so the echoed scroll event is ignored.
        requestAnimationFrame(function () { syncing = false; });
    });
}

linkScroll(input, previewScroll);
linkScroll(previewScroll, input);

function setMode(mode) {
    split.classList.toggle('mode-edit', mode === 'edit');
    split.classList.toggle('mode-preview', mode === 'preview');
    document.getElementById('viewSplit').setAttribute('aria-pressed', String(mode === 'split'));
    document.getElementById('viewEdit').setAttribute('aria-pressed', String(mode === 'edit'));
    document.getElementById('viewPreview').setAttribute('aria-pressed', String(mode === 'preview'));
    chrome.storage.sync.set({ editorMode: mode });
}

document.getElementById('viewSplit').addEventListener('click', function () { setMode('split'); });
document.getElementById('viewEdit').addEventListener('click', function () { setMode('edit'); });
document.getElementById('viewPreview').addEventListener('click', function () { setMode('preview'); });

const syncBtn = document.getElementById('sync');
function applySync() {
    syncBtn.setAttribute('aria-pressed', String(syncScroll));
    chrome.storage.sync.set({ syncScroll: syncScroll });
}
syncBtn.addEventListener('click', function () {
    syncScroll = !syncScroll;
    applySync();
});

document.getElementById('copy').addEventListener('click', function () {
    const btn = document.getElementById('copy');
    navigator.clipboard.writeText(input.value).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
    });
});

document.getElementById('copyHtml').addEventListener('click', function () {
    const btn = document.getElementById('copyHtml');
    navigator.clipboard.writeText(window.TrMarkdown.toHtml(input.value)).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy HTML'; }, 1400);
    });
});

document.getElementById('download').addEventListener('click', function () {
    const blob = new Blob([input.value], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filenameFor(input.value);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
});

function filenameFor(text) {
    const heading = text.match(/^\s*#\s+(.+)$/m);
    return (heading ? window.TrMarkdown.slugify(heading[1]) : 'document') + '.md';
}

document.getElementById('print').addEventListener('click', function () {
    setMode('preview');
    setTimeout(function () { window.print(); }, 100);
});

document.getElementById('load').addEventListener('click', function () { filePicker.click(); });

filePicker.addEventListener('change', function () {
    const file = filePicker.files && filePicker.files[0];
    if (!file) return;
    file.text().then(function (text) {
        input.value = text;
        render();
        persist();
    });
    filePicker.value = '';
});

document.addEventListener('dragover', function (e) { e.preventDefault(); });
document.addEventListener('drop', function (e) {
    e.preventDefault();
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    file.text().then(function (text) {
        input.value = text;
        render();
        persist();
    });
});

// ---- startup ----

const params = new URLSearchParams(location.search);

chrome.storage.sync.get({ editorMode: 'split', syncScroll: true }, function (settings) {
    syncScroll = settings.syncScroll;
    applySync();
    setMode(settings.editorMode);
});

if (params.has('pending')) {
    chrome.storage.local.get({ pendingMarkdown: '' }, function (data) {
        chrome.storage.local.remove('pendingMarkdown');
        input.value = data.pendingMarkdown || '';
        render();
    });
} else if (params.has('welcome')) {
    input.value = WELCOME;
    render();
} else {
    chrome.storage.local.get({ editorDraft: '' }, function (data) {
        input.value = data.editorDraft || '';
        render();
    });
}
