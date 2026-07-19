/*
 * md-handler.js - renders a Markdown document in place.
 *
 * The previous Blazor build could not do this: the renderer lived in the
 * WASM app, which a content script cannot reach, so the "preview" button
 * showed an apology and the raw text. marked runs directly here instead.
 */
(function () {
    'use strict';

    function looksLikeMarkdown() {
        const type = (document.contentType || '').toLowerCase();
        if (type === 'text/markdown' || type === 'text/x-markdown') return true;

        // Servers and file:// usually report text/plain, so trust the extension.
        if (type !== 'text/plain' && type !== '') return false;
        return /\.(md|markdown|mdown|mkd)(\?|#|$)/i.test(location.pathname + location.search);
    }

    if (!looksLikeMarkdown()) return;

    const hider = document.createElement('style');
    hider.textContent = 'html{visibility:hidden!important}';
    (document.head || document.documentElement).appendChild(hider);

    let revealed = false;
    function reveal() {
        if (revealed) return;
        revealed = true;
        if (hider.parentNode) hider.parentNode.removeChild(hider);
    }
    window.addEventListener('error', reveal);
    setTimeout(reveal, 5000);

    function readSource() {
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

    function button(label) {
        const b = el('button', 'md-btn', label);
        b.type = 'button';
        return b;
    }

    function build(source) {
        document.title = documentTitle(source);
        document.body.textContent = '';
        document.body.className = 'md-page';

        const bar = el('div', 'md-toolbar');
        bar.appendChild(el('span', 'md-brand', 'Markdown'));

        const btnPreview = button('Preview');
        const btnRaw = button('Raw');
        const btnToc = button('Contents');
        const btnCopy = button('Copy source');
        const btnEdit = button('Open in editor');
        const btnPrint = button('Print');

        [btnPreview, btnRaw, btnToc, btnCopy, btnEdit, btnPrint].forEach(function (b) {
            bar.appendChild(b);
        });
        bar.appendChild(el('span', 'md-spacer'));

        const status = el('span', 'md-status');
        bar.appendChild(status);
        document.body.appendChild(bar);

        const layout = el('div', 'md-layout');
        const toc = el('nav', 'md-toc');
        const scroller = el('div', 'md-scroll');
        const article = el('article', 'md-body');
        const rawView = el('pre', 'md-raw', source);
        rawView.hidden = true;

        scroller.appendChild(article);
        scroller.appendChild(rawView);
        layout.appendChild(toc);
        layout.appendChild(scroller);
        document.body.appendChild(layout);

        const headings = window.TrMarkdown.renderInto(article, source);
        const hasToc = window.TrMarkdown.buildToc(toc, headings);

        let tocOpen = hasToc;
        function applyToc() {
            layout.classList.toggle('has-toc', tocOpen);
            btnToc.setAttribute('aria-pressed', String(tocOpen));
        }
        btnToc.disabled = !hasToc;
        applyToc();

        const words = source.trim() ? source.trim().split(/\s+/).length : 0;
        status.textContent = words.toLocaleString() + ' words · ~' +
            Math.max(1, Math.round(words / 220)) + ' min read';

        function show(which) {
            const preview = which === 'preview';
            article.hidden = !preview;
            rawView.hidden = preview;
            btnPreview.setAttribute('aria-pressed', String(preview));
            btnRaw.setAttribute('aria-pressed', String(!preview));
            btnToc.disabled = !hasToc || !preview;
            if (!preview) {
                layout.classList.remove('has-toc');
            } else {
                applyToc();
            }
        }

        btnPreview.addEventListener('click', function () { show('preview'); });
        btnRaw.addEventListener('click', function () { show('raw'); });
        btnToc.addEventListener('click', function () { tocOpen = !tocOpen; applyToc(); });
        btnPrint.addEventListener('click', function () { window.print(); });

        btnCopy.addEventListener('click', function () {
            navigator.clipboard.writeText(source).then(function () {
                btnCopy.textContent = 'Copied';
                setTimeout(function () { btnCopy.textContent = 'Copy source'; }, 1400);
            });
        });

        btnEdit.addEventListener('click', function () {
            chrome.runtime.sendMessage({ action: 'openEditor', content: source }, function () {
                if (chrome.runtime.lastError) {
                    console.error('[Techie Markdown Manager]', chrome.runtime.lastError.message);
                }
            });
        });

        show('preview');
        reveal();
    }

    // Prefer the document's first H1 over the raw filename for the tab title.
    function documentTitle(source) {
        const match = source.match(/^\s*#\s+(.+)$/m);
        const name = decodeURIComponent(location.pathname.split('/').pop() || 'Markdown');
        return (match ? match[1].trim() : name) + ' - Markdown';
    }

    function start() {
        try {
            const source = readSource();
            if (!source.trim()) { reveal(); return; }
            build(source);
        } catch (err) {
            console.error('[Techie Markdown Manager]', err);
            reveal();
        }
    }

    chrome.storage.sync.get({ autoRender: true }, function (settings) {
        if (chrome.runtime.lastError || !settings.autoRender) {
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
