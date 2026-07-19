# Techie JSON Manager

Turns raw JSON in the browser into something you can actually read: a
collapsible tree, with validation, formatting and filtering.

## Features

**In the page** — when you open a JSON document, it is replaced by a viewer:

- Collapsible tree, with siblings counted at each level
- Pretty, Raw and Tree views
- Filter across keys and values; matching branches auto-expand
- Statistics: objects, arrays, keys, values, maximum depth, size
- Copy and download
- Invalid JSON is reported with the exact line and column, and the raw text
  is still shown

**Popup** (toolbar icon) — paste JSON to beautify, minify or validate. Your
draft survives closing the popup.

**Full editor** (`viewer.html`) — split editor and live tree, sort keys
recursively, open or drag in a file.

## Detection

The viewer activates when the document's `Content-Type` is a JSON type
(`application/json`, `text/json`, or anything ending in `+json`), or when a
`file://` URL ends in `.json`.

Detecting by content type rather than file extension matters: most API
endpoints return JSON from a URL like `/v1/users` with no `.json` in it.

Files larger than 2 MB open in the Pretty view and build the tree only when you
ask for it, so a large document does not lock the tab.

## Options

| Setting | Default | Effect |
| --- | --- | --- |
| Automatically format JSON pages | on | Turn off to leave JSON pages as the browser's plain text |

## Install

See the [suite README](../README.md#install). In short: `npm run build`, then
load `build/chrome` unpacked in Chrome, Edge or Brave.

## Files

| Path | Purpose |
| --- | --- |
| `src/lib/json-engine.js` | Parse, format, minify, statistics, tree rendering, error location |
| `src/content/json-handler.js` | Replaces a JSON document with the viewer |
| `src/viewer.js` | Full-page editor |
| `src/popup.js` | Toolbar popup |
| `src/background.js` | Service worker: context menu, first-run tab |

### A note on error positions

`JSON.parse` errors are inconsistent between engines. V8 sometimes reports
`at position 42 (line 3 column 9)` and sometimes only
`Unexpected token ',', "..." is not valid JSON` with no position at all;
Firefox uses a third format. Rather than guess from the message,
`json-engine.js` re-scans the document itself to find the exact offset when the
engine does not supply one. `tests/unit.test.mjs` pins this against 13 cases.
