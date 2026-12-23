import { TYPED_MOST } from '../worker/live/typing';
import type { LiveMessage } from '../worker/live';
import type { Here, Seat } from '../worker/here';
import type { Connection } from './connection.svelte';

const COLOURS = 8;
const TYPING_MS = 250;
/** Moving from one box to the next is one message, not two. */
const SEAT_MS = 60;

interface Typing {
	at: string;
	text: string;
}

/** What the people at the table see of each other: windows, fields, and words not saved yet. */
export class Together {
	/** What each person is typing, and in which field. */
	private typed = $state<Record<string, Typing>>({});
	private seat: Seat = { open: [] };
	private seatTimer: ReturnType<typeof setTimeout> | undefined;
	private typeTimer: ReturnType<typeof setTimeout> | undefined;
	private last: LiveMessage | null = null;

	constructor(private readonly conn: Connection) {}

	/** The others at the table; nobody while the room is away. */
	get others(): readonly Here[] {
		return this.conn.status === 'open' ? (this.conn.view?.here ?? []) : [];
	}

	/** A person's colour, by the order in which people came. */
	tint(person: string): string {
		const n = this.conn.view?.people.findIndex((p) => p.id === person) ?? 0;
		return `var(--person-${Math.max(0, n) % COLOURS})`;
	}

	/** Who has this thing open. */
	at(id: string): readonly Here[] {
		return this.others.filter((h) => h.open.includes(id));
	}

	/** Who is in this field, with what they have typed so far. */
	inField(id: string, field: string): { person: string; text?: string } | undefined {
		const h = this.others.find((h) => h.field?.id === id && h.field.field === field);
		if (!h) return undefined;
		const typed = this.typed[h.person];
		return { person: h.person, ...(typed?.at === `${id}!${field}` && { text: typed.text }) };
	}

	hears(by: string, m: LiveMessage): void {
		if (m.live === 'typing') this.typed[by] = { at: `${m.id}!${m.field}`, text: m.text };
	}

	/** This page's windows, told to the others; again after the room was away. */
	open(ids: string[]): void {
		this.seat = { ...this.seat, open: ids };
		this.tell();
	}

	/** The field this page's cursor is in, if any: each is marked with data-field. */
	focus(target: EventTarget | null): void {
		const [id, field] = fieldAt(target) ?? [];
		if (this.seat.field?.id === id && this.seat.field?.field === field) return;
		this.seat = { open: this.seat.open, ...(id && field && { field: { id, field } }) };
		// Words on their way into a box that was left would show again in the next one.
		clearTimeout(this.typeTimer);
		this.typeTimer = undefined;
		this.last = null;
		this.tell();
	}

	private tell(): void {
		clearTimeout(this.seatTimer);
		this.seatTimer = setTimeout(() => this.conn.sit(this.seat), SEAT_MS);
	}

	/** Shows the others what is being typed, at most four times a second. */
	type(target: EventTarget | null): void {
		const [id, field] = fieldAt(target) ?? [];
		const text = (target as HTMLInputElement | null)?.value;
		if (!id || !field || typeof text !== 'string' || !this.others.length) return;
		this.last = { live: 'typing', id, field, text: text.slice(0, TYPED_MOST) };
		this.typeTimer ??= setTimeout(() => {
			this.typeTimer = undefined;
			if (this.last) this.conn.live(this.last);
		}, TYPING_MS);
	}

	stop(): void {
		clearTimeout(this.seatTimer);
		clearTimeout(this.typeTimer);
	}
}

const fieldAt = (target: EventTarget | null) =>
	(target as Element | null)?.closest?.<HTMLElement>('[data-field]')?.dataset.field?.split('!');
