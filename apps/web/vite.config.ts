import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { cloudflare } from '@cloudflare/vite-plugin';

// A run of the browser checks keeps its rooms here. Many run at once, and there is one debugger port.
const RUN = process.env.STATE;

export default defineConfig(({ mode }) => ({
	plugins: [
		svelte({ compilerOptions: { runes: true } }),
		// The Worker runs inside `vite dev`; tests need only the plain modules.
		mode !== 'test' && cloudflare(RUN ? { persistState: { path: RUN }, inspectorPort: false } : {})
	],
	server: { port: 7480, strictPort: true },
	// The first browsers with light-dark(). Rewritten for older ones, it follows the page alone, so
	// a map's own light would turn dark.
	build: { cssTarget: ['chrome123', 'firefox120', 'safari17.5'] }
}));
