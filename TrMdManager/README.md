# Techie Mark Down Manager

Renders Markdown files in the browser instead of showing you raw text, and
gives you a live split-view editor.

## Features

**In the page** — open a `.md` file and it renders immediately:

- Full GitHub-flavoured Markdown: tables, task lists, fenced code, autolinks
- Emoji shortcodes (`:rocket:` → 🚀)
- Table of contents built from the headings, with jump links
- Preview / Raw toggle
- Word count and reading estimate
- Copy source, print, or send the document to the editor

**Popup** (toolbar icon) — a scratchpad with a preview toggle and
Copy / Copy HTML.

**Editor** (`editor.html`) — Split, Edit and Preview modes, proportional scroll
sync between panes, open or drag in a file, export as `.md` or HTML.

## Detection

Rendering activates when the content type is `text/markdown` / `text/x-markdown`,
or when a plain-text URL ends in `.md`, `.markdown`, `.mdown` or `.mkd`.

## Security

Markdown legally contains raw HTML, so a `.md` file can carry
`<script>` or `<img onerror=...>`. Every rendering path in this extension goes
through `lib/md-render.js`, which sanitises [marked](https://github.com/markedjs/marked)'s
output with [DOMPurify](https://github.com/cure53/DOMPurify) before it reaches
the page. `tests/content.test.mjs` loads a hostile document and asserts nothing
executes.

External links open in a new tab with `rel="noopener noreferrer"`.

## Options

| Setting | Default | Effect |
| --- | --- | --- |
| Automatically render Markdown files | on | Turn off to leave `.md` files as raw text |
| Sync scrolling in the split editor | on | Keeps the preview aligned with the editor |

## Install

See the [suite README](../README.md#install). In short: `npm run build`, then
load `build/chrome` unpacked in Chrome, Edge or Brave.

## Files

| Path | Purpose |
| --- | --- |
| `src/lib/md-render.js` | marked + DOMPurify, heading ids, table of contents |
| `src/lib/marked.min.js` | Vendored marked 12.0.2 (MIT) |
| `src/lib/purify.min.js` | Vendored DOMPurify 3.1.6 (Apache-2.0 / MPL-2.0) |
| `src/content/md-handler.js` | Renders a Markdown document in place |
| `src/editor.js` | Split-view editor |
| `src/popup.js` | Toolbar popup |
| `src/background.js` | Service worker: context menu, editor handoff |

### Scroll sync

The editor syncs panes by scroll percentage rather than by mapping source lines
to rendered blocks. Exact mapping would need position tracking through marked;
percentage is approximate but predictable, and does not drift when a single
source line renders to a tall block.
