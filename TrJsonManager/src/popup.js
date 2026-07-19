'use strict';

const input = document.getElementById('input');
const status = document.getElementById('status');
const statsOut = document.getElementById('stats');

function setStatus(text, kind) {
    status.textContent = text;
    status.className = 'tj-status' + (kind ? ' is-' + kind : '');
}

function refresh() {
    const text = input.value;
    if (!text.trim()) {
        setStatus('Ready');
        statsOut.textContent = '';
        return;
    }

    const parsed = window.TrJson.parse(text);
    if (!parsed.ok) {
        const e = parsed.error;
        setStatus(e.line ? 'Invalid - line ' + e.line + ', col ' + e.column : 'Invalid JSON', 'err');
        statsOut.textContent = '';
        return;
    }

    setStatus('Valid JSON', 'ok');
    const c = window.TrJson.stats(parsed.value);
    statsOut.textContent = c.objects + ' obj / ' + c.arrays + ' arr / ' + c.keys + ' keys / depth ' + c.depth;
}

function transform(fn) {
    const result = fn(input.value);
    if (!result.ok) {
        refresh();
        return;
    }
    input.value = result.value;
    persist();
    refresh();
}

// Keep whatever the user was working on across popup open/close - the popup
// document is destroyed every time it loses focus.
let saveTimer = null;
function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
        chrome.storage.local.set({ popupDraft: input.value });
    }, 250);
}

document.getElementById('beautify').addEventListener('click', function () {
    transform(function (t) { return window.TrJson.format(t, 2); });
});

document.getElementById('minify').addEventListener('click', function () {
    transform(window.TrJson.minify);
});

document.getElementById('copy').addEventListener('click', function () {
    const btn = document.getElementById('copy');
    navigator.clipboard.writeText(input.value).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
    });
});

document.getElementById('open').addEventListener('click', function () {
    chrome.storage.local.set({ pendingJson: input.value }, function () {
        chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html?pending=1') });
        window.close();
    });
});

input.addEventListener('input', function () {
    persist();
    refresh();
});

chrome.storage.local.get({ popupDraft: '' }, function (data) {
    input.value = data.popupDraft || '';
    refresh();
    input.focus();
});
