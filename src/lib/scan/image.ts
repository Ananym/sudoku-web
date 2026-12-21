/** Small image-processing toolkit. Plain arrays only, so it runs in the browser and in tests. */

export interface Img {
	w: number;
	h: number;
	/** RGBA, 4 bytes per pixel. */
	data: Uint8ClampedArray | Uint8Array;
}
export interface Gray {
	w: number;
	h: number;
	data: Uint8Array;
}
export interface Pt {
	x: number;
	y: number;
}

export function toGray(img: Img): Gray {
	const out = new Uint8Array(img.w * img.h);
	const d = img.data;
	for (let i = 0, j = 0; i < out.length; i++, j += 4)
		out[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
	return { w: img.w, h: img.h, data: out };
}

/** The red, green and blue of a picture as three separate grey pictures. */
export function toPlanes(img: Img): Gray[] {
	const n = img.w * img.h;
	return [0, 1, 2].map((k) => {
		const data = new Uint8Array(n);
		for (let i = 0; i < n; i++) data[i] = img.data[i * 4 + k];
		return { w: img.w, h: img.h, data };
	});
}

/** Shrink by averaging so the longer side is at most `maxDim`. Returns the scale applied. */
export function shrink(g: Gray, maxDim: number): { gray: Gray; scale: number } {
	const scale = Math.min(1, maxDim / Math.max(g.w, g.h));
	if (scale === 1) return { gray: g, scale };
	const w = Math.max(1, Math.round(g.w * scale));
	const h = Math.max(1, Math.round(g.h * scale));
	const out = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) {
		const y0 = Math.floor((y * g.h) / h);
		const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * g.h) / h));
		for (let x = 0; x < w; x++) {
			const x0 = Math.floor((x * g.w) / w);
			const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * g.w) / w));
			let sum = 0;
			for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) sum += g.data[yy * g.w + xx];
			out[y * w + x] = sum / ((y1 - y0) * (x1 - x0));
		}
	}
	return { gray: { w, h, data: out }, scale };
}

/** Summed-area table, (w+1) x (h+1). */
function integral(g: Gray): Float64Array {
	const W = g.w + 1;
	const out = new Float64Array(W * (g.h + 1));
	for (let y = 0; y < g.h; y++) {
		let row = 0;
		for (let x = 0; x < g.w; x++) {
			row += g.data[y * g.w + x];
			out[(y + 1) * W + x + 1] = out[y * W + x + 1] + row;
		}
	}
	return out;
}

/**
 * Mark pixels that are darker than their surroundings: 1 where the pixel (lightly blurred, unless
 * `blur` is off) is below `ratio` times the mean of the square of the given radius around it.
 */
export function darkMask(g: Gray, radius: number, ratio: number, blur = true): Uint8Array {
	const { w, h } = g;
	const W = w + 1;
	const sat = integral(g);
	const box = (x0: number, y0: number, x1: number, y1: number) => {
		x0 = Math.max(0, x0);
		y0 = Math.max(0, y0);
		x1 = Math.min(w, x1);
		y1 = Math.min(h, y1);
		return (
			(sat[y1 * W + x1] - sat[y0 * W + x1] - sat[y1 * W + x0] + sat[y0 * W + x0]) /
			((x1 - x0) * (y1 - y0))
		);
	};
	const out = new Uint8Array(w * h);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const local = blur ? box(x - 1, y - 1, x + 2, y + 2) : g.data[y * w + x];
			const around = box(x - radius, y - radius, x + radius + 1, y + radius + 1);
			if (local < around * ratio) out[y * w + x] = 1;
		}
	return out;
}

export interface Blob {
	count: number;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
	/** Extreme points towards each diagonal: top-left, top-right, bottom-right, bottom-left. */
	corners: Pt[];
}

