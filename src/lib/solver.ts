import { type Puzzle, type PlayState, peers, units } from './puzzle';

const ALL = 0b111111111;
const popcount = (m: number) => {
	let n = 0;
	while (m) {
		m &= m - 1;
		n++;
	}
	return n;
};

export interface SolveResult {
	/** Solutions found, at most `limit`. */
	solutions: number[][];
	/** True when the search gave up before finishing. */
	gaveUp: boolean;
}

/**
 * Backtracking search, always branching on the cell with the fewest candidates.
 * `grid` is 81 cells with 0 for empty.
 */
export function solve(p: Puzzle, grid: number[], limit = 2, maxNodes = 200000): SolveResult {
	const peerList = peers(p);
	const unitList = units(p);
	const cand = new Array<number>(81).fill(ALL);
	const val = new Array<number>(81).fill(0);
	const solutions: number[][] = [];
	let nodes = 0;
	let gaveUp = false;

	// Returns the list of cells whose candidates were changed, or null on contradiction.
	function place(i: number, d: number, trail: number[]): boolean {
		const bit = 1 << (d - 1);
		val[i] = d;
		for (const j of peerList[i]) {
			if (val[j] === 0 && cand[j] & bit) {
				cand[j] &= ~bit;
				trail.push(j, bit);
				if (cand[j] === 0) return false;
			} else if (val[j] === d) return false;
		}
		return true;
	}

	function undo(i: number, trail: number[]) {
		val[i] = 0;
		for (let k = trail.length - 2; k >= 0; k -= 2) cand[trail[k]] |= trail[k + 1];
	}

	for (let i = 0; i < 81; i++) {
		const d = grid[i];
		if (!d) continue;
		if (!(cand[i] & (1 << (d - 1))) || !place(i, d, [])) return { solutions, gaveUp };
	}

	function search(): void {
		if (solutions.length >= limit || gaveUp) return;
		if (++nodes > maxNodes) {
			gaveUp = true;
			return;
		}
		// Most constrained cell.
		let best = -1;
		let bestN = 10;
		for (let i = 0; i < 81; i++) {
			if (val[i]) continue;
			const n = popcount(cand[i]);
			if (n < bestN) {
				bestN = n;
				best = i;
				if (n <= 1) break;
			}
		}
		if (best === -1) {
			solutions.push([...val]);
			return;
		}
		// A digit with only one home in some unit is a cheaper branch than a two-way cell.
		let cells: number[] | null = null;
		let digit = 0;
		if (bestN > 1) {
			outer: for (const u of unitList) {
				for (let d = 1; d <= 9; d++) {
					const bit = 1 << (d - 1);
					let present = false;
					const homes: number[] = [];
					for (const i of u) {
						if (val[i] === d) {
							present = true;
							break;
						}
						if (!val[i] && cand[i] & bit) homes.push(i);
					}
					if (present) continue;
					if (homes.length === 0) return;
					if (homes.length < bestN) {
						bestN = homes.length;
						cells = homes;
						digit = d;
						if (bestN === 1) break outer;
					}
				}
			}
		}
		if (cells) {
			for (const i of cells) {
				const trail: number[] = [];
				if (place(i, digit, trail)) search();
				undo(i, trail);
				if (solutions.length >= limit || gaveUp) return;
			}
			return;
		}
		const options = cand[best];
		for (let d = 1; d <= 9; d++) {
			if (!(options & (1 << (d - 1)))) continue;
			const trail: number[] = [];
			if (place(best, d, trail)) search();
			undo(best, trail);
			if (solutions.length >= limit || gaveUp) return;
		}
	}

	search();
	return { solutions, gaveUp };
}

export type SolutionCount = 'none' | 'one' | 'many' | 'unknown';

export function countSolutions(p: Puzzle): SolutionCount {
	const r = solve(p, p.givens, 2);
	if (r.solutions.length >= 2) return 'many';
	if (r.gaveUp) return 'unknown';
	return r.solutions.length === 1 ? 'one' : 'none';
}

export interface CheckResult {
	/** The puzzle as printed has no solution at all (probably a bad scan). */
	unsolvable: boolean;
	/** Placed digits that cannot be part of any solution. */
	wrong: Set<number>;
}

/**
 * A placed digit is wrong when no solution of the printed puzzle has that digit in that cell.
 * This holds up when a puzzle has more than one solution.
 */
export function check(p: Puzzle, s: PlayState): CheckResult {
	const wrong = new Set<number>();
	const base = solve(p, p.givens, 1);
	if (base.solutions.length === 0) return { unsolvable: !base.gaveUp, wrong };
	const known = [base.solutions[0]];
	for (let i = 0; i < 81; i++) {
		const d = s.values[i];
		if (!d || p.givens[i]) continue;
		if (known.some((sol) => sol[i] === d)) continue;
		const grid = [...p.givens];
		grid[i] = d;
		const r = solve(p, grid, 1);
		if (r.solutions.length) known.push(r.solutions[0]);
		else if (!r.gaveUp) wrong.add(i);
	}
	return { unsolvable: false, wrong };
}
