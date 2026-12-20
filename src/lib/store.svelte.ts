import { type Puzzle, type PlayState, emptyState, emptyPuzzle, isComplete } from './puzzle';

export interface Entry {
	id: string;
	created: number;
	updated: number;
	puzzle: Puzzle;
	state: PlayState;
	solved: boolean;
	/** Which fact this puzzle earned when it was first solved. */
	fact?: number;
}

/** A puzzle being scanned or edited, before it is saved. */
export interface Draft {
	/** Set when editing a puzzle that is already in the history. */
	id: string | null;
	puzzle: Puzzle;
	/** The straightened photo, for comparing against. */
	photo: string | null;
	/** Cells the scanner was unsure about. */
	unsure: number[];
	/** False when the scanner could not make sense of the region borders. */
	regionsRead: boolean;
	fromScan: boolean;
}

const KEY = 'sudoku.history.v1';
const SETTINGS_KEY = 'sudoku.settings.v1';

function load<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

class Store {
	entries = $state<Entry[]>([]);
	settings = $state({ autoClear: true, autoCheck: false, nextFact: 0 });
	draft = $state<Draft | null>(null);
	loaded = false;

	init() {
		if (this.loaded) return;
		this.loaded = true;
		this.entries = load<Entry[]>(KEY, []).filter(
			(e) => e?.puzzle?.givens?.length === 81 && e?.state?.values?.length === 81
		);
		this.settings = { ...this.settings, ...load(SETTINGS_KEY, {}) };
	}

	private save() {
		try {
			localStorage.setItem(KEY, JSON.stringify(this.entries));
		} catch {
			// Storage full or blocked: the puzzle still works for this visit.
		}
	}

	saveSettings() {
		try {
			localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
		} catch {
			/* ignore */
		}
	}

	get(id: string): Entry | undefined {
		return this.entries.find((e) => e.id === id);
	}

	add(puzzle: Puzzle, state?: PlayState | null): string {
		const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
		const now = Date.now();
		const s = state ?? emptyState();
		this.entries.unshift({
			id,
			created: now,
			updated: now,
			puzzle,
			state: s,
			solved: isComplete(puzzle, s)
		});
		this.save();
		return id;
	}

	/** Add a puzzle under a known id, or replace the copy already here (loading from the shelf). */
	put(id: string, puzzle: Puzzle, state: PlayState | null) {
		const s = state ?? emptyState();
		const now = Date.now();
		const old = this.get(id);
		const entry: Entry = {
			id,
			created: old?.created ?? now,
			updated: now,
			puzzle,
			state: s,
			solved: isComplete(puzzle, s),
			fact: old?.fact
		};
		this.entries = [entry, ...this.entries.filter((e) => e.id !== id)];
		this.save();
	}

	setState(id: string, state: PlayState) {
		const e = this.get(id);
		if (!e) return;
		e.state = state;
		e.updated = Date.now();
		e.solved = isComplete(e.puzzle, state);
		this.save();
	}

	/** Replace the printed puzzle, keeping whatever progress still fits. */
	setPuzzle(id: string, puzzle: Puzzle) {
		const e = this.get(id);
		if (!e) return;
		const state = emptyState();
		for (let i = 0; i < 81; i++) {
			if (puzzle.givens[i]) continue;
			state.values[i] = e.state.values[i];
			state.marks[i] = e.state.marks[i];
		}
		e.puzzle = puzzle;
		e.state = state;
		e.updated = Date.now();
		e.solved = isComplete(puzzle, state);
		this.save();
	}

	/** The fact earned by solving this puzzle; a new one is handed out the first time. */
	awardFact(id: string, total: number): number | null {
		const e = this.get(id);
		if (!e || !total) return null;
		if (e.fact === undefined) {
			e.fact = this.settings.nextFact % total;
			this.settings.nextFact = (this.settings.nextFact + 1) % total;
			this.save();
			this.saveSettings();
		}
		return e.fact % total;
	}

	remove(id: string) {
		this.entries = this.entries.filter((e) => e.id !== id);
		this.save();
	}

	newDraft(partial: Partial<Draft> = {}) {
		this.draft = {
			id: null,
			puzzle: emptyPuzzle(),
			photo: null,
			unsure: [],
			regionsRead: true,
			fromScan: false,
			...partial
		};
	}
}

export const store = new Store();
