/**
 * End-to-end scanner check on rendered fake photos (see tools/synth.py). There are no real
 * newspaper photos in the test set, so these numbers say how the scanner does on synthetic
 * pages only.
 *
 * Uses tests/fixtures by default. For a bigger run:
 *   python tools/synth.py pages SOME_DIR 150 --seed 3
 *   $env:SCAN_FIXTURES = 'SOME_DIR'; npx vitest run tests/scan.test.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { sameRegions } from '../src/lib/puzzle';
import { detectGrid } from '../src/lib/scan/detect';
import { loadClassifier } from '../src/lib/scan/digits';
import { toGray, toPlanes } from '../src/lib/scan/image';
import { parseGrid, pennedCells } from '../src/lib/scan/parse';

const dir = process.env.SCAN_FIXTURES ?? 'tests/fixtures';
const model = 'static/digits.bin';
const ready = existsSync(dir) && existsSync(model);

describe.skipIf(!ready)('scanner on synthetic photos', () => {
	it('finds the grid and reads it', () => {
		const buf = readFileSync(model);
		const classify = loadClassifier(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
		const files = readdirSync(dir).filter((f) => /\.(png|jpg)$/.test(f));
		let pages = 0;
		let found = 0;
		let variantOk = 0;
		let regionsOk = 0;
		let perfect = 0;
		let cells = 0;
		let cellErrors = 0;
		let heldCells = 0;
		let heldErrors = 0;
		let flaggedErrors = 0;
		let flagged = 0;
		const failures: string[] = [];

		for (const f of files) {
			const truth = JSON.parse(readFileSync(join(dir, f.replace(/\.\w+$/, '.json')), 'utf8'));
			const bytes = readFileSync(join(dir, f));
			const png = f.endsWith('.jpg')
				? jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 1024 })
				: PNG.sync.read(bytes);
			const picture = { w: png.width, h: png.height, data: png.data };
			const gray = toGray(picture);
			pages++;
			const hit = detectGrid(gray);
			const side = Math.hypot(
				truth.corners[1][0] - truth.corners[0][0],
				truth.corners[1][1] - truth.corners[0][1]
			);
			const off = hit
				? Math.max(
						...hit.corners.map((c, i) =>
							Math.hypot(c.x - truth.corners[i][0], c.y - truth.corners[i][1])
						)
					) / side
				: 1;
			if (!hit || off > 0.03) {
				failures.push(`${f}: grid not found (corner error ${(off * 100).toFixed(1)}% of side)`);
				continue;
			}
			found++;
			// Nothing on these pages is written in by pen, so the pen test must leave them alone.
			const res = parseGrid(gray, hit.corners, classify, toPlanes(picture));
			const vOk = res.puzzle.variant === truth.variant;
			const rOk = sameRegions(res.puzzle.regions, truth.regions);
			if (vOk) variantOk++;
			if (rOk) regionsOk++;
			let errs = 0;
			for (let i = 0; i < 81; i++) {
				cells++;
				if (truth.heldout) heldCells++;
				if (res.puzzle.givens[i] !== truth.givens[i]) {
					errs++;
					cellErrors++;
					if (truth.heldout) heldErrors++;
					if (res.unsure.includes(i)) flaggedErrors++;
				}
			}
			flagged += res.unsure.length;
			if (vOk && rOk && errs === 0) perfect++;
			else
				failures.push(
					`${f}: ${errs} wrong cells${vOk ? '' : `, variant read as ${res.puzzle.variant}`}${rOk ? '' : ', regions wrong'} (${truth.font})`
				);
		}

		console.log(
			[
				`pages: ${pages}`,
				`grid found: ${found}/${pages}`,
				`variant right: ${variantOk}/${found}`,
				`regions right: ${regionsOk}/${found}`,
				`read perfectly: ${perfect}/${pages}`,
				`wrong cells: ${cellErrors}/${cells} (${((100 * cellErrors) / Math.max(1, cells)).toFixed(2)}%)`,
				`  in unseen typefaces: ${heldErrors}/${heldCells}`,
				`  of the wrong cells, flagged as unsure: ${flaggedErrors}/${cellErrors}`,
				`cells flagged in total: ${flagged}`,
				...failures.slice(0, 40)
			].join('\n')
		);

		expect(found / pages).toBeGreaterThanOrEqual(0.85);
		expect(cellErrors / Math.max(1, cells)).toBeLessThan(0.01);
		expect(perfect / pages).toBeGreaterThanOrEqual(0.7);
	});
});

describe('telling pen from print', () => {
	// Ink colour relative to the paper, as measured on a real page filled in with blue biro.
	const print = [0.28, 0.22, 0.17];
	const pen = [0.45, 0.47, 0.52];
	const wobble = (t: number[], i: number) => t.map((v, k) => v + (((i * 7 + k * 3) % 5) - 2) * 0.01);

	it('picks out the pen on a filled-in page', () => {
		const tones = Array.from({ length: 81 }, (_, i) => wobble(i % 3 === 0 ? print : pen, i));
		const out = pennedCells(tones);
		expect(out.length).toBe(54);
		expect(out.every((i) => i % 3 !== 0)).toBe(true);
	});
	it('leaves an untouched page alone', () => {
		const tones = Array.from({ length: 81 }, (_, i) => (i % 3 === 0 ? wobble(print, i) : null));
		expect(pennedCells(tones)).toEqual([]);
	});
	it('spots a single pen digit', () => {
		const tones: (number[] | null)[] = Array.from({ length: 81 }, (_, i) =>
			i % 3 === 0 ? wobble(print, i) : null
		);
		tones[40] = pen;
		expect(pennedCells(tones)).toEqual([40]);
	});
});
