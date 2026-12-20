/**
 * The printed-digit recogniser: a small convolutional network, run by hand so no ML runtime has
 * to be downloaded. Trained by tools/train_digits.py, which writes static/digits.bin.
 *
 * Input: 28x28 ink map (0 = paper, 1 = ink), digit scaled so its longer side is 20 px, centred.
 * Output: class 0 = not a digit, classes 1-9 = that digit.
 *
 * Layers: conv 3x3 (1->C1) relu, maxpool 2, conv 3x3 (C1->C2) relu, maxpool 2, dense H relu,
 * dense 10. Weights are float32, in that order, each layer's weights then its biases.
 */
export const C1 = 12;
export const C2 = 24;
export const HIDDEN = 48;
export const CLASSES = 10;
const FLAT = C2 * 5 * 5;
export const WEIGHT_COUNT =
	C1 * 9 + C1 + C2 * C1 * 9 + C2 + HIDDEN * FLAT + HIDDEN + CLASSES * HIDDEN + CLASSES;

export interface Reading {
	digit: number;
	/** 0-1, how sure the model is. */
	confidence: number;
}

export type Classifier = (patch: Float32Array) => Reading;

function conv(
	input: Float32Array,
	size: number,
	cin: number,
	cout: number,
	w: Float32Array,
	b: Float32Array
): Float32Array {
	const o = size - 2;
	const out = new Float32Array(cout * o * o);
	for (let co = 0; co < cout; co++)
		for (let y = 0; y < o; y++)
			for (let x = 0; x < o; x++) {
				let sum = b[co];
				for (let ci = 0; ci < cin; ci++) {
					const wi = (co * cin + ci) * 9;
					const base = ci * size * size + y * size + x;
					sum +=
						input[base] * w[wi] +
						input[base + 1] * w[wi + 1] +
						input[base + 2] * w[wi + 2] +
						input[base + size] * w[wi + 3] +
						input[base + size + 1] * w[wi + 4] +
						input[base + size + 2] * w[wi + 5] +
						input[base + 2 * size] * w[wi + 6] +
						input[base + 2 * size + 1] * w[wi + 7] +
						input[base + 2 * size + 2] * w[wi + 8];
				}
				out[co * o * o + y * o + x] = sum > 0 ? sum : 0;
			}
	return out;
}

function pool(input: Float32Array, size: number, ch: number): Float32Array {
	const o = size >> 1;
	const out = new Float32Array(ch * o * o);
	for (let c = 0; c < ch; c++)
		for (let y = 0; y < o; y++)
			for (let x = 0; x < o; x++) {
				const i = c * size * size + y * 2 * size + x * 2;
				out[c * o * o + y * o + x] = Math.max(
					input[i],
					input[i + 1],
					input[i + size],
					input[i + size + 1]
				);
			}
	return out;
}

function dense(input: Float32Array, nout: number, w: Float32Array, b: Float32Array, relu: boolean) {
	const nin = input.length;
	const out = new Float32Array(nout);
	for (let o = 0; o < nout; o++) {
		let sum = b[o];
		const base = o * nin;
		for (let i = 0; i < nin; i++) sum += input[i] * w[base + i];
		out[o] = relu && sum < 0 ? 0 : sum;
	}
	return out;
}

export function loadClassifier(buffer: ArrayBuffer): Classifier {
	const all = new Float32Array(buffer);
	if (all.length !== WEIGHT_COUNT) throw new Error('digit model has the wrong size');
	let at = 0;
	const take = (n: number) => all.subarray(at, (at += n));
	const w1 = take(C1 * 9);
	const b1 = take(C1);
	const w2 = take(C2 * C1 * 9);
	const b2 = take(C2);
	const w3 = take(HIDDEN * FLAT);
	const b3 = take(HIDDEN);
	const w4 = take(CLASSES * HIDDEN);
	const b4 = take(CLASSES);

	return (patch) => {
		let a = conv(patch, 28, 1, C1, w1, b1);
		a = pool(a, 26, C1);
		a = conv(a, 13, C1, C2, w2, b2);
		a = pool(a, 11, C2);
		a = dense(a, HIDDEN, w3, b3, true);
		const logits = dense(a, CLASSES, w4, b4, false);
		let best = 0;
		for (let i = 1; i < CLASSES; i++) if (logits[i] > logits[best]) best = i;
		let total = 0;
		for (let i = 0; i < CLASSES; i++) total += Math.exp(logits[i] - logits[best]);
		return { digit: best, confidence: 1 / total };
	};
}
