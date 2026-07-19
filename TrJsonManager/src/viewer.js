'use strict';

const input = document.getElementById('input');
const tree = document.getElementById('tree');
const errorBox = document.getElementById('error');
const status = document.getElementById('status');
const statsOut = document.getElementById('stats');
const search = document.getElementById('search');
const filePicker = document.getElementById('file');

const WELCOME = JSON.stringify({
    name: 'Techie JSON Manager',
    tip: 'Paste JSON on the left - the tree updates as you type.',
    features: ['beautify', 'minify', 'sort keys', 'validate', 'filter', 'download'],
    nested: { works: true, depth: { is: { unlimited: null } } }
}, null, 2);

let current = null;

function setStatus(text, kind) {
    status.textContent = text;
    status.className = 'tj-status' + (kind ? ' is-' + kind : '');
}

function render() {
    const text = input.value;

    if (!text.trim()) {
        current = null;
        tree.textContent = '';
        errorBox.hidden = true;
        statsOut.textContent = '';
        setStatus('Ready');
        return;
    }

    const parsed = window.TrJson.parse(text);
    if (!parsed.ok) {
        const e = parsed.error;
        current = null;
        errorBox.hidden = false;
        errorBox.textContent = e.line
            ? e.message + '\nLine ' + e.line + ', column ' + e.column
            : e.message;
        setStatus('Invalid JSON', 'err');
        statsOut.textContent = '';
        return;
    }

    current = parsed.value;
    errorBox.hidden = true;
    window.TrJson.renderTree(tree, current, { collapseDepth: 2 });
    if (search.value) window.TrJson.filterTree(tree, search.value);

    const c = window.TrJson.stats(current);
    statsOut.textContent = c.objects + ' objects / ' + c.arrays + ' arrays / ' +
        c.keys + ' keys / ' + c.values + ' values / depth ' + c.depth;
    setStatus('Valid JSON', 'ok');
}

// Re-parsing on every keystroke is wasteful on large documents; settle first.
let renderTimer = null;
input.addEventListener('input', function () {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 180);
});

function replaceWith(text) {
    input.value = text;
    render();
}

document.getElementById('beautify').addEventListener('click', function () {
    const r = window.TrJson.format(input.value, 2);
    if (r.ok) replaceWith(r.value); else render();
});

document.getElementById('minify').addEventListener('click', function () {
    const r = window.TrJson.minify(input.value);
    if (r.ok) replaceWith(r.value); else render();
});

document.getElementById('sort').addEventListener('click', function () {
    if (!current) { render(); return; }
    replaceWith(JSON.stringify(sortKeys(current), null, 2));
});

// Recursively rebuild objects with their keys in alphabetical order.
// Arrays keep their order - element position is meaningful.
function sortKeys(value) {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value === null || typeof value !== 'object') return value;

    const out = {};
    Object.keys(value).sort().forEach(function (k) {
        out[k] = sortKeys(value[k]);
    });
    return out;
}

document.getElementById('copy').addEventListener('click', function () {
    const btn = document.getElementById('copy');
    navigator.clipboard.writeText(input.value).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
    });
});

document.getElementById('download').addEventListener('click', function () {
    const blob = new Blob([input.value], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
});

document.getElementById('clear').addEventListener('click', function () {
    replaceWith('');
    input.focus();
});

document.getElementById('load').addEventListener('click', function () {
    filePicker.click();
});

filePicker.addEventListener('change', function () {
    const file = filePicker.files && filePicker.files[0];
    if (!file) return;
    file.text().then(replaceWith);
    filePicker.value = '';
});

document.getElementById('expand').addEventListener('click', function () {
    window.TrJson.setAllCollapsed(tree, false);
});

document.getElementById('collapse').addEventListener('click', function () {
    window.TrJson.setAllCollapsed(tree, true);
});

let searchTimer = null;
search.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
        if (!current) return;
        const hits = window.TrJson.filterTree(tree, search.value);
        if (search.value) setStatus(hits + ' match' + (hits === 1 ? '' : 'es'), hits ? 'ok' : 'err');
        else setStatus('Valid JSON', 'ok');
    }, 140);
});

// Accept a file dropped anywhere on the page.
document.addEventListener('dragover', function (e) { e.preventDefault(); });
document.addEventListener('drop', function (e) {
    e.preventDefault();
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) file.text().then(replaceWith);
});

// The popup and context menu hand content over through storage.
const params = new URLSearchParams(location.search);
if (params.has('pending')) {
    chrome.storage.local.get({ pendingJson: '' }, function (data) {
        chrome.storage.local.remove('pendingJson');
        replaceWith(data.pendingJson || '');
    });
} else if (params.has('welcome')) {
    replaceWith(WELCOME);
} else {
    render();
}
