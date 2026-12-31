// The site for one run: its own port and an empty database, gone when the run ends.
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBuilder, createServer, preview } from 'vite';

const WEB = join(import.meta.dirname, '..');

const VARS = '\nADMIN_EMAILS=admin@example.com\n';

/** `vite dev`, for every check but the built site's. */
export default async function start() {
	const dir = mkdtempSync(join(tmpdir(), 'trpg-e2e-'));
	// On exit, so that a start that fails cleans up too. Windows may hold a file a moment longer.
	process.once('exit', () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
	// Settings are read from beside wrangler.jsonc. Seen from here, the owner's own aren't there.
	// A copy, since Windows lets only an administrator make a link.
	const config = readFileSync(join(WEB, 'wrangler.jsonc'), 'utf8');
	const main = JSON.stringify(join(WEB, 'worker/index.ts'));
	writeFileSync(
		join(dir, 'wrangler.jsonc'),
		config.replace('"./worker/index.ts"', () => main)
	);
	// Others' pointers go through Cloudflare, so they are checked only when asked for.
	if (process.env.POINTERS) copyFileSync(join(WEB, '.dev.vars'), join(dir, '.dev.vars'));
	appendFileSync(join(dir, '.dev.vars'), VARS, { mode: 0o600 });
	process.env.WRANGLER_LOG = 'error';
	process.env.NODE_OPTIONS = '--disable-warning=ExperimentalWarning';
	process.env.E2E_DIR = dir;
	process.env.STATE = join(dir, 'state');
	process.env.CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH = join(dir, 'wrangler.jsonc');
	const site = await createServer({
		root: WEB,
		logLevel: 'error',
		// A file saved while the checks run would reload their pages.
		server: { port: 7500, strictPort: false, watch: null, forwardConsole: false }
	});
	await site.listen();
	process.env.E2E_SITE = site.resolvedUrls!.local[0].replace(/\/$/, '');
	return () => site.close();
}

/** The built site, served with an admin from a copy. */
export async function built() {
	const root = join(process.env.E2E_DIR!, 'built');
	process.env.STATE = join(root, 'state');
	// Built as it always is, or the ordinary dist would hold these settings.
	delete process.env.CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH;
	const builder = await createBuilder({ root: WEB, logLevel: 'error' }, null);
	await builder.buildApp();
	cpSync(join(WEB, 'dist'), join(root, 'dist'), { recursive: true });
	mkdirSync(join(root, '.wrangler/deploy'), { recursive: true });
	copyFileSync(
		join(WEB, '.wrangler/deploy/config.json'),
		join(root, '.wrangler/deploy/config.json')
	);
	writeFileSync(join(root, 'dist/trpg/.dev.vars'), VARS);
	const site = await preview({
		root,
		configFile: join(WEB, 'vite.config.ts'),
		logLevel: 'error',
		preview: { port: 7600, strictPort: false }
	});
	const url = site.resolvedUrls!.local[0].replace(/\/$/, '');
	return { url, state: process.env.STATE, close: () => site.close() };
}
