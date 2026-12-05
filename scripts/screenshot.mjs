// Render index.html in headless Chrome and save screenshots to screenshots/.
// Used by CI so the demo can be checked in light, dark, print and forced-colors
// modes without a local browser. Needs `playwright-core` and an installed Chrome
// (CI installs playwright-core with --no-save; it is not a package dependency).
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const url = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const out = new URL('../screenshots/', import.meta.url);
await mkdir(out, { recursive: true });

const modes = [
	{ name: 'light', context: { colorScheme: 'light' } },
	{ name: 'dark', context: { colorScheme: 'dark' } },
	{ name: 'print', context: { colorScheme: 'light' }, media: 'print' },
	{ name: 'forced-colors', context: { colorScheme: 'dark', forcedColors: 'active' } },
];

const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];

for (const mode of modes) {
	const context = await browser.newContext({
		viewport: { width: 900, height: 900 },
		reducedMotion: 'reduce',
		...mode.context,
	});
	const page = await context.newPage();
	page.on('console', (msg) => {
		// Resource failures are checked below, so the remote sample image may fail.
		if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
			errors.push(`${mode.name}: ${msg.text()}`);
		}
	});
	page.on('pageerror', (err) => errors.push(`${mode.name}: ${err.message}`));
	page.on('requestfailed', (req) => {
		// The sample image is remote; only local files must load.
		if (req.url().startsWith('file:')) errors.push(`${mode.name}: failed to load ${req.url()}`);
	});

	await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch(() => {});
	if (mode.media) await page.emulateMedia({ media: mode.media });
	await page.screenshot({ path: new URL(`${mode.name}.png`, out).pathname, fullPage: true });
	await context.close();
	console.log(`screenshots/${mode.name}.png`);
}

await browser.close();

if (errors.length) {
	console.error(errors.join('\n'));
	process.exit(1);
}
