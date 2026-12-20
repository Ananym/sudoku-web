/**
 * Run the app's own cell-cutting code over synthetic cells, so the digit model is trained on
 * exactly what the app will feed it.
 *
 *   npx tsx tools/patches.ts IN_cells.bin OUT_patches.bin
 *
 * Output: uint32 count, then per kept sample 1 label byte + 784 bytes (ink 0-255).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { cellPatch } from '../src/lib/scan/parse';

const [input, output] = process.argv.slice(2);
const buf = readFileSync(input);
const count = buf.readUInt32LE(0);
const size = buf.readUInt32LE(4);
const rec = 1 + size * size;
const out = Buffer.alloc(4 + count * 785);
let kept = 0;
let missedDigits = 0;
let digits = 0;

// Small deterministic generator for the crop jitter.
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

for (let i = 0; i < count; i++) {
	const at = 8 + i * rec;
	const label = buf[at];
	const data = new Uint8Array(buf.buffer, buf.byteOffset + at + 1, size * size);
	const j = () => Math.round(rand() * 4 - 2);
	const patch = cellPatch({ w: size, h: size, data }, 6 + j(), 6 + j(), size - 6 + j(), size - 6 + j());
	if (label) digits++;
	if (!patch) {
		if (label) missedDigits++;
		continue;
	}
	const o = 4 + kept * 785;
	out[o] = label;
	for (let k = 0; k < 784; k++) out[o + 1 + k] = Math.round(patch[k] * 255);
	kept++;
}
out.writeUInt32LE(kept, 0);
writeFileSync(output, out.subarray(0, 4 + kept * 785));
console.log(
	`${kept}/${count} cells gave a patch; ${missedDigits}/${digits} digits were missed (${((100 * missedDigits) / digits).toFixed(2)}%)`
);
