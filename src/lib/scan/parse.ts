import {
	type Puzzle,
	BOX_REGIONS,
	I_CELLS,
	isICell,
	normaliseRegions,
	regionsValid,
	sameRegions
} from '../puzzle';
import type { Classifier } from './digits';
import { type Gray, type Pt, blobs, darkMask, percentile, warp } from './image';

export const CELL = 56;
export const MARGIN = 14;
const SIZE = CELL * 9;
const N = SIZE + MARGIN * 2;
const INSET = 6;

export interface ParseResult {
	puzzle: Puzzle;
	/** Cells whose digit the recogniser was not sure of. */
	unsure: number[];
	/** False when the region borders made no sense and need painting by hand. */
	regionsRead: boolean;
	/** Cells whose digit was written in by pen and so left out. */
	penned: number[];
	/** The straightened photo, cropped to the grid's frame. */
	photo: Gray;
}

/** Where the ten lines in one direction really are, starting from where they should be. */
function findLines(mask: Uint8Array, vertical: boolean): number[] {
	const sums = new Float32Array(N);
	for (let y = 0; y < N; y++)
		for (let x = 0; x < N; x++) if (mask[y * N + x]) sums[vertical ? x : y]++;
	const out: number[] = [];
	for (let k = 0; k <= 9; k++) {
		const expected = MARGIN + k * CELL;
		let best = expected;
		let bestScore = SIZE * 0.3 * 3;
		for (let d = -12; d <= 12; d++) {
			const i = expected + d;
			if (i < 1 || i >= N - 1) continue;
			// Prefer the expected spot unless somewhere else is clearly stronger.
			const score = (sums[i - 1] + sums[i] + sums[i + 1]) * (1 - Math.abs(d) * 0.01);
			if (score > bestScore) {
				bestScore = score;
				best = i;
			}
		}
		out.push(best);
	}
	return out;
}

/**
 * Cut the digit (if any) out of one cell and normalise it for the recogniser.
 * Returns null for an empty cell. `inkPixels`, when given, receives where in `g` the digit's ink is.
 */
