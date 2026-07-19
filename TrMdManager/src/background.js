/*
 * background.js - service worker.
 *
 * Content is handed to the editor through chrome.storage rather than kept in
 * a module variable: MV3 workers are unloaded when idle and any in-memory
 * state disappears with them.
 */

const MENU_ID = 'tr-md-open-selection';

chrome.runtime.onInstalled.addListener(function (details) {
    chrome.contextMenus.create({
        id: MENU_ID,
        title: 'Open selection in Techie Markdown Manager',
        contexts: ['selection']
    });

    if (details.reason === 'install') {
        chrome.tabs.create({ url: chrome.runtime.getURL('editor.html?welcome=1') });
    }
});

chrome.contextMenus.onClicked.addListener(function (info) {
    if (info.menuItemId !== MENU_ID || !info.selectionText) return;
    openEditorWith(info.selectionText);
});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || message.action !== 'openEditor') return false;

    openEditorWith(message.content || '', function () {
        sendResponse({ ok: true });
    });

    // Keep the message channel open for the async storage write.
    return true;
});

function openEditorWith(content, done) {
    chrome.storage.local.set({ pendingMarkdown: content }, function () {
        chrome.tabs.create({ url: chrome.runtime.getURL('editor.html?pending=1') }, function () {
            if (done) done();
        });
    });
}
