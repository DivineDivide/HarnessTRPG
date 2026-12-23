// The rooms someone has, as the lobby lists them, and what each may do there.

/** What someone is in one room. An admin of the site needs no part in a room to see it listed. */
export type Role = 'owner' | 'gm' | 'player' | 'admin';

export type Act = 'rename' | 'share' | 'transfer' | 'delete' | 'forget';

const ALLOW: Record<Role, Act[]> = {
	owner: ['rename', 'share', 'transfer', 'delete'],
	gm: ['rename', 'forget'],
	player: ['forget'],
	admin: ['delete']
};

export const can = (role: Role, act: Act) => ALLOW[role].includes(act);

/** One row of the lobby. */
export interface ListedRoom {
	id: string;
	name: string;
	role: Role;
	/** Its owner's name. */
	by: string;
	made: number;
	/** When someone last came or left, if anyone ever did. */
	played?: number;
	/** The names of who is in it now. */
	here: string[];
	/** When it goes by itself, for a room made to try the site. */
	ends?: number;
	/** Deleted, and kept in the list so that its people know. */
	gone?: true;
}

export type By = 'played' | 'new' | 'name';

/**
 * Rooms in the order `by`. Last played puts rooms someone is in first, and a room never
 * played where it was made, so a new one comes near the top.
 */
export function ordered(rooms: ListedRoom[], by: By, tag: string): ListedRoom[] {
	const list = [...rooms];
	if (by === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, tag));
	if (by === 'new') return list.sort((a, b) => b.made - a.made);
	const when = (r: ListedRoom) => (r.here.length ? Number.MAX_SAFE_INTEGER : (r.played ?? r.made));
	return list.sort((a, b) => when(b) - when(a));
}