export function cellPatch(
	g: Gray,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	inkPixels?: number[]
): Float32Array | null {
	const w = x1 - x0;
	const h = y1 - y0;
	if (w < 12 || h < 12) return null;
	const px = new Uint8Array(w * h);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) px[y * w + x] = g.data[(y0 + y) * g.w + x0 + x];
	const paper = percentile(px, 0.8);
	// Darkest level, judged from the middle so a sliver of grid line at the edge doesn't count.
	const mid: number[] = [];
	const mx = Math.round(w * 0.15);
	const my = Math.round(h * 0.15);
	for (let y = my; y < h - my; y++) for (let x = mx; x < w - mx; x++) mid.push(px[y * w + x]);
	const ink = percentile(mid, 0.02);
	if (paper - ink < Math.max(18, paper * 0.22)) return null;

	const cut = ink + (paper - ink) * 0.55;
	const mask = new Uint8Array(w * h);
	for (let i = 0; i < px.length; i++) if (px[i] < cut) mask[i] = 1;
	const labels = new Int32Array(w * h);
	const found = blobs(mask, w, h, labels);
	const touches = (b: (typeof found)[0]) =>
		b.minX === 0 || b.minY === 0 || b.maxX === w - 1 || b.maxY === h - 1;

	let main: (typeof found)[0] | null = null;
	for (const b of found) {
		const cx = (b.minX + b.maxX) / 2 / w;
		const cy = (b.minY + b.maxY) / 2 / h;
		const tall = b.maxY - b.minY + 1;
		const wide = b.maxX - b.minX + 1;
		if (tall < h * 0.3 || b.count < 14) continue;
		if (cx < 0.25 || cx > 0.75 || cy < 0.25 || cy > 0.75) continue;
		// A grid line that strayed into the cell is long, thin and hugs an edge.
		if (touches(b) && (wide < w * 0.12 || tall > h * 0.95)) continue;
		if (!main || b.count > main.count) main = b;
	}
	if (!main) return null;
	if (inkPixels) {
		const id = found.indexOf(main) + 1;
		for (let i = 0; i < labels.length; i++)
			if (labels[i] === id) inkPixels.push((y0 + Math.floor(i / w)) * g.w + x0 + (i % w));
	}

	// Pull in other bits of the same digit (a broken stroke), but nothing touching the edge.
	let bx0 = main.minX;
	let bx1 = main.maxX;
	let by0 = main.minY;
	let by1 = main.maxY;
	for (const b of found) {
		if (b === main || b.count < 4 || touches(b)) continue;
		bx0 = Math.min(bx0, b.minX);
		bx1 = Math.max(bx1, b.maxX);
		by0 = Math.min(by0, b.minY);
		by1 = Math.max(by1, b.maxY);
	}

	const bw = bx1 - bx0 + 1;
	const bh = by1 - by0 + 1;
	const scale = 20 / Math.max(bw, bh);
	const outW = Math.max(1, Math.round(bw * scale));
	const outH = Math.max(1, Math.round(bh * scale));
	const offX = Math.floor((28 - outW) / 2);
	const offY = Math.floor((28 - outH) / 2);
	const patch = new Float32Array(28 * 28);
	const range = paper - ink;
	const inkAt = (x: number, y: number) => {
		x = Math.min(Math.max(x, 0), w - 1);
		y = Math.min(Math.max(y, 0), h - 1);
		const v = (paper - px[y * w + x]) / range;
		return v < 0 ? 0 : v > 1 ? 1 : v;
	};
	for (let y = 0; y < outH; y++)
		for (let x = 0; x < outW; x++) {
			// Average the source pixels this output pixel covers.
			const sx0 = bx0 + (x * bw) / outW;
			const sx1 = bx0 + ((x + 1) * bw) / outW;
			const sy0 = by0 + (y * bh) / outH;
			const sy1 = by0 + ((y + 1) * bh) / outH;
			let sum = 0;
			let n = 0;
			for (let k = 0; k < 3; k++)
				for (let j = 0; j < 3; j++) {
					const fx = sx0 + ((j + 0.5) / 3) * (sx1 - sx0);
					const fy = sy0 + ((k + 0.5) / 3) * (sy1 - sy0);
					sum += inkAt(Math.floor(fx), Math.floor(fy));
					n++;
				}
			patch[(offY + y) * 28 + offX + x] = sum / n;
		}
	return patch;
}

/** How much ink lies on the line between two neighbouring cells, as a width in pixels. */
function wallWidth(g: Gray, vertical: boolean, linePos: number, from: number, to: number, inkLevel: number) {
	const HALF = 10;
	const a = Math.round(from + (to - from) * 0.2);
	const b = Math.round(from + (to - from) * 0.8);
	const profile: number[] = [];
	const column: number[] = [];
	for (let d = -HALF; d <= HALF; d++) {
		column.length = 0;
		for (let t = a; t < b; t++) {
			const x = vertical ? linePos + d : t;
			const y = vertical ? t : linePos + d;
			column.push(g.data[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))]);
		}
		// Median along the line, so a digit poking into the strip is ignored.
		column.sort((p, q) => p - q);
		profile.push(column[column.length >> 1]);
	}
	const side = (k: number) => (profile[k] + profile[k + 1] + profile[k + 2]) / 3;
	const base = Math.min(side(0), side(profile.length - 3));
	let sum = 0;
	for (const v of profile) if (v < base) sum += base - v;
	return sum / Math.max(20, base - inkLevel);
}

/**
 * Work out the regions from how heavy each of the 144 inner walls is. Cells are joined across
 * the lightest walls first, never letting a group pass nine cells, so no fixed cut-off between
 * "thin" and "thick" is needed.
 */
