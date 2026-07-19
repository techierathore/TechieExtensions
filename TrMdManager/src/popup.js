'use strict';

const input = document.getElementById('input');
const previewWrap = document.getElementById('previewWrap');
const previewBody = document.getElementById('previewBody');
const status = document.getElementById('status');

function updateStatus() {
    const words = input.value.trim() ? input.value.trim().split(/\s+/).length : 0;
    status.textContent = words.toLocaleString() + ' words';
}

function show(mode) {
    const writing = mode === 'write';
    input.hidden = !writing;
    previewWrap.hidden = writing;
    document.getElementById('write').setAttribute('aria-pressed', String(writing));
    document.getElementById('preview').setAttribute('aria-pressed', String(!writing));
    if (!writing) window.TrMarkdown.renderInto(previewBody, input.value);
}

document.getElementById('write').addEventListener('click', function () { show('write'); });
document.getElementById('preview').addEventListener('click', function () { show('preview'); });

let saveTimer = null;
input.addEventListener('input', function () {
    updateStatus();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
        chrome.storage.local.set({ popupDraft: input.value });
    }, 250);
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

document.getElementById('open').addEventListener('click', function () {
    chrome.storage.local.set({ pendingMarkdown: input.value }, function () {
        chrome.tabs.create({ url: chrome.runtime.getURL('editor.html?pending=1') });
        window.close();
    });
});

chrome.storage.local.get({ popupDraft: '' }, function (data) {
    input.value = data.popupDraft || '';
    updateStatus();
    show('write');
    input.focus();
});
