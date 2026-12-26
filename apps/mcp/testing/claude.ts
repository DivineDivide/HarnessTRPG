// The server as Claude runs it: a process of its own, spoken to in lines of JSON over stdio.
import { execSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = join(import.meta.dirname, '..');
let built = '';

/** The one file it is packed as, made afresh for whoever tests it. */
export function build(): string {
	if (built) return built;
	const dir = mkdtempSync(join(tmpdir(), 'harness-trpg-mcp-'));
	// Through a shell: on Windows npx is a script, which can't be started by itself.
	execSync(`npx vite build --logLevel error --outDir "${dir}" --emptyOutDir`, { cwd: HOME });
	return (built = join(dir, 'main.js'));
}

interface Told {
	text: string;
	content: { type: string; text?: string; data?: string; mimeType?: string }[];
	isError: boolean;
}

export class Server {
	/** All it ever said, on either pipe. */
	said = '';
	private rest = '';
	private n = 0;
	private readonly waiting = new Map<number, (r: Record<string, unknown>) => void>();
	private constructor(readonly process: ChildProcessWithoutNullStreams) {
		process.stderr.on('data', (d) => (this.said += d));
		process.stdout.on('data', (d) => {
			this.said += d;
			const lines = (this.rest + d).split('\n');
			this.rest = lines.pop()!;
			for (const line of lines.filter(Boolean)) {
				const m = JSON.parse(line);
				this.waiting.get(m.id)?.(m.result ?? { error: m.error });
				this.waiting.delete(m.id);
			}
		});
	}

	static async start(command = process.execPath, args = [build()], cwd = tmpdir()) {
		const server = new Server(spawn(command, args, { cwd }));
		const about = await server.rpc('initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '0' }
		});
		server.write({ method: 'notifications/initialized' });
		return Object.assign(server, { about });
	}

	private write(m: object): void {
		this.process.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
	}

	rpc(method: string, params: object = {}): Promise<Record<string, unknown>> {
		const id = ++this.n;
		return new Promise((done) => {
			this.waiting.set(id, done);
			this.write({ id, method, params });
		});
	}

	async tool(name: string, args: object = {}): Promise<Told> {
		const r = (await this.rpc('tools/call', { name, arguments: args })) as unknown as Told;
		const texts = (r.content ?? []).filter((c) => c.type === 'text').map((c) => c.text);
		return { content: r.content ?? [], isError: !!r.isError, text: texts.join('\n') };
	}

	/** As when Claude closes: its end of the pipe goes, and it should stop by itself. */
	async stop(): Promise<number | null> {
		const over = new Promise<number | null>((done) => this.process.on('exit', done));
		this.process.stdin.end();
		return over;
	}
}