/** Connected groups of set pixels (8-connected). `labels` gets each pixel's blob index + 1. */
export function blobs(mask: Uint8Array, w: number, h: number, labels?: Int32Array): Blob[] {
	const lab = labels ?? new Int32Array(w * h);
	const out: Blob[] = [];
	const stack = new Int32Array(w * h);
	for (let start = 0; start < mask.length; start++) {
		if (!mask[start] || lab[start]) continue;
		const id = out.length + 1;
		let top = 0;
		stack[top++] = start;
		lab[start] = id;
		const b: Blob = {
			count: 0,
			minX: w,
			maxX: -1,
			minY: h,
			maxY: -1,
			corners: [
				{ x: 0, y: 0 },
				{ x: 0, y: 0 },
				{ x: 0, y: 0 },
				{ x: 0, y: 0 }
			]
		};
		let tl = Infinity;
		let tr = -Infinity;
		let br = -Infinity;
		let bl = Infinity;
		while (top) {
			const i = stack[--top];
			const x = i % w;
			const y = (i - x) / w;
			b.count++;
			if (x < b.minX) b.minX = x;
			if (x > b.maxX) b.maxX = x;
			if (y < b.minY) b.minY = y;
			if (y > b.maxY) b.maxY = y;
			if (x + y < tl) (tl = x + y), (b.corners[0] = { x, y });
			if (x - y > tr) (tr = x - y), (b.corners[1] = { x, y });
			if (x + y > br) (br = x + y), (b.corners[2] = { x, y });
			if (x - y < bl) (bl = x - y), (b.corners[3] = { x, y });
			for (let dy = -1; dy <= 1; dy++) {
				const yy = y + dy;
				if (yy < 0 || yy >= h) continue;
				for (let dx = -1; dx <= 1; dx++) {
					const xx = x + dx;
					if (xx < 0 || xx >= w) continue;
					const j = yy * w + xx;
					if (mask[j] && !lab[j]) {
						lab[j] = id;
						stack[top++] = j;
					}
				}
			}
		}
		out.push(b);
	}
	return out;
}

export function quadArea(q: Pt[]): number {
	let a = 0;
	for (let i = 0; i < 4; i++) {
		const p = q[i];
		const n = q[(i + 1) % 4];
		a += p.x * n.y - n.x * p.y;
	}
	return Math.abs(a) / 2;
}

/**
 * The projective map that sends the unit-square-like `from` corners to the `to` corners.
 * Returns the 3x3 matrix, row-major.
 */
export function homography(from: Pt[], to: Pt[]): number[] {
	// Eight equations in eight unknowns, solved by elimination.
	const A: number[][] = [];
	for (let i = 0; i < 4; i++) {
		const { x, y } = from[i];
		const { x: u, y: v } = to[i];
		A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
		A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
	}
	for (let col = 0; col < 8; col++) {
		let pivot = col;
		for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
		[A[col], A[pivot]] = [A[pivot], A[col]];
		const p = A[col][col] || 1e-12;
		for (let c = col; c < 9; c++) A[col][c] /= p;
		for (let r = 0; r < 8; r++) {
			if (r === col) continue;
			const f = A[r][col];
			if (f) for (let c = col; c < 9; c++) A[r][c] -= f * A[col][c];
		}
	}
	return [...A.map((row) => row[8]), 1];
}

export function project(m: number[], x: number, y: number): Pt {
	const d = m[6] * x + m[7] * y + m[8];
	return { x: (m[0] * x + m[1] * y + m[2]) / d, y: (m[3] * x + m[4] * y + m[5]) / d };
}

/**
 * Straighten the quadrilateral `corners` (TL, TR, BR, BL) into a square of `size` pixels with
 * `margin` extra pixels of surroundings on every side.
 */
export function warp(g: Gray, corners: Pt[], size: number, margin: number): Gray {
	const n = size + margin * 2;
	const m = homography(
		[
			{ x: margin, y: margin },
			{ x: margin + size, y: margin },
			{ x: margin + size, y: margin + size },
			{ x: margin, y: margin + size }
		],
		corners
	);
	const out = new Uint8Array(n * n);
	const { w, h, data } = g;
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			const p = project(m, x + 0.5, y + 0.5);
			const sx = Math.min(Math.max(p.x - 0.5, 0), w - 1.001);
			const sy = Math.min(Math.max(p.y - 0.5, 0), h - 1.001);
			const x0 = Math.floor(sx);
			const y0 = Math.floor(sy);
			const fx = sx - x0;
			const fy = sy - y0;
			const i = y0 * w + x0;
			out[y * n + x] =
				(data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) +
				(data[i + w] * (1 - fx) + data[i + w + 1] * fx) * fy;
		}
	return { w: n, h: n, data: out };
}

export function percentile(values: ArrayLike<number>, p: number): number {
	const hist = new Uint32Array(256);
	for (let i = 0; i < values.length; i++) hist[values[i] | 0]++;
	const target = values.length * p;
	let acc = 0;
	for (let v = 0; v < 256; v++) {
		acc += hist[v];
		if (acc > target) return v;
	}
	return 255;
}
