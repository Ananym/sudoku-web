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

export interface Found {
	/** Top-left, top-right, bottom-right, bottom-left, in the coordinates of the photo. */
	corners: Pt[];
	/** 0-1, how grid-like it looks. */
	score: number;
}

function inside(p: Pt, quad: Pt[]): boolean {
	let sign = 0;
	for (let i = 0; i < 4; i++) {
		const a = quad[i];
		const b = quad[(i + 1) % 4];
		const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
		if (cross !== 0) {
			if (sign && Math.sign(cross) !== sign) return false;
			sign = Math.sign(cross);
		}
	}
	return true;
}
export const centre = (q: Pt[]): Pt => ({
	x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4,
	y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4
});
export { inside as insideQuad };

/**
 * Find the puzzles in a photo, best first. A newspaper page often has two or three together.
 *
 * The outer frame and inner lines of a printed grid join into one big connected shape, so each
 * big, squarish connected shape is tried.
 */
export function detectGrids(full: Gray): Found[] {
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
		.slice(0, 10);

	const scored = candidates
		.map((c) => {
			const corners = c.b.corners.map((p) => ({ x: (p.x + 0.5) / scale, y: (p.y + 0.5) / scale }));
			return { corners, score: gridness(full, corners) };
		})
		.sort((a, b) => b.score - a.score);
	// Drop anything lying over a better find.
	const out: Found[] = [];
	for (const f of scored)
		if (!out.some((o) => inside(centre(f.corners), o.corners) || inside(centre(o.corners), f.corners)))
			out.push(f);
	return out;
}

/** The most grid-like thing in the photo, or null when there is nothing to go on. */
export function detectGrid(full: Gray): Found | null {
	return detectGrids(full)[0] ?? null;
}
