import type { ClientMessage, LogEntry, ServerMessage, View } from '../worker/protocol';

const LOG_KEPT = 500;

/** The room's socket: the latest view, the log, and what the room last said to this person. */
export class Connection {
	view = $state.raw<View | null>(null);
	log = $state.raw<LogEntry[]>([]);
	error = $state('');
	closed = $state('');
	/** Goes up on every answer, a refusal too, so a typed value falls back to the real one. */
	answers = $state(0);
	onMessage: (m: ServerMessage) => void = () => {};
	private readonly ws: WebSocket;

	constructor(room: string, person: string) {
		const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
		const as = encodeURIComponent(person);
		this.ws = new WebSocket(`${scheme}://${location.host}/api/rooms/${room}/ws?as=${as}`);
		this.ws.onmessage = (e) => this.receive(JSON.parse(e.data));
		this.ws.onclose = (e) => (this.closed = e.reason || 'The connection to the room closed.');
	}

	private receive(m: ServerMessage): void {
		if (m.t === 'state') {
			this.view = m.view;
			this.log = (m.full ? m.log : [...this.log, ...m.log]).slice(-LOG_KEPT);
		} else if (m.t === 'error') {
			this.error = m.message;
		}
		this.answers++;
		this.onMessage(m);
	}

	send(m: ClientMessage): void {
		this.error = '';
		if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
	}

	close(): void {
		this.ws.onclose = null;
		this.ws.close();
	}
}
