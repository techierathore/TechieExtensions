# TechieExtensions Suite

Two browser extensions for developers, built as plain HTML/CSS/JavaScript
Manifest V3 extensions. No build step, no framework, no runtime download.

| Extension | What it does |
| --- | --- |
| [Techie JSON Manager](TrJsonManager/) | Renders JSON responses as an explorable tree, validates, beautifies, minifies |
| [Techie Mark Down Manager](TrMdManager/) | Renders `.md` files in the browser, plus a live split-view editor |

## Install

Both extensions work in **Chrome, Edge and Brave** from the same package
(all three are Chromium-based), and ship a separate Firefox build.

### Chrome / Edge / Brave

1. Build the packages: `npm run build`
2. Open your browser's extensions page:
   - Chrome — `chrome://extensions`
   - Edge — `edge://extensions`
   - Brave — `brave://extensions`
3. Enable **Developer mode**
4. Choose **Load unpacked** and select `TrJsonManager/build/chrome`
   (and/or `TrMdManager/build/chrome`)

To install the zipped build instead, drag `TrJsonManager/dist/TechieJsonManager-Chrome-Edge-Brave.zip`
onto the extensions page.

> **Brave note:** Brave runs Chromium extensions unmodified, so no separate
> code path is needed. Brave Shields does not interfere with either
> extension, since neither makes network requests.

### Firefox

1. `npm run build`
2. Open `about:debugging#/runtime/this-firefox`
3. **Load Temporary Add-on** and select
   `TrJsonManager/dist/TechieJsonManager-Firefox.zip`

The Firefox package differs from the Chromium one: Firefox's MV3 uses an event
page (`background.scripts`) rather than a service worker, and requires a stable
add-on id. `scripts/build.mjs` rewrites the manifest accordingly.

### Local files

To let either extension work on `file://` URLs, enable
**Allow access to file URLs** on the extension's details page.

## Development

```bash
npm install           # jsdom + puppeteer-core, for the tests
npm test              # unit + content-script tests (jsdom, no browser needed)
npm run test:browser  # loads the extensions into a real browser
npm run build         # package all extensions
npm run verify        # test, then build
node scripts/build.mjs TrJsonManager   # build one extension
```

There is no compile step — `src/` is what ships. Edit a file, then press
reload on the extensions page.

### Tests

`npm test` runs in jsdom and needs no browser: it covers the JSON engine, the
Markdown renderer and sanitiser, and drives both content scripts end to end
against simulated JSON and Markdown documents.

`npm run test:browser` builds on that by loading the real unpacked extensions
into a locally installed browser and asserting what renders. It defaults to
Brave and Edge — **Chrome 137+ blocks `--load-extension` under automation**, so
Chrome cannot be driven this way. All three are the same engine; verify Chrome
by hand if you need to.

### Layout

```
TechieExtensions/
├── scripts/build.mjs        # packaging: validation, Firefox manifest, zips
├── tests/                   # jsdom tests, no browser required
├── TrJsonManager/
│   ├── src/                 # the extension itself
│   │   ├── manifest.json
│   │   ├── background.js    # service worker
│   │   ├── content/         # in-page takeover
│   │   ├── lib/             # shared engine
│   │   ├── css/
│   │   ├── popup.html/.js
│   │   ├── viewer.html/.js
│   │   └── options.html/.js
│   ├── build/               # generated, gitignored
│   └── dist/                # generated zips
└── TrMdManager/             # same shape
```

`scripts/build.mjs` fails the build if a manifest points at a file that does
not exist, or if an HTML page contains an inline `<script>` or `onclick=`
handler — both are blocked by the extension CSP and otherwise fail silently at
runtime.

## Privacy

- All processing happens locally; neither extension makes a network request.
- No telemetry, no analytics, no remote code.
- Stored data is limited to your settings and the current editor draft, kept in
  `chrome.storage` on your machine.

Both extensions register a content script against all URLs. This is required to
detect JSON by `Content-Type` (an API response has no `.json` in its URL) and
to catch Markdown files. The script reads `document.contentType` and returns
immediately on every page that is not a JSON or Markdown document. You can
disable the automatic takeover in each extension's options.

## Third-party code

| Library | Used by | License |
| --- | --- | --- |
| [marked](https://github.com/markedjs/marked) 12.0.2 | Markdown Manager | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) 3.1.6 | Markdown Manager | Apache-2.0 / MPL-2.0 |

Both are vendored in `TrMdManager/src/lib/`. Markdown may contain raw HTML, so
every rendering path sanitises through DOMPurify before the HTML reaches the
page.

## License

MIT — see [LICENSE.txt](LICENSE.txt).
