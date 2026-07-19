#!/usr/bin/env node
/*
 * build.mjs - package both extensions for distribution.
 *
 * Replaces the old package-extension.ps1, which needed PowerShell and the
 * .NET SDK and produced a "Firefox" zip that was a byte-identical copy of
 * the Chrome one. Runs anywhere Node does.
 *
 *   node scripts/build.mjs            # build everything
 *   node scripts/build.mjs TrJsonManager
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, rm, mkdir, cp, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EXTENSIONS = [
    { dir: 'TrJsonManager', slug: 'TechieJsonManager', geckoId: 'json-manager@techieextensions' },
    { dir: 'TrMdManager', slug: 'TechieMarkDownManager', geckoId: 'markdown-manager@techieextensions' }
];

/* Every path a manifest points at must actually exist, or the browser
 * rejects the whole extension at load time with a vague error. */
async function validate(srcDir, manifest) {
    const refs = [];

    if (manifest.background?.service_worker) refs.push(manifest.background.service_worker);
    if (manifest.action?.default_popup) refs.push(manifest.action.default_popup);
    if (manifest.options_ui?.page) refs.push(manifest.options_ui.page);
    for (const cs of manifest.content_scripts ?? []) {
        refs.push(...(cs.js ?? []), ...(cs.css ?? []));
    }
    refs.push(...Object.values(manifest.icons ?? {}));

    const missing = refs.filter((ref) => !existsSync(path.join(srcDir, ref)));
    if (missing.length) {
        throw new Error(`${manifest.name}: manifest references missing files:\n  ` + missing.join('\n  '));
    }

    // HTML pages must not carry inline handlers or inline <script>, which the
    // extension CSP blocks outright - easy to miss until a page silently dies.
    for (const file of await readdir(srcDir)) {
        if (!file.endsWith('.html')) continue;
        const html = await readFile(path.join(srcDir, file), 'utf8');
        if (/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html)) {
            throw new Error(`${file}: inline <script> is blocked by the extension CSP`);
        }
        if (/\son(click|load|error|change|input)\s*=/i.test(html)) {
            throw new Error(`${file}: inline event handler is blocked by the extension CSP`);
        }
    }
}

/*
 * Firefox supports MV3 but not Chrome's service_worker background: it wants
 * an event page via background.scripts, plus a stable add-on id.
 */
function toFirefox(manifest, geckoId) {
    const ff = structuredClone(manifest);

    if (ff.background?.service_worker) {
        ff.background = { scripts: [ff.background.service_worker] };
    }
    delete ff.minimum_chrome_version;

    ff.browser_specific_settings = {
        gecko: { id: geckoId, strict_min_version: '115.0' }
    };
    return ff;
}

async function dirSize(dir) {
    let total = 0;
    for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
        if (entry.isFile()) {
            total += (await stat(path.join(entry.parentPath ?? entry.path, entry.name))).size;
        }
    }
    return total;
}

async function zip(srcDir, outFile) {
    await rm(outFile, { force: true });
    // -r recurse, -q quiet, -X drop macOS resource forks that bloat the zip
    // and trip up the Chrome Web Store reviewer.
    await run('zip', ['-r', '-q', '-X', outFile, '.', '-x', '.DS_Store'], { cwd: srcDir });
}

async function build({ dir, slug, geckoId }) {
    const srcDir = path.join(root, dir, 'src');
    const distDir = path.join(root, dir, 'dist');
    const buildDir = path.join(root, dir, 'build');

    if (!existsSync(srcDir)) throw new Error(`missing source directory: ${srcDir}`);

    const manifest = JSON.parse(await readFile(path.join(srcDir, 'manifest.json'), 'utf8'));
    await validate(srcDir, manifest);

    await rm(buildDir, { recursive: true, force: true });
    await mkdir(distDir, { recursive: true });

    // --- Chrome / Edge / Brave: ship src as-is ---
    const chromeDir = path.join(buildDir, 'chrome');
    await cp(srcDir, chromeDir, { recursive: true });
    const chromeZip = path.join(distDir, `${slug}-Chrome-Edge-Brave.zip`);
    await zip(chromeDir, chromeZip);

    // --- Firefox: same files, adapted manifest ---
    const firefoxDir = path.join(buildDir, 'firefox');
    await cp(srcDir, firefoxDir, { recursive: true });
    await writeFile(
        path.join(firefoxDir, 'manifest.json'),
        JSON.stringify(toFirefox(manifest, geckoId), null, 2) + '\n'
    );
    const firefoxZip = path.join(distDir, `${slug}-Firefox.zip`);
    await zip(firefoxDir, firefoxZip);

    const unpacked = await dirSize(chromeDir);
    const packed = (await stat(chromeZip)).size;

    console.log(`\n${manifest.name} v${manifest.version}`);
    console.log(`  unpacked      ${(unpacked / 1024).toFixed(0)} KB`);
    console.log(`  ${path.relative(root, chromeZip)}  (${(packed / 1024).toFixed(0)} KB)`);
    console.log(`  ${path.relative(root, firefoxZip)}`);
    console.log(`  load unpacked from: ${path.relative(root, chromeDir)}`);
}

const requested = process.argv.slice(2);
const targets = requested.length
    ? EXTENSIONS.filter((e) => requested.includes(e.dir))
    : EXTENSIONS;

if (!targets.length) {
    console.error(`No match. Known extensions: ${EXTENSIONS.map((e) => e.dir).join(', ')}`);
    process.exit(1);
}

try {
    for (const ext of targets) await build(ext);
    console.log('\nDone.\n');
} catch (err) {
    console.error(`\nBuild failed: ${err.message}\n`);
    process.exit(1);
}
