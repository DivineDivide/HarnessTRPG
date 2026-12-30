import { bounds, type Box } from './layout';

/**
 * Where the canvas is looking: the sheet point at the middle of the screen, and the zoom.
 * Screen points here are measured from the middle too, so the window's size never enters.
 */
export type View = { x: number; y: number; z: number };

export const HOME: View = { x: 0, y: 0, z: 1 };
export const ZOOM = { min: 0.25, max: 3 };

const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));

export const toSheet = (v: View, sx: number, sy: number) => ({
	x: v.x + sx / v.z,
	y: v.y + sy / v.z
});

/** Zooms to `z`, keeping the sheet point under (sx, sy) where it is on screen. */
export function zoomAt(v: View, z: number, sx = 0, sy = 0): View {
	const nz = clampZoom(z);
	const p = toSheet(v, sx, sy);
	return { x: p.x - sx / nz, y: p.y - sy / nz, z: nz };
}

/** Every box in sight with a margin, never past 100%: fitting is not for magnifying. */
export function fit(boxes: Box[], w: number, h: number, margin = 48): View {
	if (!boxes.length) return HOME;
	const b = bounds(boxes);
	const z = clampZoom(Math.min((w - 2 * margin) / b.w, (h - 2 * margin) / b.h, 1));
	return { x: b.x + b.w / 2, y: b.y + b.h / 2, z };
}

/** Below this a sheet's words are too small to read. */
const READABLE = 0.6;

/** A tab nobody has moved yet: its top in sight, and as much of its width as stays readable. */
export function opening(boxes: Box[], w: number, h: number, margin = 16): View {
	const b = boxes.length ? bounds(boxes) : { x: 0, y: 0, w: w - 2 * margin, h: 0 };
	const z = Math.min(1, Math.max(READABLE, (w - 2 * margin) / b.w));
	const width = Math.max(0, w / z - 2 * (margin / z));
	return {
		x: b.w <= width ? b.x + b.w / 2 : b.x + width / 2,
		y: b.y + (h / 2 - margin) / z,
		z
	};
}

/**
 * How far to go along one side to show something that begins `at` there: until all of it shows, or
 * to its middle when nothing did, and never past the end of what is too large to show whole.
 */
export function toShow(at: number, size: number, room: number): number {
	const rest = at + size - room;
	if (at >= room || at + size <= 0) return (at + rest) / 2;
	return Math.min(Math.max(0, Math.min(at, rest)), Math.max(at, rest));
}
