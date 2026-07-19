'use strict';

const fields = ['autoRender', 'syncScroll'];
const saved = document.getElementById('saved');

chrome.storage.sync.get({ autoRender: true, syncScroll: true }, function (settings) {
    fields.forEach(function (name) {
        document.getElementById(name).checked = settings[name];
    });
});

fields.forEach(function (name) {
    document.getElementById(name).addEventListener('change', function (e) {
        const patch = {};
        patch[name] = e.target.checked;
        chrome.storage.sync.set(patch, function () {
            saved.textContent = 'Saved';
            setTimeout(function () { saved.textContent = ''; }, 1600);
        });
    });
});
