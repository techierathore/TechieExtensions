// MarkdownHandler.js - Content script: renders a .md / .markdown page in place.
// The page keeps its own address, so relative links to other files and pictures work, and Back works.
// Parsing: marked (GitHub-flavoured: tables, task lists, nested lists, strikethrough, autolinks),
// cleaned by DOMPurify before it is shown. Both are bundled in lib/; nothing is fetched from the web.

(function () {
    'use strict';

    if (window.__trMdRendered) return;
    window.__trMdRendered = true;

    function isMarkdownFile() {
        const path = decodeURIComponent(location.pathname).toLowerCase();
        const type = document.contentType || '';
        return path.endsWith('.md') || path.endsWith('.markdown') ||
               type === 'text/markdown' || type === 'text/x-markdown';
    }

    // Only a raw text page is rendered: GitHub's own page for a .md file, for example, is left alone.
    function rawText() {
        const body = document.body;
        if (!body) return null;
        const pre = body.querySelector(':scope > pre');
        if (pre && body.children.length <= 2) return pre.textContent;
        if (body.children.length === 0) return body.textContent;
        return null;
    }

    function fileName() {
        const name = decodeURIComponent(location.pathname.split('/').pop() || 'Untitled.md');
        return name || 'Untitled.md';
    }

    function slug(text, used) {
        let s = text.toLowerCase().trim()
            .replace(/<[^>]+>/g, '')
            .replace(/[^\p{L}\p{N}\s-]/gu, '')
            .replace(/\s+/g, '-');
        let out = s, n = 1;
        while (used.has(out)) out = `${s}-${n++}`;
        used.add(out);
        return out;
    }

    function render(markdown) {
        marked.setOptions({ gfm: true, breaks: false });
        // "- [ ] 1. text": keep the number as text beside the box, not as a list of its own
        const source = markdown.replace(/^(\s*[-*+] \[[ xX]\] )(\d+)\. /gm, '$1$2\\. ');
        const html = DOMPurify.sanitize(marked.parse(source), { ADD_ATTR: ['target'] });
        const title = fileName();

        document.documentElement.innerHTML = `
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title></title>
  <link rel="stylesheet" href="${chrome.runtime.getURL('content/reader.css')}">
</head>
<body>
  <div class="tr-toolbar">
    <span class="tr-file"></span>
    <button id="trToc" title="Headings of this file">Contents</button>
    <button id="trRaw" title="Show the Markdown text">Raw</button>
    <button id="trEdit" title="Open in the editor">Edit</button>
    <button id="trFeedback" title="Tell us what to improve">Feedback</button>
  </div>
  <nav id="trTocPanel" class="tr-toc" hidden></nav>
  <main id="trContent" class="markdown-body"></main>
</body>`;
        document.title = title;
        document.querySelector('.tr-file').textContent = title;
        const content = document.getElementById('trContent');
        content.innerHTML = html;

        // Heading anchors and the contents list
        const used = new Set();
        const toc = document.getElementById('trTocPanel');
        content.querySelectorAll('h1, h2, h3, h4').forEach(h => {
            h.id = slug(h.textContent, used);
            const a = document.createElement('a');
            a.href = '#' + h.id;
            a.textContent = h.textContent;
            a.className = 'tr-toc-' + h.tagName.toLowerCase();
            toc.appendChild(a);
        });

        // Task boxes are for reading only
        content.querySelectorAll('input[type=checkbox]').forEach(c => { c.disabled = true; });

        // Every link opens in a new tab (other files and other sites); only jumps within this page stay here
        content.querySelectorAll('a[href]').forEach(a => {
            if (a.getAttribute('href').startsWith('#')) return;
            a.target = '_blank';
            a.rel = 'noopener';
        });

        // A Copy button on every code block (prompts, commands, code)
        function addCopyButtons() {
            content.querySelectorAll('pre').forEach(pre => {
                if (pre.parentElement.classList.contains('tr-code')) return;
                const wrap = document.createElement('div');
                wrap.className = 'tr-code';
                pre.replaceWith(wrap);
                wrap.appendChild(pre);
                const btn = document.createElement('button');
                btn.className = 'tr-copy';
                btn.type = 'button';
                btn.textContent = 'Copy';
                btn.title = 'Copy this block';
                btn.addEventListener('click', async () => {
                    const text = (pre.querySelector('code') || pre).textContent.replace(/\n$/, '');
                    let ok = true;
                    try {
                        await navigator.clipboard.writeText(text);
                    } catch (_) {
                        // file:// pages may refuse the clipboard API; fall back to a selection copy
                        const area = document.createElement('textarea');
                        area.value = text;
                        area.style.position = 'fixed';
                        area.style.opacity = '0';
                        document.body.appendChild(area);
                        area.select();
                        ok = document.execCommand('copy');
                        area.remove();
                    }
                    btn.textContent = ok ? 'Copied' : 'Copy failed';
                    btn.classList.toggle('done', ok);
                    setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1500);
                });
                wrap.appendChild(btn);
            });
        }
        addCopyButtons();

        let raw = false;
        document.getElementById('trRaw').addEventListener('click', e => {
            raw = !raw;
            if (raw) {
                content.classList.add('tr-raw');
                content.textContent = markdown;
            } else {
                content.classList.remove('tr-raw');
                content.innerHTML = html;
                content.querySelectorAll('h1, h2, h3, h4').forEach((h, i) => { h.id = toc.children[i] ? toc.children[i].hash.slice(1) : ''; });
                content.querySelectorAll('input[type=checkbox]').forEach(c => { c.disabled = true; });
                content.querySelectorAll('a[href]').forEach(a => {
                    if (a.getAttribute('href').startsWith('#')) return;
                    a.target = '_blank';
                    a.rel = 'noopener';
                });
                addCopyButtons();
            }
            e.target.textContent = raw ? 'Formatted' : 'Raw';
            e.target.classList.toggle('active', raw);
        });

        document.getElementById('trToc').addEventListener('click', e => {
            toc.hidden = !toc.hidden;
            e.target.classList.toggle('active', !toc.hidden);
        });
        toc.addEventListener('click', e => { if (e.target.tagName === 'A' && window.innerWidth < 1100) toc.hidden = true; });

        document.getElementById('trEdit').addEventListener('click', () => {
            chrome.runtime.sendMessage({
                action: 'openEditor',
                content: markdown,
                sourceUrl: location.href,
                fileName: title
            });
        });

        document.getElementById('trFeedback').addEventListener('click', () => {
            window.open('https://forms.gle/gctmvQ4bYv72PHRA9', '_blank', 'noopener');
        });

        if (location.hash) {
            const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
            if (target) target.scrollIntoView();
        }
    }

    function start() {
        if (!isMarkdownFile()) return;
        const text = rawText();
        if (text === null) return;
        try {
            render(text);
        } catch (err) {
            console.error('Techie Mark Down Manager could not render this file:', err);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
