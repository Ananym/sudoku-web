export type Variant = 'classic' | 'jigsaw' | 'idoku';
export const VARIANTS: Variant[] = ['classic', 'jigsaw', 'idoku'];

export interface Puzzle {
	variant: Variant;
	/** 81 cells, row-major. 0 = empty, 1-9 = printed digit. */
	givens: number[];
	/** 81 cells, the id (0-8) of the nine-cell region each cell belongs to. */
	regions: number[];
}

export interface PlayState {
	/** 81 cells. 0 = nothing placed. Given cells stay 0 here. */
	values: number[];
	/** 81 cells. Bit (d-1) set = digit d is pencilled in. */
	marks: number[];
}

export const idx = (r: number, c: number) => r * 9 + c;

/** The standard 3x3 boxes. */
export const BOX_REGIONS: number[] = Array.from(
	{ length: 81 },
	(_, i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3)
);

/**
 * The extra region of the i paper's iDoku: a lower-case "i" in the middle of the grid.
 * The dot (row 2) is not connected to the stem.
 */
export const I_CELLS: number[] = [
	idx(1, 4),
	idx(3, 3),
	idx(3, 4),
	idx(4, 4),
	idx(5, 4),
	idx(6, 4),
	idx(7, 3),
	idx(7, 4),
	idx(7, 5)
];
const I_SET = new Set(I_CELLS);
export const isICell = (i: number) => I_SET.has(i);

export function emptyPuzzle(variant: Variant = 'classic'): Puzzle {
	return { variant, givens: new Array(81).fill(0), regions: [...BOX_REGIONS] };
}

export function emptyState(): PlayState {
	return { values: new Array(81).fill(0), marks: new Array(81).fill(0) };
}

/** True when the regions are exactly nine groups of nine cells. */
export function regionsValid(regions: number[]): boolean {
	if (regions.length !== 81) return false;
	const counts = new Array(9).fill(0);
	for (const r of regions) {
		if (!Number.isInteger(r) || r < 0 || r > 8) return false;
		counts[r]++;
	}
	return counts.every((n) => n === 9);
}

/** Every group of nine cells that must hold 1-9 once. */
export function units(p: Puzzle): number[][] {
	const out: number[][] = [];
	for (let r = 0; r < 9; r++) out.push(Array.from({ length: 9 }, (_, c) => idx(r, c)));
	for (let c = 0; c < 9; c++) out.push(Array.from({ length: 9 }, (_, r) => idx(r, c)));
	const regs: number[][] = Array.from({ length: 9 }, () => []);
	p.regions.forEach((reg, i) => regs[reg]?.push(i));
	out.push(...regs);
	if (p.variant === 'idoku') out.push([...I_CELLS]);
	return out;
}

/** For each cell, the other cells that share a unit with it. */
export function peers(p: Puzzle): number[][] {
	const sets: Set<number>[] = Array.from({ length: 81 }, () => new Set());
	for (const u of units(p)) for (const a of u) for (const b of u) if (a !== b) sets[a].add(b);
	return sets.map((s) => [...s]);
}

/** Givens and placed digits merged into one grid. */
export function merged(p: Puzzle, s: PlayState): number[] {
	return p.givens.map((g, i) => g || s.values[i]);
}

export function isComplete(p: Puzzle, s: PlayState): boolean {
	const grid = merged(p, s);
	if (grid.some((v) => v === 0)) return false;
	return units(p).every((u) => {
		let mask = 0;
		for (const i of u) mask |= 1 << grid[i];
		return mask === 0b1111111110;
	});
}

/** Pairs of given cells that break a rule. Used to warn about a bad scan. */
export function givenConflicts(p: Puzzle): Set<number> {
	const bad = new Set<number>();
	for (const u of units(p)) {
		const seen = new Map<number, number>();
		for (const i of u) {
			const d = p.givens[i];
			if (!d) continue;
			const prev = seen.get(d);
			if (prev !== undefined) {
				bad.add(prev);
				bad.add(i);
			} else seen.set(d, i);
		}
	}
	return bad;
}

/**
 * Region ids from the walls between cells.
 * `right[r*8+c]` is the wall between (r,c) and (r,c+1); `down[r*9+c]` between (r,c) and (r+1,c).
 * Ids are numbered in reading order of each region's first cell.
 */
export function regionsFromWalls(right: boolean[], down: boolean[]): number[] {
	const out = new Array(81).fill(-1);
	let next = 0;
	for (let start = 0; start < 81; start++) {
		if (out[start] !== -1) continue;
		const id = next++;
		const stack = [start];
		out[start] = id;
		while (stack.length) {
			const i = stack.pop()!;
			const r = Math.floor(i / 9);
			const c = i % 9;
			const tryGo = (j: number, wall: boolean) => {
				if (!wall && out[j] === -1) {
					out[j] = id;
					stack.push(j);
				}
			};
			if (c < 8) tryGo(i + 1, right[r * 8 + c]);
			if (c > 0) tryGo(i - 1, right[r * 8 + c - 1]);
			if (r < 8) tryGo(i + 9, down[r * 9 + c]);
			if (r > 0) tryGo(i - 9, down[(r - 1) * 9 + c]);
		}
	}
	return out;
}

export function wallsFromRegions(regions: number[]): { right: boolean[]; down: boolean[] } {
	const right: boolean[] = [];
	const down: boolean[] = [];
	for (let r = 0; r < 9; r++)
		for (let c = 0; c < 8; c++) right.push(regions[idx(r, c)] !== regions[idx(r, c + 1)]);
	for (let r = 0; r < 8; r++)
		for (let c = 0; c < 9; c++) down.push(regions[idx(r, c)] !== regions[idx(r + 1, c)]);
	return { right, down };
}

/** Renumber region ids in reading order so equal partitions compare equal. */
export function normaliseRegions(regions: number[]): number[] {
	const map = new Map<number, number>();
	return regions.map((r) => {
		if (!map.has(r)) map.set(r, map.size);
		return map.get(r)!;
	});
}

export function sameRegions(a: number[], b: number[]): boolean {
	const na = normaliseRegions(a);
	const nb = normaliseRegions(b);
	return na.every((v, i) => v === nb[i]);
}
