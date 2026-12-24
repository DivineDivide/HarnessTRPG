import { CAPS } from './caps';

/**
 * How fast each connection sends. It may send a burst, as a page does that was away, and then so
 * much a second. In memory only, since a room that slept was sent nothing meanwhile.
 */
export class Pace {
	private readonly seen = new WeakMap<object, { left: number; at: number }>();

	/** `cost` is how many messages this one counts as. */
	allows(who: object, data: string | ArrayBuffer, now = Date.now(), cost = 1): boolean {
		const was = this.seen.get(who) ?? { left: CAPS.burst, at: now };
		const earned = ((now - was.at) / 1000) * CAPS.perSecond;
		const left = Math.min(CAPS.burst, was.left + earned) - cost;
		this.seen.set(who, { left: Math.max(0, left), at: now });
		return left >= 0 && (typeof data === 'string' ? data.length : data.byteLength) <= CAPS.message;
	}
}
