/** Kept per browser and not per room: which parts to see is a person's habit. */
const KEY = 'harness-detail';
/** Open until someone folds them. The rest says in its one line what most need of it. */
const USUAL: Record<string, boolean> = { around: true, fields: true, holds: true, people: true };

/** Which parts of the detail are open. */
class Parts {
	private turned = $state<Record<string, boolean>>({});

	constructor() {
		try {
			this.turned = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
		} catch {
			// Then they start as usual.
		}
	}

	open = (id: string): boolean => this.turned[id] ?? USUAL[id] ?? false;

	turn(id: string, open: boolean): void {
		this.turned[id] = open;
		try {
			localStorage.setItem(KEY, JSON.stringify(this.turned));
		} catch {
			// A browser that keeps nothing still folds.
		}
	}
}
export const parts = new Parts();
