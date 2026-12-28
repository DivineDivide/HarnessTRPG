import { defineConfig } from 'vite';

// One file with everything in it, so that running it installs nothing else.
export default defineConfig({
	ssr: { noExternal: true },
	build: {
		ssr: 'src/main.ts',
		target: 'node22',
		// The packages built in ask that their notices go with them.
		license: { fileName: 'licenses.md' },
		rollupOptions: { output: { banner: '#!/usr/bin/env node', codeSplitting: false } }
	}
});
