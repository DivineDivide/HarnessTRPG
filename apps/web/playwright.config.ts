import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: 'e2e/checks',
	testMatch: '*.ts',
	outputDir: 'test-results',
	globalSetup: './e2e/site.ts',
	reporter: './e2e/reporter.ts',
	fullyParallel: true,
	workers: 4,
	timeout: 120_000,
	// The Chrome that is there already. Where there is none: `npx playwright install chromium`, and
	// E2E_BROWSER=chromium.
	use: { channel: process.env.E2E_BROWSER ?? 'chrome' }
});
