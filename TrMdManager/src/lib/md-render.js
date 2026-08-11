/*
 * md-render.js - one place that turns Markdown text into safe HTML.
 *
 * marked does the parsing; DOMPurify sanitises the result. Markdown legally
 * contains raw HTML, so a .md file can carry <script> or <img onerror=...>.
 * Every render path in this extension goes through here - never hand
 * marked's output straight to innerHTML.
 */
(function (global) {
    'use strict';

    const EMOJI = {
        smile: '😄', grinning: '😀', joy: '😂', wink: '😉', heart: '❤️',
        thumbsup: '👍', '+1': '👍', thumbsdown: '👎', '-1': '👎',
        tada: '🎉', rocket: '🚀', fire: '🔥', star: '⭐', sparkles: '✨',
        warning: '⚠️', bulb: '💡', bug: '🐛', wrench: '🔧', hammer: '🔨',
        book: '📖', memo: '📝', pushpin: '📌', package: '📦', lock: '🔒',
        white_check_mark: '✅', heavy_check_mark: '✔️', x: '❌',
        eyes: '👀', zap: '⚡', clock: '🕐', point_right: '👉',
        construction: '🚧', boom: '💥',100: '💯', ok_hand: '👌'
    };

    function replaceEmoji(text) {
        return text.replace(/:([a-z0-9_+-]+):/gi, function (whole, name) {
            const hit = EMOJI[name.toLowerCase()];
            return hit || whole;
        });
    }

    function slugify(text) {
        return String(text)
            .toLowerCase()
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/\s+/g, '-') || 'section';
    }

    function configure() {
        global.marked.setOptions({
            gfm: true,
            breaks: false,
            headerIds: false,
            mangle: false
        });
    }

    let configured = false;

    /* Returns sanitised HTML for the given markdown source. */
    function toHtml(markdown) {
        if (!configured) { configure(); configured = true; }

        const raw = global.marked.parse(replaceEmoji(String(markdown || '')));

        return global.DOMPurify.sanitize(raw, {
            USE_PROFILES: { html: true },
            // Task-list checkboxes and heading anchors need these through.
            ADD_ATTR: ['checked', 'disabled', 'type', 'id', 'align', 'target', 'rel'],
            FORBID_TAGS: ['style', 'form', 'input:not([type=checkbox])'],
            FORBID_ATTR: ['style']
        });
    }

    /*
     * Render into a host element and post-process:
     *  - stable ids on headings so the table of contents can link to them
     *  - external links open in a new tab without leaking the referrer
     */
    function renderInto(host, markdown) {
        host.innerHTML = toHtml(markdown);

        const used = Object.create(null);
        const headings = host.querySelectorAll('h1, h2, h3, h4, h5, h6');
        for (let i = 0; i < headings.length; i++) {
            const base = slugify(headings[i].textContent);
            used[base] = (used[base] || 0) + 1;
            headings[i].id = used[base] > 1 ? base + '-' + used[base] : base;
        }

        // Wrap tables so a genuinely oversized one scrolls inside its own box
        // instead of forcing a scrollbar (or overflow) on the whole document.
        const tables = host.querySelectorAll('table');
        for (let i = 0; i < tables.length; i++) {
            const table = tables[i];
            const parent = table.parentNode;
            if (!parent || (parent.classList && parent.classList.contains('md-table-wrap'))) continue;
            const wrap = document.createElement('div');
            wrap.className = 'md-table-wrap';
            parent.insertBefore(wrap, table);
            wrap.appendChild(table);
        }

        const links = host.querySelectorAll('a[href]');
        for (let i = 0; i < links.length; i++) {
            const href = links[i].getAttribute('href') || '';
            if (/^https?:/i.test(href)) {
                links[i].target = '_blank';
                links[i].rel = 'noopener noreferrer';
            }
        }

        return headings;
    }

    /* Build a nested-looking table of contents from the rendered headings. */
    function buildToc(host, headings) {
        host.textContent = '';
        if (!headings || headings.length < 2) return false;

        for (let i = 0; i < headings.length; i++) {
            const h = headings[i];
            const level = parseInt(h.tagName.slice(1), 10);
            if (level > 3) continue;

            const link = document.createElement('a');
            link.href = '#' + h.id;
            link.textContent = h.textContent;
            link.className = 'md-toc-item md-toc-l' + level;
            host.appendChild(link);
        }
        return host.childElementCount > 0;
    }

    global.TrMarkdown = {
        toHtml: toHtml,
        renderInto: renderInto,
        buildToc: buildToc,
        slugify: slugify
    };
})(typeof window !== 'undefined' ? window : self);
