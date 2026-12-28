// The server as an agent runs it, over stdio; or, with words after its name, a command for a
// person. Stdout carries the protocol, so all else goes to stderr.
import { Server } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { name, version } from '../package.json';
import { Bridge } from './bridge';
import { run } from './folder';
import { INSTRUCTIONS } from './instructions';
import { call, TOOLS } from './tools';

function serve(): void {
	const bridge = new Bridge();

	// The library may ask for more than one server on a connection, so the room is held outside them.
	serveStdio(
		() => {
			const server = new Server(
				{ name, version },
				{ capabilities: { tools: {} }, instructions: INSTRUCTIONS }
			);
			server.setRequestHandler('tools/list', () => ({ tools: TOOLS }));
			server.setRequestHandler('tools/call', ({ params }) =>
				call(bridge, params.name, params.arguments ?? {})
			);
			return server;
		},
		{ onerror: (e) => console.error(e.message) }
	);

	// The room's socket would keep this running after Claude has gone.
	process.stdin.on('end', () => bridge.leave());
}

const asked = process.argv.slice(2);
if (asked.length) process.exitCode = run(asked);
else serve();
