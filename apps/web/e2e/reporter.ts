// One line for each file, and for what fails no more than it takes to find it.
import { basename, relative } from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import type { TestError, TestStep } from '@playwright/test/reporter';

const plain = (s = '') => s.replace(/\u001b\[\d+m/g, '');
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** The line of the check, not that of the helper it called. */
const place = (e: TestError) =>
	/\w+[\\/]checks[\\/]\w+\.ts:\d+/.exec(plain(e.stack))?.[0] ?? e.location?.file ?? '';

export default class Lines implements Reporter {
	private passed = 0;
	private failed = 0;
	private began = Date.now();

	onTestEnd(test: TestCase, result: TestResult) {
		const steps = (list: TestStep[]): TestStep[] => list.flatMap((s) => [s, ...steps(s.steps)]);
		const checks = steps(result.steps).filter((s) => s.category === 'expect');
		const bad = checks.filter((s) => s.error);
		const good = result.status === 'passed';
		this.passed += checks.length - bad.length;
		this.failed += bad.length;
		const name = basename(test.location.file, '.ts').padEnd(9);
		const skip = test.annotations.find((a) => a.type === 'skip');
		if (skip) return console.log(`– ${name} not run: ${skip.description}`);
		const count = bad.length ? `${checks.length - bad.length} of ${checks.length}` : checks.length;
		console.log(`${good ? '✓' : '✗'} ${name} ${count} checks, ${seconds(result.duration)}`);
		if (process.env.LIST) for (const s of checks) console.log(`    ${s.title}`);
		for (const { type, description } of test.annotations)
			console.log(`    ${type}: ${description}`);
		if (good) return;
		for (const s of bad) console.log(`  ✗ ${plain(s.title).slice(0, 600)}\n    ${place(s.error!)}`);
		// What stopped it, rather than what was merely not so.
		for (const e of result.errors)
			if (!bad.some((s) => s.error?.message === e.message))
				console.log(`  ✗ stopped: ${plain(e.message).split('\n')[0]}\n    ${place(e)}`);
		for (const { path } of result.attachments)
			if (path?.endsWith('.png'))
				console.log(`    the page then: ${relative(process.cwd(), path)}`);
	}

	onStdOut(chunk: string | Buffer) {
		process.stdout.write(chunk);
	}

	onError(e: { message?: string }) {
		console.log(`✗ ${plain(e.message)}`);
	}

	onEnd({ status }: FullResult) {
		const failed = this.failed ? `${this.failed} failed, ` : '';
		console.log(`${failed}${this.passed} checks passed in ${seconds(Date.now() - this.began)}`);
		if (status !== 'passed') console.log(status);
	}
}
