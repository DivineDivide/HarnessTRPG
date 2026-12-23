/** Dev accounts: until sign-in is built, each tab says who it is, and only `vite dev` believes it. */
export const ACCOUNTS = ['alice', 'bob', 'carol', 'dave', 'erin'];

export const label = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

const ACCOUNT = 'harness-account';
const ROOMS = 'harness-rooms';

/** Per tab, so two tabs of one browser can be two people. */
export const account = {
	get: () => sessionStorage.getItem(ACCOUNT),
	set: (id: string) => sessionStorage.setItem(ACCOUNT, id)
};

export interface RoomLink {
	id: string;
	system: string;
	/** When this browser last opened it. */
	made: number;
}

export function myRooms(): RoomLink[] {
	try {
		return JSON.parse(localStorage.getItem(ROOMS) ?? '[]');
	} catch {
		return [];
	}
}

export function remember(room: RoomLink): void {
	const rest = myRooms().filter((r) => r.id !== room.id);
	localStorage.setItem(ROOMS, JSON.stringify([room, ...rest].slice(0, 20)));
}
