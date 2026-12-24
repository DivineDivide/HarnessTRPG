import { defineConfig } from 'vite';

// One file with everything in it, so that running it installs nothing else.
export default defineConfig({
	ssr: { noExternal: true },
	build: {
		ssr: 'src/main.ts',
		target: 'node22',
		rollupOptions: { output: { banner: '#!/usr/bin/env node', codeSplitting: false } }
	}
});
