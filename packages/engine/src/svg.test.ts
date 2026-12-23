import { describe, expect, it } from 'vitest';
import { svgPicture } from './svg';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const text = (url: string) => {
	expect(url.startsWith('data:image/svg+xml;base64,')).toBe(true);
	const bin = atob(url.slice(url.indexOf(',') + 1));
	return new TextDecoder('utf-8', { ignoreBOM: true }).decode(
		Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
	);
};

describe('an SVG picture', () => {
	it('gets the namespace an <img> needs, and keeps one it has', () => {
		expect(text(svgPicture('<svg><rect width="4" height="4"/></svg>'))).toBe(
			`<svg ${NS}><rect width="4" height="4"/></svg>`
		);
		const named = `<svg ${NS}><circle r="1"/></svg>`;
		expect(text(svgPicture(named))).toBe(named);
	});

	it('gets a size from its viewBox when it has none, so a cell draws it', () => {
		expect(text(svgPicture(`<svg ${NS} viewBox="0 0 24 12.5"><g/></svg>`))).toBe(
			`<svg width="24" height="12.5" ${NS} viewBox="0 0 24 12.5"><g/></svg>`
		);
		expect(text(svgPicture(`<svg viewBox="-4,-4,8,8"></svg>`))).toContain('width="8" height="8"');
		const sized = `<svg ${NS} width="2em" viewBox="0 0 24 24"><g/></svg>`;
		expect(text(svgPicture(sized))).toBe(sized);
	});

	it('looks for the namespace and size on the root only', () => {
		expect(text(svgPicture(`<svg><g ${NS} width="4" height="4"/></svg>`))).toBe(
			`<svg ${NS}><g ${NS} width="4" height="4"/></svg>`
		);
	});

	it('keeps text in any language', () => {
		const svg = `<svg ${NS}><text>城鎮 ✦</text></svg>`;
		expect(text(svgPicture(svg))).toBe(svg);
	});

	it('takes a file as an editor saves it', () => {
		const file = `﻿<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Adobe Illustrator 27.0 -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_svg "http://www.w3.org/2000/svg">
]>
<svg version="1.1" ${NS} width="8" height="8"><path d="M0 0h8v8z"/></svg>
`;
		expect(text(svgPicture(file))).toBe(file);
	});

	it('refuses what is not an SVG, or has text around it', () => {
		for (const bad of [
			'',
			'data:image/png;base64,AAAA',
			'<svgx></svgx>',
			'<div><svg></svg></div>',
			'Here it is: <svg></svg>',
			'```svg\n<svg></svg>\n```',
			'<svg></svg> done'
		])
			expect(() => svgPicture(bad), bad).toThrow('an SVG starts at <svg');
	});

	it('refuses quickly a long run of space that never reaches <svg', () => {
		expect(() => svgPicture(' '.repeat(100_000) + 'x')).toThrow('an SVG starts at <svg');
	});

	it('keeps a cell to a quarter of what a field takes', () => {
		const svg = `<svg ${NS}><desc>${'x'.repeat(100 * 1024)}</desc></svg>`;
		expect(svgPicture(svg)).toBeTruthy();
		expect(() => svgPicture(svg, true)).toThrow(RangeError);
		expect(() => svgPicture(svg, true)).toThrow('an SVG here may be 64KB, and this one is 101KB');
		expect(() => svgPicture(svg.replace('x', 'x'.repeat(200 * 1024)))).toThrow(
			'an SVG here may be 256KB'
		);
	});
});
