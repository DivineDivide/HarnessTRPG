// The server as Claude runs it, over stdio. Stdout carries the protocol, so all else goes to stderr.
import { Server } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { name, version } from '../package.json';
import { Bridge } from './bridge';
import { INSTRUCTIONS } from './instructions';
import { call, TOOLS } from './tools';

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
