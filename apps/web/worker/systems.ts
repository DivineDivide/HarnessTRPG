// The tables the site offers to start from: the repo's systems/, in the same form a save has.
import type { Listed } from './protocol';
import type { SystemFile } from './system';

const files = import.meta.glob<SystemFile>('../../../systems/*.json', {
	import: 'default',
	eager: true
});

export const SYSTEMS: Record<string, SystemFile> = Object.fromEntries(
	Object.entries(files).map(([file, system]) => [file.split('/').at(-1)!.slice(0, -5), system])
);

/** The site's own in the lobby, the emptiest last. */
export const OURS: Listed[] = Object.entries(SYSTEMS)
	.sort(([, a], [, b]) => (b.room.holds?.length ?? 0) - (a.room.holds?.length ?? 0))
	.map(([id, { dice, room }]) => {
		const scene = room.holds?.find((t) => t.kind === 'scene' && !t.seen);
		return { id, name: room.name, dice, cover: (scene?.fields?.Picture as string) ?? null };
	});
