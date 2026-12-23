// A room is reached by its link alone, so the token in it is the key: 128 random bits.
export const TOKEN = /^[0-9a-f]{32}$/;

export type RoomInfo = { token: string; name: string; owner: string; created: number };

/** A role is held in one room. Root holds it in every room, which is its whole power. */
export type Role = 'root' | 'owner' | 'gm';

export type Act = 'see' | 'gm' | 'rename' | 'share' | 'transfer' | 'delete';

// Root and an owner may do the same things to a room they hold a role in; what sets root
// apart is holding the role everywhere, a demo room included.
const OWNS: Act[] = ['see', 'gm', 'rename', 'share', 'transfer', 'delete'];
const ALLOW: Record<Role, Act[]> = { root: OWNS, owner: OWNS, gm: ['see', 'gm'] };

/**
 * Whether that role may do `act` to the room it holds the role in. `null` is an address
 * Access let through with no role there, so a route that forgets to resolve one refuses.
 */
export const can = (role: Role | null, act: Act) => !!role && ALLOW[role].includes(act);

/** What a room tells `/gm` of itself: `played` is when its last person left, if ever. */
export type Summary = {
	characters: number;
	here: { name: string; color: number }[];
	played?: number;
};

/** A row of `/gm`; without a summary when its room did not answer. */
export type Listed = RoomInfo & { role: Role; summary?: Summary };

export type By = 'played' | 'new' | 'name';

/**
 * Rooms in the order `by`. Last played puts rooms someone is in first, and a room never
 * played where it was made, so a new one comes near the top.
 */
export function ordered(rooms: Listed[], by: By, tag: string): Listed[] {
	const list = [...rooms];
	if (by === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, tag));
	if (by === 'new') return list.sort((a, b) => b.created - a.created);
	const when = (r: Listed) =>
		r.summary?.here.length ? Number.MAX_SAFE_INTEGER : (r.summary?.played ?? r.created);
	return list.sort((a, b) => when(b) - when(a));
}
