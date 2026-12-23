import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig(({ mode }) => ({
	// The Worker runs inside `vite dev`; tests need only the plain modules.
	plugins: [svelte({ compilerOptions: { runes: true } }), mode !== 'test' && cloudflare()],
	server: { port: 7480, strictPort: true },
	// The first browsers with light-dark(). Rewritten for older ones, it follows the page alone, so
	// a map's own light would turn dark.
	build: { cssTarget: ['chrome123', 'firefox120', 'safari17.5'] }
}));
