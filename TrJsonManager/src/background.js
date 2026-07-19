/*
 * background.js - service worker.
 *
 * MV3 service workers are torn down when idle, so nothing is kept in memory
 * between events; handoff to the viewer goes through chrome.storage.
 */

const MENU_ID = 'tr-json-open-selection';

chrome.runtime.onInstalled.addListener(function (details) {
    chrome.contextMenus.create({
        id: MENU_ID,
        title: 'Open selection in Techie JSON Manager',
        contexts: ['selection']
    });

    // Only greet on a genuine first install, not on every update or reload.
    if (details.reason === 'install') {
        chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html?welcome=1') });
    }
});

chrome.contextMenus.onClicked.addListener(function (info) {
    if (info.menuItemId !== MENU_ID || !info.selectionText) return;

    chrome.storage.local.set({ pendingJson: info.selectionText }, function () {
        chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html?pending=1') });
    });
});
