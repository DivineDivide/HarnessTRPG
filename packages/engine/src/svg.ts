// An SVG picture is kept as written, since it scales, so it is capped by length instead of
// size: 256KB in a field, and a quarter of that in a table's cell, as other pictures are.
// Apart from `picture.ts`, since the chat's tools run it in the Worker, which has no DOM.
const MAX = 256 * 1024;

// What may come before the root in a file an editor saved: a BOM, an XML declaration,
// comments, and a doctype, whose internal subset holds `>`.
const ROOT =
	/^(?:\s|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\])?\s*>)*<svg[\s/>]/i;

/**
 * `svg` as a picture's data URL. Its root gets the SVG namespace if it lacks one, since an `<img>`
 * shows nothing without it, and a size from its viewBox if it has none, since a cell's `<img>`
 * draws a sizeless picture 0 wide. Throws if it is no SVG, and a RangeError if it is too long to
 * keep.
 */
export function svgPicture(svg: string, cell = false): string {
	const root = svg.match(ROOT);
	if (!root || !/<\/svg>\s*$/i.test(svg))
		throw new Error('an SVG starts at <svg and ends with </svg>, with nothing around them');
	const at = root[0].length - 1;
	const tag = svg.slice(at, svg.indexOf('>', at));
	let added = /\sxmlns\s*=/.test(tag) ? '' : ' xmlns="http://www.w3.org/2000/svg"';
	const box = tag.match(/\sviewBox\s*=\s*["']\s*\S+?[\s,]+\S+?[\s,]+([\d.]+)[\s,]+([\d.]+)/);
	if (box && !/\s(?:width|height)\s*=/.test(tag)) added += ` width="${box[1]}" height="${box[2]}"`;
	const utf8 = new TextEncoder().encode(svg.slice(0, at) + added + svg.slice(at));
	const max = cell ? MAX / 4 : MAX;
	if (utf8.length > max)
		throw new RangeError(
			`an SVG here may be ${max / 1024}KB, and this one is ${Math.ceil(utf8.length / 1024)}KB`
		);
	let bytes = '';
	for (const b of utf8) bytes += String.fromCharCode(b);
	return `data:image/svg+xml;base64,${btoa(bytes)}`;
}
