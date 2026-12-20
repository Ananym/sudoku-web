import { type Gray, type Pt, blobs, darkMask, quadArea, shrink, warp } from './image';

/**
 * How grid-like a straightened square looks: the share of the 20 expected lines (10 across,
 * 10 down) that are really there.
 */
export function gridness(g: Gray, corners: Pt[]): number {
	const CELL = 24;
	const M = 6;
	const size = CELL * 9;
	const w = warp(g, corners, size, M);
	// No blur here: at this size a thin rule is under a pixel wide and blurring would lose it.
	const mask = darkMask(w, 10, 0.93, false);
	const n = w.w;
	// A ruled line is one long unbroken run of ink. Lines of text are not: they have gaps between
	// words, so they must not count however dark the row is overall.
	const longestRun = (i: number, vertical: boolean) => {
		let best = 0;
		let run = 0;
		let gap = 0;
		for (let t = M; t < n - M; t++) {
			let dark = false;
			for (let d = -1; d <= 1 && !dark; d++)
				dark = !!mask[vertical ? t * n + i + d : (i + d) * n + t];
			if (dark) {
				run += gap + 1;
				gap = 0;
				if (run > best) best = run;
			} else if (++gap > 2) {
				run = 0;
				gap = 0;
			}
		}
		return best;
	};
	let found = 0;
	for (const vertical of [false, true])
		for (let k = 0; k <= 9; k++) {
			const e = M + k * CELL;
			let best = 0;
			for (let d = -5; d <= 5; d++) {
				const i = e + d;
				if (i < 1 || i >= n - 1) continue;
				best = Math.max(best, longestRun(i, vertical));
			}
			if (best >= size * 0.75) found++;
		}
	return found / 20;
}

/**
 * Find the puzzle in a photo. Returns its corners (top-left, top-right, bottom-right,
 * bottom-left) in the coordinates of `full`, or null when nothing grid-like is there.
 *
 * The outer frame and inner lines of a printed grid join into one big connected shape, which is
 * usually the largest such shape in the photo.
 */
export function detectGrid(full: Gray): { corners: Pt[]; score: number } | null {
	const { gray, scale } = shrink(full, 720);
	const { w, h } = gray;
	const mask = darkMask(gray, Math.round(Math.max(w, h) / 36), 0.9);
	const minSide = Math.min(w, h) * 0.18;

	const candidates = blobs(mask, w, h)
		.filter((b) => b.maxX - b.minX >= minSide && b.maxY - b.minY >= minSide)
		.map((b) => {
			const area = quadArea(b.corners);
			const sides = b.corners.map((p, i) => {
				const q = b.corners[(i + 1) % 4];
				return Math.hypot(p.x - q.x, p.y - q.y);
			});
			return { b, area, squareness: Math.min(...sides) / Math.max(...sides) };
		})
		.filter(
			(c) =>
				c.area >= minSide * minSide &&
				c.squareness > 0.45 &&
				c.b.count / c.area < 0.6 &&
				c.b.count / c.area > 0.02
		)
		.sort((a, b) => b.area - a.area)
		.slice(0, 6);

	let best: { corners: Pt[]; score: number } | null = null;
	for (const c of candidates) {
		const corners = c.b.corners.map((p) => ({ x: (p.x + 0.5) / scale, y: (p.y + 0.5) / scale }));
		const score = gridness(full, corners);
		if (!best || score > best.score + 0.001) best = { corners, score };
		if (score >= 0.9) break;
	}
	return best;
}
