import { describe, expect, it } from 'vitest';
import {
	type Puzzle,
	BOX_REGIONS,
	emptyState,
	isComplete,
	regionsValid,
	regionsFromWalls,
	wallsFromRegions,
	givenConflicts
} from '../src/lib/puzzle';
import { solve, countSolutions, check } from '../src/lib/solver';
import { encode, decode } from '../src/lib/codec';

const parse = (rows: string[]) => rows.join('').split('').map((ch) => (ch === '.' ? 0 : +ch));

// The example iDoku published by Clarity Media.
const IDOKU = parse([
	'.9....4..',
	'.27..8.1.',
	'..34....8',
	'..1.45..3',
	'..8...5..',
	'7..81.6..',
	'1....49..',
	'.8.3..15.',
	'..9....3.'
]);

const CLASSIC = parse([
	'53..7....',
	'6..195...',
	'.98....6.',
	'8...6...3',
	'4..8.3..1',
	'7...2...6',
	'.6....28.',
	'...419..5',
	'....8..79'
]);

// A jigsaw layout: nine connected regions of nine cells.
const JIGSAW_REGIONS = parse([
	'000011222',
	'000111222',
	'001111222',
	'333444555',
	'333444555',
	'336444555',
	'366777888',
	'666777888',
	'666777888'
]);

describe('puzzle', () => {
	it('validates regions', () => {
		expect(regionsValid(BOX_REGIONS)).toBe(true);
		expect(regionsValid(JIGSAW_REGIONS)).toBe(true);
		const bad = [...BOX_REGIONS];
		bad[0] = 1;
		expect(regionsValid(bad)).toBe(false);
	});
	it('round-trips regions through walls', () => {
		const { right, down } = wallsFromRegions(JIGSAW_REGIONS);
		expect(right.length).toBe(72);
		expect(down.length).toBe(72);
		expect(regionsFromWalls(right, down)).toEqual(JIGSAW_REGIONS);
	});
	it('spots clashing givens', () => {
		const g = [...CLASSIC];
		g[1] = 5;
		const bad = givenConflicts({ variant: 'classic', givens: g, regions: BOX_REGIONS });
		expect(bad.has(0) && bad.has(1)).toBe(true);
	});
});

describe('solver', () => {
	it('solves a classic puzzle uniquely', () => {
		const p: Puzzle = { variant: 'classic', givens: CLASSIC, regions: BOX_REGIONS };
		const r = solve(p, p.givens, 2);
		expect(r.solutions.length).toBe(1);
		expect(r.solutions[0].slice(0, 9).join('')).toBe('534678912');
		const s = emptyState();
		r.solutions[0].forEach((d, i) => (s.values[i] = p.givens[i] ? 0 : d));
		expect(isComplete(p, s)).toBe(true);
	});
	it('needs the i region to make the iDoku example unique', () => {
		expect(countSolutions({ variant: 'idoku', givens: IDOKU, regions: BOX_REGIONS })).toBe('one');
		expect(countSolutions({ variant: 'classic', givens: IDOKU, regions: BOX_REGIONS })).toBe(
			'many'
		);
	});
	it('reports no solution', () => {
		const g = [...CLASSIC];
		g[2] = 7; // clashes with the 7 in the same row
		expect(countSolutions({ variant: 'classic', givens: g, regions: BOX_REGIONS })).toBe('none');
	});
	it('handles an empty jigsaw quickly', () => {
		const p: Puzzle = { variant: 'jigsaw', givens: new Array(81).fill(0), regions: JIGSAW_REGIONS };
		expect(countSolutions(p)).toBe('many');
	});
	it('checks placed digits against every solution', () => {
		const p: Puzzle = { variant: 'classic', givens: CLASSIC, regions: BOX_REGIONS };
		const s = emptyState();
		s.values[2] = 4; // right
		s.values[3] = 2; // wrong, should be 6
		const res = check(p, s);
		expect(res.unsolvable).toBe(false);
		expect([...res.wrong]).toEqual([3]);
	});
	it('accepts either branch of a two-solution puzzle', () => {
		const p: Puzzle = { variant: 'classic', givens: CLASSIC, regions: BOX_REGIONS };
		const full = solve(p, p.givens, 1).solutions[0];
		// Remove enough to allow several solutions, then place a digit from a different one.
		const loose: Puzzle = { ...p, givens: full.map((d, i) => (i % 3 === 0 ? d : 0)) };
		const many = solve(loose, loose.givens, 5).solutions;
		expect(many.length).toBeGreaterThan(1);
		const other = many.find((m) => m.some((d, i) => d !== many[0][i]))!;
		const cell = other.findIndex((d, i) => d !== many[0][i]);
		const s = emptyState();
		s.values[cell] = other[cell];
		expect(check(loose, s).wrong.size).toBe(0);
	});
});

describe('codec', () => {
	it('round-trips each variant', () => {
		const puzzles: Puzzle[] = [
			{ variant: 'classic', givens: CLASSIC, regions: BOX_REGIONS },
			{ variant: 'idoku', givens: IDOKU, regions: BOX_REGIONS },
			{ variant: 'jigsaw', givens: CLASSIC, regions: JIGSAW_REGIONS }
		];
		for (const p of puzzles) {
			const text = encode(p);
			const back = decode(text);
			expect(back.puzzle).toEqual(p);
			expect(back.state).toBeNull();
			console.log(p.variant, text.length, text);
		}
	});
	it('round-trips state and stays short', () => {
		const p: Puzzle = { variant: 'jigsaw', givens: CLASSIC, regions: JIGSAW_REGIONS };
		const s = emptyState();
		for (let i = 0; i < 81; i++) {
			if (p.givens[i]) continue;
			if (i % 2) s.values[i] = (i % 9) + 1;
			else s.marks[i] = (i * 37) % 512;
		}
		const text = encode(p, s);
		const back = decode(text);
		expect(back.puzzle).toEqual(p);
		expect(back.state).toEqual(s);
		// Worst case: every empty cell fully pencilled.
		const worst = emptyState();
		for (let i = 0; i < 81; i++) if (!p.givens[i]) worst.marks[i] = 511;
		const long = encode(p, worst);
		expect(decode(long).state).toEqual(worst);
		console.log('with state', text.length, 'worst', long.length);
		expect(long.length).toBeLessThan(250);
	});
	it('rejects rubbish', () => {
		expect(() => decode('!!!')).toThrow();
		expect(() => decode('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz')).toThrow();
	});
});
