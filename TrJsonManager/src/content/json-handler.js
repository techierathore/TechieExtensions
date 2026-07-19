/*
 * json-handler.js - takes over a JSON document and renders a viewer in place.
 *
 * Runs on every page (run_at: document_start) but bails within a few
 * microseconds unless the document really is JSON, so the cost on normal
 * browsing is a content-type string compare.
 */
(function () {
    'use strict';

    const JSON_TYPES = [
        'application/json',
        'text/json',
        'application/manifest+json',
        'application/ld+json'
    ];

    // Documents above this size skip the tree view by default - building
    // hundreds of thousands of DOM nodes would lock the tab.
    const LARGE_DOCUMENT_BYTES = 2 * 1024 * 1024;

    function looksLikeJson() {
        const type = (document.contentType || '').toLowerCase();
        if (JSON_TYPES.indexOf(type) !== -1) return true;
        if (/\+json$/.test(type)) return true;

        // file:// URLs report text/plain, so fall back to the extension.
        return /\.json(\?|#|$)/i.test(location.pathname + location.search);
    }

    if (!looksLikeJson()) return;

    // The browser paints its own plain-text view before we can replace it.
    // Hide it up front and reveal our UI once it's built.
    const hider = document.createElement('style');
    hider.textContent = 'html{visibility:hidden!important}';
    (document.head || document.documentElement).appendChild(hider);

    let revealed = false;
    function reveal() {
        if (revealed) return;
        revealed = true;
        if (hider.parentNode) hider.parentNode.removeChild(hider);
    }

    // If anything below throws, make sure the user still sees their document
    // rather than a permanently blank page.
    window.addEventListener('error', reveal);
    setTimeout(reveal, 5000);

    function readRawText() {
        // Chrome/Brave/Edge wrap plain text bodies in a single <pre>.
        const pre = document.body && document.body.querySelector('pre');
        if (pre && pre.textContent) return pre.textContent;
        return (document.body && document.body.textContent) || '';
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function button(label, title) {
        const b = el('button', 'tj-btn', label);
        b.type = 'button';
        if (title) b.title = title;
        return b;
    }

    function flash(btn, label) {
        const original = btn.textContent;
        btn.textContent = label;
        setTimeout(function () { btn.textContent = original; }, 1400);
    }

    function build(raw) {
        const parsed = window.TrJson.parse(raw);
        const bytes = new Blob([raw]).size;
        const isLarge = bytes > LARGE_DOCUMENT_BYTES;

        document.body.textContent = '';
        document.body.className = 'tj-body';

        // ---- toolbar ----
        const bar = el('div', 'tj-toolbar');
        bar.appendChild(el('span', 'tj-brand', 'JSON'));

        const btnPretty = button('Pretty');
        const btnRaw = button('Raw');
        const btnTree = button('Tree');
        bar.appendChild(btnPretty);
        bar.appendChild(btnRaw);
        bar.appendChild(btnTree);

        const btnExpand = button('Expand all');
        const btnCollapse = button('Collapse all');
        bar.appendChild(btnExpand);
        bar.appendChild(btnCollapse);

        const search = document.createElement('input');
        search.className = 'tj-search';
        search.type = 'search';
        search.placeholder = 'Filter keys and values';
        bar.appendChild(search);

        bar.appendChild(el('span', 'tj-spacer'));

        const btnCopy = button('Copy');
        const btnDownload = button('Download');
        bar.appendChild(btnCopy);
        bar.appendChild(btnDownload);

        const status = el('span', 'tj-status');
        bar.appendChild(status);
        document.body.appendChild(bar);

        // ---- panes ----
        const paneTree = el('div', 'tj-pane');
        const treeHost = el('div', 'tj-tree');
        paneTree.appendChild(treeHost);

        const panePretty = el('div', 'tj-pane');
        const prettyHost = el('pre', 'tj-raw');
        panePretty.appendChild(prettyHost);

        const paneRaw = el('div', 'tj-pane');
        const rawHost = el('pre', 'tj-raw', raw);
        paneRaw.appendChild(rawHost);

        document.body.appendChild(paneTree);
        document.body.appendChild(panePretty);
        document.body.appendChild(paneRaw);

        if (!parsed.ok) {
            const e = parsed.error;
            const where = e.line ? ' (line ' + e.line + ', column ' + e.column + ')' : '';
            const box = el('div', 'tj-error', 'Invalid JSON: ' + e.message + where);
            document.body.insertBefore(box, paneTree);
            status.textContent = 'invalid';
            status.className = 'tj-status is-err';

            // Nothing to pretty-print or walk - show the raw text only.
            [btnPretty, btnTree, btnExpand, btnCollapse, search, btnDownload].forEach(function (c) {
                c.disabled = true;
            });
            show('raw');
            reveal();
            return;
        }

        prettyHost.textContent = JSON.stringify(parsed.value, null, 2);

        const counts = window.TrJson.stats(parsed.value);
        const stats = el('div', 'tj-stats');
        [
            ['Objects', counts.objects],
            ['Arrays', counts.arrays],
            ['Keys', counts.keys],
            ['Values', counts.values],
            ['Depth', counts.depth],
            ['Size', formatBytes(bytes)]
        ].forEach(function (pair) {
            const item = el('span');
            item.appendChild(document.createTextNode(pair[0] + ' '));
            item.appendChild(el('b', null, String(pair[1])));
            stats.appendChild(item);
        });
        document.body.appendChild(stats);

        status.textContent = 'valid';
        status.className = 'tj-status is-ok';

        let treeBuilt = false;
        function ensureTree() {
            if (treeBuilt) return;
            window.TrJson.renderTree(treeHost, parsed.value, { collapseDepth: 2 });
            treeBuilt = true;
        }

        function show(which) {
            paneTree.hidden = which !== 'tree';
            panePretty.hidden = which !== 'pretty';
            paneRaw.hidden = which !== 'raw';

            btnTree.setAttribute('aria-pressed', String(which === 'tree'));
            btnPretty.setAttribute('aria-pressed', String(which === 'pretty'));
            btnRaw.setAttribute('aria-pressed', String(which === 'raw'));

            const treeOnly = which === 'tree';
            btnExpand.disabled = !treeOnly;
            btnCollapse.disabled = !treeOnly;
            search.disabled = !treeOnly;

            if (treeOnly) ensureTree();
        }

        btnTree.addEventListener('click', function () { show('tree'); });
        btnPretty.addEventListener('click', function () { show('pretty'); });
        btnRaw.addEventListener('click', function () { show('raw'); });

        btnExpand.addEventListener('click', function () {
            ensureTree();
            window.TrJson.setAllCollapsed(treeHost, false);
        });
        btnCollapse.addEventListener('click', function () {
            ensureTree();
            window.TrJson.setAllCollapsed(treeHost, true);
        });

        let searchTimer = null;
        search.addEventListener('input', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(function () {
                ensureTree();
                const hits = window.TrJson.filterTree(treeHost, search.value);
                status.textContent = search.value ? hits + ' match' + (hits === 1 ? '' : 'es') : 'valid';
                status.className = 'tj-status' + (search.value && !hits ? ' is-err' : ' is-ok');
            }, 120);
        });

        btnCopy.addEventListener('click', function () {
            const text = paneRaw.hidden ? prettyHost.textContent : raw;
            navigator.clipboard.writeText(text).then(
                function () { flash(btnCopy, 'Copied'); },
                function () { flash(btnCopy, 'Failed'); }
            );
        });

        btnDownload.addEventListener('click', function () {
            const blob = new Blob([prettyHost.textContent], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filenameFromUrl();
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        });

        // Large documents open on the pretty view; the tree is built lazily
        // only if the user actually asks for it.
        show(isLarge ? 'pretty' : 'tree');
        if (isLarge) {
            status.textContent = 'large file - tree on demand';
            status.className = 'tj-status';
        }
        reveal();
    }

    function formatBytes(n) {
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
        return (n / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function filenameFromUrl() {
        const base = location.pathname.split('/').pop() || 'data';
        return /\.json$/i.test(base) ? base : base + '.json';
    }

    function start() {
        try {
            const raw = readRawText();
            if (!raw.trim()) { reveal(); return; }
            build(raw);
        } catch (err) {
            console.error('[Techie JSON Manager]', err);
            reveal();
        }
    }

    // Settings let a user turn the automatic takeover off entirely.
    chrome.storage.sync.get({ autoFormat: true }, function (settings) {
        if (chrome.runtime.lastError || !settings.autoFormat) {
            reveal();
            return;
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', start);
        } else {
            start();
        }
    });
})();
