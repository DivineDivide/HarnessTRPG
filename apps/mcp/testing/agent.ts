// An agent in the real room, which calls the tools as a page's own agent would.
import { expect, onTestFinished } from 'vitest';
import { Claude, linkTo, type Page } from '../../web/worker/testing/pages';
import { Bridge } from '../src/bridge';
import { call } from '../src/tools';

declare global {
	/** The Worker's bindings, which only its own types know, and nothing here asks for. */
	interface Env {}
}

/** Lets this page's agent in, and keeps all that it is ever told. */
export async function agentOf(page: Page, name: string) {
	const bridge = new Bridge();
	onTestFinished(() => bridge.leave());
	const heard: string[] = [];
	const use = async (tool: string, args: object, fails: boolean) => {
		const { content, isError } = await call(bridge, tool, args as Record<string, unknown>);
		const said = content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
		heard.push(said);
		expect(!!isError, said).toBe(fails);
		return said;
	};
	const does = (tool: string, args: object = {}) => use(tool, args, false);
	const refused = (tool: string, args: object) => use(tool, args, true);
	await does('join', { link: linkTo(name, await Claude.key(page)) });
	return { bridge, heard, does, refused };
}
export type Agent = Awaited<ReturnType<typeof agentOf>>;
