'use strict';

const autoFormat = document.getElementById('autoFormat');
const saved = document.getElementById('saved');

chrome.storage.sync.get({ autoFormat: true }, function (settings) {
    autoFormat.checked = settings.autoFormat;
});

autoFormat.addEventListener('change', function () {
    chrome.storage.sync.set({ autoFormat: autoFormat.checked }, function () {
        saved.textContent = 'Saved';
        setTimeout(function () { saved.textContent = ''; }, 1600);
    });
});