export function regionsFromWidths(right: number[], down: number[]): number[] {
	const edges: { a: number; b: number; w: number }[] = [];
	for (let r = 0; r < 9; r++)
		for (let c = 0; c < 8; c++) edges.push({ a: r * 9 + c, b: r * 9 + c + 1, w: right[r * 8 + c] });
	for (let r = 0; r < 8; r++)
		for (let c = 0; c < 9; c++) edges.push({ a: r * 9 + c, b: (r + 1) * 9 + c, w: down[r * 9 + c] });
	edges.sort((p, q) => p.w - q.w);
	const parent = Array.from({ length: 81 }, (_, i) => i);
	const size = new Array(81).fill(1);
	const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
	for (const e of edges) {
		const a = find(e.a);
		const b = find(e.b);
		if (a === b || size[a] + size[b] > 9) continue;
		parent[a] = b;
		size[b] += size[a];
	}
	return normaliseRegions(parent.map((_, i) => find(i)));
}

/**
 * Tell pen from print by colour. Each entry of `tones` is a digit's ink colour relative to the
 * paper around it (red, green, blue, each 0-1), or null for an empty cell. Print is all one
 * colour; if the digits fall into two clearly different colours, the lighter group is taken to
 * be somebody's pen. Returns the cells in that group.
 */
export function pennedCells(tones: (number[] | null)[]): number[] {
	const cells: number[] = [];
	tones.forEach((t, i) => t && cells.push(i));
	if (cells.length < 4) return [];
	// Hue only: how far red and blue each sit from green.
	const pt = cells.map((i) => [tones[i]![0] - tones[i]![1], tones[i]![2] - tones[i]![1]]);
	const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
	const mean = (ps: number[][]) => [
		ps.reduce((s, p) => s + p[0], 0) / ps.length,
		ps.reduce((s, p) => s + p[1], 0) / ps.length
	];
	const far = (from: number[]) => pt.reduce((best, p) => (dist(p, from) > dist(best, from) ? p : best));
	let a = far(mean(pt));
	let b = far(a);
	let side: boolean[] = [];
	for (let round = 0; round < 12; round++) {
		side = pt.map((p) => dist(p, a) <= dist(p, b));
		const as = pt.filter((_, k) => side[k]);
		const bs = pt.filter((_, k) => !side[k]);
		if (!as.length || !bs.length) return [];
		a = mean(as);
		b = mean(bs);
	}
	const spread =
		pt.reduce((s, p, k) => s + dist(p, side[k] ? a : b), 0) / pt.length;
	if (dist(a, b) < 0.12 || dist(a, b) < spread * 3.5) return [];
	const darkness = (inA: boolean) => {
		const group = cells.filter((_, k) => side[k] === inA);
		return group.reduce((s, i) => s + tones[i]![0] + tones[i]![1] + tones[i]![2], 0) / group.length;
	};
	const pen = darkness(true) > darkness(false);
	return cells.filter((_, k) => side[k] === pen);
}

/**
 * Read the puzzle inside `corners`. `colour` is the photo's red, green and blue planes; with it,
 * digits written in by pen are told from the printed ones and left out.
 */
