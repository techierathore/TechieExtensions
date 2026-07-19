/*
 * json-engine.js - parsing, formatting, stats and DOM tree rendering.
 * Classic script (no modules) so it can be reused verbatim by content
 * scripts, the popup and the full viewer page.
 */
(function (global) {
    'use strict';

    /*
     * Scan the text as JSON and return the offset of the first syntax error.
     *
     * V8 only sometimes includes a position in its SyntaxError message - the
     * other shape is `Unexpected token 'x', "..." is not valid JSON`, which
     * carries no offset at all. Rather than guess from the message, re-scan
     * and find the offending byte exactly. Returns null if the scan somehow
     * finds nothing wrong (it only runs after JSON.parse has already failed).
     */
    function locateError(text) {
        const n = text.length;
        let i = 0;
        let failedAt = -1;

        function fail() {
            failedAt = i;
            throw 0; // unwinds to the caller; the offset is what matters
        }

        function ws() {
            while (i < n) {
                const c = text.charCodeAt(i);
                if (c === 32 || c === 9 || c === 10 || c === 13) i++;
                else break;
            }
        }

        function expect(ch) {
            if (text[i] !== ch) fail();
            i++;
        }

        function string() {
            expect('"');
            while (i < n) {
                const c = text[i];
                if (c === '"') { i++; return; }
                if (c === '\\') {
                    i++;
                    if (i >= n) fail();
                    if ('"\\/bfnrt'.indexOf(text[i]) !== -1) {
                        i++;
                    } else if (text[i] === 'u') {
                        i++;
                        for (let k = 0; k < 4; k++) {
                            if (!/[0-9a-fA-F]/.test(text[i] || '')) fail();
                            i++;
                        }
                    } else {
                        fail();
                    }
                    continue;
                }
                // Raw control characters are not legal inside JSON strings.
                if (text.charCodeAt(i) < 0x20) fail();
                i++;
            }
            fail(); // ran off the end: unterminated string
        }

        function number() {
            const start = i;
            if (text[i] === '-') i++;
            if (text[i] === '0') {
                i++;
            } else if (/[1-9]/.test(text[i] || '')) {
                while (/[0-9]/.test(text[i] || '')) i++;
            } else {
                fail();
            }
            if (text[i] === '.') {
                i++;
                if (!/[0-9]/.test(text[i] || '')) fail();
                while (/[0-9]/.test(text[i] || '')) i++;
            }
            if (text[i] === 'e' || text[i] === 'E') {
                i++;
                if (text[i] === '+' || text[i] === '-') i++;
                if (!/[0-9]/.test(text[i] || '')) fail();
                while (/[0-9]/.test(text[i] || '')) i++;
            }
            if (i === start) fail();
        }

        function literal(word) {
            if (text.substr(i, word.length) !== word) fail();
            i += word.length;
        }

        function array() {
            expect('[');
            ws();
            if (text[i] === ']') { i++; return; }
            for (;;) {
                value();
                ws();
                if (text[i] === ',') { i++; ws(); continue; }
                if (text[i] === ']') { i++; return; }
                fail();
            }
        }

        function object() {
            expect('{');
            ws();
            if (text[i] === '}') { i++; return; }
            for (;;) {
                ws();
                if (text[i] !== '"') fail();
                string();
                ws();
                expect(':');
                value();
                ws();
                if (text[i] === ',') { i++; ws(); continue; }
                if (text[i] === '}') { i++; return; }
                fail();
            }
        }

        function value() {
            ws();
            if (i >= n) fail();
            const c = text[i];
            if (c === '{') return object();
            if (c === '[') return array();
            if (c === '"') return string();
            if (c === '-' || (c >= '0' && c <= '9')) return number();
            if (c === 't') return literal('true');
            if (c === 'f') return literal('false');
            if (c === 'n') return literal('null');
            fail();
        }

        try {
            value();
            ws();
            if (i < n) failedAt = i; // trailing junk after a complete value
        } catch (e) {
            // failedAt was set by fail()
        }

        return failedAt >= 0 ? Math.min(failedAt, n) : null;
    }

    function lineColumn(text, index) {
        const before = text.slice(0, index);
        const lines = before.split('\n');
        return { line: lines.length, column: lines[lines.length - 1].length + 1 };
    }

    // Turn the browser's terse SyntaxError into a line/column we can point at.
    function describeError(text, err) {
        const message = String(err && err.message ? err.message : err);

        // Firefox states line and column outright.
        const lineMatch = message.match(/line (\d+) column (\d+)/);
        if (lineMatch) {
            return {
                message: message,
                line: parseInt(lineMatch[1], 10),
                column: parseInt(lineMatch[2], 10)
            };
        }

        // V8 sometimes gives a byte offset; otherwise find it ourselves.
        const posMatch = message.match(/at position (\d+)/);
        const index = posMatch ? parseInt(posMatch[1], 10) : locateError(text);

        if (index == null) {
            return { message: message, line: null, column: null };
        }

        const at = lineColumn(text, index);
        return { message: message, line: at.line, column: at.column };
    }

    function parse(text) {
        if (typeof text !== 'string' || text.trim() === '') {
            return { ok: false, error: { message: 'No JSON content.', line: null, column: null } };
        }
        try {
            return { ok: true, value: JSON.parse(text) };
        } catch (err) {
            return { ok: false, error: describeError(text, err) };
        }
    }

    function format(text, indent) {
        const result = parse(text);
        if (!result.ok) return result;
        return { ok: true, value: JSON.stringify(result.value, null, indent == null ? 2 : indent) };
    }

    function minify(text) {
        const result = parse(text);
        if (!result.ok) return result;
        return { ok: true, value: JSON.stringify(result.value) };
    }

    // Walk iteratively rather than recursively so deeply nested documents
    // can't blow the call stack.
    function stats(value) {
        const counts = { objects: 0, arrays: 0, keys: 0, values: 0, depth: 0 };
        const stack = [{ node: value, depth: 1 }];

        while (stack.length) {
            const { node, depth } = stack.pop();
            if (depth > counts.depth) counts.depth = depth;

            if (Array.isArray(node)) {
                counts.arrays++;
                for (let i = 0; i < node.length; i++) {
                    stack.push({ node: node[i], depth: depth + 1 });
                }
            } else if (node !== null && typeof node === 'object') {
                counts.objects++;
                const keys = Object.keys(node);
                counts.keys += keys.length;
                for (let i = 0; i < keys.length; i++) {
                    stack.push({ node: node[keys[i]], depth: depth + 1 });
                }
            } else {
                counts.values++;
            }
        }
        return counts;
    }

    function typeOf(value) {
        if (value === null) return 'null';
        if (Array.isArray(value)) return 'array';
        return typeof value;
    }

    function isBranch(value) {
        return value !== null && typeof value === 'object';
    }

    function preview(value) {
        if (Array.isArray(value)) {
            return value.length === 1 ? '1 item' : value.length + ' items';
        }
        const n = Object.keys(value).length;
        return n === 1 ? '1 key' : n + ' keys';
    }

    function scalarText(value) {
        if (typeof value === 'string') return JSON.stringify(value);
        return String(value);
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    /*
     * Render `value` into `container` as a collapsible tree.
     * Everything is built with createElement/textContent - user JSON is never
     * passed through innerHTML, so a document containing "<img onerror=...>"
     * as a string value stays inert.
     */
    function renderTree(container, value, options) {
        const opts = options || {};
        const collapseDepth = opts.collapseDepth == null ? 2 : opts.collapseDepth;
        container.textContent = '';
        container.appendChild(buildNode(null, value, 0, collapseDepth));
        return container;
    }

    function buildNode(key, value, depth, collapseDepth) {
        const row = el('div', 'tj-node');

        if (!isBranch(value)) {
            const line = el('div', 'tj-line');
            if (key !== null) {
                line.appendChild(el('span', 'tj-key', key));
                line.appendChild(el('span', 'tj-colon', ': '));
            }
            line.appendChild(el('span', 'tj-val tj-' + typeOf(value), scalarText(value)));
            row.appendChild(line);
            return row;
        }

        const isArray = Array.isArray(value);
        const entries = isArray
            ? value.map(function (v, i) { return [String(i), v]; })
            : Object.keys(value).map(function (k) { return [k, value[k]]; });

        const line = el('div', 'tj-line tj-branch');
        const toggle = el('button', 'tj-toggle');
        toggle.setAttribute('type', 'button');
        line.appendChild(toggle);

        if (key !== null) {
            line.appendChild(el('span', 'tj-key', key));
            line.appendChild(el('span', 'tj-colon', ': '));
        }
        line.appendChild(el('span', 'tj-bracket', isArray ? '[' : '{'));
        line.appendChild(el('span', 'tj-count', entries.length ? preview(value) : 'empty'));
        line.appendChild(el('span', 'tj-bracket', isArray ? ']' : '}'));

        const children = el('div', 'tj-children');
        for (let i = 0; i < entries.length; i++) {
            children.appendChild(buildNode(entries[i][0], entries[i][1], depth + 1, collapseDepth));
        }

        const collapsed = entries.length > 0 && depth >= collapseDepth;
        row.classList.add(collapsed ? 'is-collapsed' : 'is-open');
        if (entries.length === 0) row.classList.add('is-leaf');

        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.addEventListener('click', function () {
            const nowOpen = row.classList.contains('is-collapsed');
            row.classList.toggle('is-collapsed', !nowOpen);
            row.classList.toggle('is-open', nowOpen);
            toggle.setAttribute('aria-expanded', String(nowOpen));
        });

        row.appendChild(line);
        row.appendChild(children);
        return row;
    }

    function setAllCollapsed(container, collapsed) {
        const nodes = container.querySelectorAll('.tj-node:not(.is-leaf)');
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            node.classList.toggle('is-collapsed', collapsed);
            node.classList.toggle('is-open', !collapsed);
            const toggle = node.querySelector(':scope > .tj-line > .tj-toggle');
            if (toggle) toggle.setAttribute('aria-expanded', String(!collapsed));
        }
    }

    /* Highlight matches in the tree and hide non-matching rows. */
    function filterTree(container, query) {
        const needle = String(query || '').toLowerCase();
        const nodes = container.querySelectorAll('.tj-node');

        if (!needle) {
            for (let i = 0; i < nodes.length; i++) nodes[i].classList.remove('is-hidden');
            return 0;
        }

        let hits = 0;
        for (let i = nodes.length - 1; i >= 0; i--) {
            const node = nodes[i];
            const line = node.querySelector(':scope > .tj-line');
            const text = line ? line.textContent.toLowerCase() : '';
            const selfMatch = text.indexOf(needle) !== -1;
            const childMatch = node.querySelector('.tj-node:not(.is-hidden)') !== null;

            if (selfMatch) hits++;
            node.classList.toggle('is-hidden', !selfMatch && !childMatch);

            // Reveal ancestors of a hit so the match is actually visible.
            if (selfMatch || childMatch) {
                node.classList.remove('is-collapsed');
                node.classList.add('is-open');
            }
        }
        return hits;
    }

    global.TrJson = {
        parse: parse,
        format: format,
        minify: minify,
        stats: stats,
        typeOf: typeOf,
        renderTree: renderTree,
        setAllCollapsed: setAllCollapsed,
        filterTree: filterTree
    };
})(typeof window !== 'undefined' ? window : self);
