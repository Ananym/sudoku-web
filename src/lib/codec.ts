/**
 * Puzzle <-> short URL-safe string.
 *
 * Everything is packed into one big number in mixed radix: each field takes exactly as much room
 * as it has possible values, so nothing is wasted on byte or character boundaries. The number is
 * then written in base64url.
 *
 * Field order:
 *   version (radix 4), variant (3), has-state (2)
 *   81 x is-given (2), then each given digit - 1 (9)
 *   jigsaw only: 72 right-walls (2), 72 down-walls (2)
 *   with state: per non-given cell, placed digit or 0 (10); then per still-empty cell,
 *               has-marks (2) and, if so, the 9-bit marks mask - 1 (511)
 */
import {
	type Puzzle,
	type PlayState,
	type Variant,
	VARIANTS,
	BOX_REGIONS,
	emptyState,
	regionsFromWalls,
	regionsValid,
	wallsFromRegions
} from './puzzle';

const VERSION = 0;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

class Packer {
	private fields: [number, number][] = [];
	put(value: number, radix: number) {
		if (value < 0 || value >= radix) throw new Error('value out of range');
		this.fields.push([value, radix]);
	}
	finish(): string {
		let n = 0n;
		for (let k = this.fields.length - 1; k >= 0; k--) {
			const [v, r] = this.fields[k];
			n = n * BigInt(r) + BigInt(v);
		}
		let out = '';
		while (n > 0n) {
			out += B64[Number(n & 63n)];
			n >>= 6n;
		}
		return out || 'A';
	}
}

class Unpacker {
	private n = 0n;
	constructor(text: string) {
		for (let k = text.length - 1; k >= 0; k--) {
			const v = B64.indexOf(text[k]);
			if (v < 0) throw new Error('bad character in link');
			this.n = (this.n << 6n) | BigInt(v);
		}
	}
	take(radix: number): number {
		const r = BigInt(radix);
		const v = Number(this.n % r);
		this.n /= r;
		return v;
	}
	get done() {
		return this.n === 0n;
	}
}

export function encode(p: Puzzle, s?: PlayState): string {
	const w = new Packer();
	w.put(VERSION, 4);
	w.put(VARIANTS.indexOf(p.variant), 3);
	w.put(s ? 1 : 0, 2);
	for (const g of p.givens) w.put(g ? 1 : 0, 2);
	for (const g of p.givens) if (g) w.put(g - 1, 9);
	if (p.variant === 'jigsaw') {
		const { right, down } = wallsFromRegions(p.regions);
		for (const b of right) w.put(b ? 1 : 0, 2);
		for (const b of down) w.put(b ? 1 : 0, 2);
	}
	if (s) {
		for (let i = 0; i < 81; i++) if (!p.givens[i]) w.put(s.values[i], 10);
		for (let i = 0; i < 81; i++) {
			if (p.givens[i] || s.values[i]) continue;
			const m = s.marks[i] & 511;
			w.put(m ? 1 : 0, 2);
			if (m) w.put(m - 1, 511);
		}
	}
	return w.finish();
}

export function decode(text: string): { puzzle: Puzzle; state: PlayState | null } {
	const r = new Unpacker(text);
	if (r.take(4) !== VERSION) throw new Error('This link was made by a newer version of the app.');
	const variant: Variant | undefined = VARIANTS[r.take(3)];
	if (!variant) throw new Error('bad variant');
	const hasState = r.take(2) === 1;
	const isGiven: boolean[] = [];
	for (let i = 0; i < 81; i++) isGiven.push(r.take(2) === 1);
	const givens = isGiven.map((g) => (g ? r.take(9) + 1 : 0));
	let regions = [...BOX_REGIONS];
	if (variant === 'jigsaw') {
		const right: boolean[] = [];
		const down: boolean[] = [];
		for (let i = 0; i < 72; i++) right.push(r.take(2) === 1);
		for (let i = 0; i < 72; i++) down.push(r.take(2) === 1);
		regions = regionsFromWalls(right, down);
		if (!regionsValid(regions)) throw new Error('bad regions');
	}
	let state: PlayState | null = null;
	if (hasState) {
		state = emptyState();
		for (let i = 0; i < 81; i++) if (!givens[i]) state.values[i] = r.take(10);
		for (let i = 0; i < 81; i++) {
			if (givens[i] || state.values[i]) continue;
			if (r.take(2) === 1) state.marks[i] = r.take(511) + 1;
		}
	}
	if (!r.done) throw new Error('link has extra data');
	return { puzzle: { variant, givens, regions }, state };
}
