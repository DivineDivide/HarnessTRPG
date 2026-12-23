import type { SystemFile } from './system';

/**
 * The picture a system shows in the lobby: its first open scene's, when that is one of the
 * site's own. A lobby full of strangers' links would tell them who looks, and what people have
 * sent is not for everyone who comes by.
 */
export function coverOf(file: SystemFile): string | null {
	const scene = file.room.holds?.find((t) => t.kind === 'scene' && !t.seen);
	const { fields } = scene ?? {};
	const picture = Array.isArray(fields)
		? fields.find((f) => f.label === 'Picture')?.value
		: fields?.Picture;
	return typeof picture === 'string' && /^\/(?!\/|api\/)/.test(picture) ? picture : null;
}
