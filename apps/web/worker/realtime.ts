// Cloudflare Realtime's API, called with the site's own key, which never reaches a page.

/** Both optional: without them people see each other's windows and typing, but no pointers. */
export interface RealtimeKeys {
	CF_REALTIME_ID?: string;
	CF_REALTIME_KEY?: string;
}

// Unordered and never sent again: the next position replaces a lost one. The page's must match.
const POINTER = { dataChannelName: 'pointer', ordered: false, maxRetransmits: 0 };

type Sdp = { type: 'offer' | 'answer'; sdp: string };
type Allocated = { id?: number; errorCode?: string };

export function realtime({ CF_REALTIME_ID: app, CF_REALTIME_KEY: key }: RealtimeKeys) {
	async function call<T>(method: string, at: string, body?: object, ms = 10_000): Promise<T> {
		const res = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${app}/sessions/${at}`, {
			method,
			headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
			body: body && JSON.stringify(body),
			// The room can't sleep while it waits.
			signal: AbortSignal.timeout(ms)
		});
		const out = await res.json<T & { errorCode?: string; errorDescription?: string }>();
		if (!res.ok || out.errorCode)
			throw new Error(`realtime: ${out.errorCode ?? res.status} ${out.errorDescription ?? ''}`);
		return out;
	}

	/** Channels on `session`, its own or others' to hear, by id in the order asked. */
	async function allocate(session: string, list: object[]): Promise<number[]> {
		const out = await call<{ dataChannels: Allocated[] }>('POST', `${session}/datachannels/new`, {
			dataChannels: list.map((c) => ({ ...c, ...POINTER }))
		});
		return out.dataChannels.map((c) => {
			if (c.id === undefined || c.errorCode) throw new Error(`realtime channel: ${c.errorCode}`);
			return c.id;
		});
	}

	return {
		/** A new session, and the offer its page answers. */
		async open(): Promise<{ session: string; offer: Sdp }> {
			const { sessionId } = await call<{ sessionId: string }>('POST', 'new');
			const { sessionDescription } = await call<{ sessionDescription: Sdp }>(
				'POST',
				`${sessionId}/datachannels/establish`,
				{ dataChannel: { location: 'remote', dataChannelName: 'server-events' } }
			);
			return { session: sessionId, offer: sessionDescription };
		},
		answer: (session: string, sdp: string) =>
			call('PUT', `${session}/renegotiate`, { sessionDescription: { type: 'answer', sdp } }),
		publish: async (session: string) => (await allocate(session, [{ location: 'local' }]))[0],
		hear: async (session: string, from: string[]) =>
			from.length
				? allocate(
						session,
						from.map((sessionId) => ({ location: 'remote', sessionId }))
					)
				: [],
		/** Closes channels; one already gone is no error here. */
		close: async (session: string, ids: number[]) => {
			if (!ids.length) return;
			const dataChannels = ids.map((id) => ({ id }));
			await call('PUT', `${session}/datachannels/close`, { dataChannels }, 2000).catch(() => {});
		}
	};
}