export function parseGrid(
	full: Gray,
	corners: Pt[],
	classify: Classifier,
	colour?: Gray[]
): ParseResult {
	const g = warp(full, corners, SIZE, MARGIN);
	const planes = colour?.map((c) => warp(c, corners, SIZE, MARGIN));
	const mask = darkMask(g, 14, 0.9);
	const xs = findLines(mask, true);
	const ys = findLines(mask, false);

	// Digits.
	const givens = new Array(81).fill(0);
	const unsure: number[] = [];
	const paperLevel = new Array(81).fill(255);
	const tones: (number[] | null)[] = new Array(81).fill(null);
	for (let r = 0; r < 9; r++)
		for (let c = 0; c < 9; c++) {
			const i = r * 9 + c;
			const x0 = xs[c] + INSET;
			const x1 = xs[c + 1] - INSET;
			const y0 = ys[r] + INSET;
			const y1 = ys[r + 1] - INSET;
			const levels: number[] = [];
			for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) levels.push(g.data[y * N + x]);
			if (levels.length) paperLevel[i] = percentile(levels, 0.8);
				const ink: number[] = [];
			const patch = cellPatch(g, x0, y0, x1, y1, ink);
			if (!patch) continue;
			if (planes && ink.length) {
				// The darker half of the digit's ink against the lighter part of the cell.
				ink.sort((p, q) => g.data[p] - g.data[q]);
				const core = ink.slice(0, Math.max(1, ink.length >> 1));
				const paperCut = percentile(levels, 0.6);
				tones[i] = planes.map((pl) => {
					let inkSum = 0;
					for (const p of core) inkSum += pl.data[p];
					let paperSum = 0;
					let n = 0;
					for (let y = y0; y < y1; y++)
						for (let x = x0; x < x1; x++)
							if (g.data[y * N + x] >= paperCut) {
								paperSum += pl.data[y * N + x];
								n++;
							}
					return inkSum / core.length / Math.max(1, paperSum / Math.max(1, n));
				});
			}
			const { digit, confidence } = classify(patch);
			givens[i] = digit;
			if (digit === 0 || confidence < 0.85) unsure.push(i);
		}

	const penned = pennedCells(tones);
	for (const i of penned) givens[i] = 0;
	const pennedSet = new Set(penned);
	for (let k = unsure.length - 1; k >= 0; k--) if (pennedSet.has(unsure[k])) unsure.splice(k, 1);

	// Walls.
	const inkLevel = percentile(g.data, 0.02);
	const right: number[] = [];
	const down: number[] = [];
	for (let r = 0; r < 9; r++)
		for (let c = 0; c < 8; c++)
			right.push(wallWidth(g, true, xs[c + 1], ys[r], ys[r + 1], inkLevel));
	for (let r = 0; r < 8; r++)
		for (let c = 0; c < 9; c++)
			down.push(wallWidth(g, false, ys[r + 1], xs[c], xs[c + 1], inkLevel));

	let regions = regionsFromWidths(right, down);
	let regionsRead = true;
	let variant: Puzzle['variant'];
	if (regionsValid(regions)) {
		variant = sameRegions(regions, BOX_REGIONS) ? 'classic' : 'jigsaw';
	} else {
		// Is it at least heavier along the usual box lines than elsewhere?
		let onBox = 0;
		let offBox = 0;
		for (let r = 0; r < 9; r++)
			for (let c = 0; c < 8; c++) {
				if (c % 3 === 2) onBox += right[r * 8 + c] / 36;
				else offBox += right[r * 8 + c] / 108;
			}
		for (let r = 0; r < 8; r++)
			for (let c = 0; c < 9; c++) {
				if (r % 3 === 2) onBox += down[r * 9 + c] / 36;
				else offBox += down[r * 9 + c] / 108;
			}
		if (onBox > offBox * 1.4) variant = 'classic';
		else {
			variant = 'jigsaw';
			regionsRead = false;
		}
	}
	if (variant === 'classic') regions = [...BOX_REGIONS];

	// The shaded "i": each of its cells is darker than its unshaded neighbours, and little else is.
	if (variant === 'classic') {
		const darker = (i: number) => {
			const r = Math.floor(i / 9);
			const c = i % 9;
			let sum = 0;
			let n = 0;
			for (const [dr, dc] of [
				[0, 1],
				[0, -1],
				[1, 0],
				[-1, 0]
			]) {
				const rr = r + dr;
				const cc = c + dc;
				if (rr < 0 || rr > 8 || cc < 0 || cc > 8 || isICell(rr * 9 + cc)) continue;
				sum += paperLevel[rr * 9 + cc];
				n++;
			}
			return n > 0 && paperLevel[i] < (sum / n) * 0.94;
		};
		const inI = I_CELLS.filter(darker).length;
		let outside = 0;
		for (let i = 0; i < 81; i++) if (!isICell(i) && darker(i)) outside++;
		if (inI >= 7 && outside <= 6) variant = 'idoku';
	}

	// Crop the straightened photo to the frame for showing next to the result.
	const photo = new Uint8Array(SIZE * SIZE);
	for (let y = 0; y < SIZE; y++)
		photo.set(g.data.subarray((y + MARGIN) * N + MARGIN, (y + MARGIN) * N + MARGIN + SIZE), y * SIZE);

	return {
		puzzle: { variant, givens, regions },
		unsure,
		regionsRead,
		penned,
		photo: { w: SIZE, h: SIZE, data: photo }
	};
}
