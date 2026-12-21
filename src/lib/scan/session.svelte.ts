import { asset } from '$app/paths';
import { type Puzzle, givenConflicts, regionsValid } from '../puzzle';
import { countSolutions } from '../solver';
import { router } from '../router.svelte';
import { store } from '../store.svelte';
import { toast } from '../ui.svelte';
import type { Classifier } from './digits';
import type { Gray, Pt } from './image';
import { hasToken, readRemotely } from './remote';

/** 0 = fine, higher = more wrong. Used to choose between two readings of the same photo. */
function trouble(p: Puzzle): number {
	if (!regionsValid(p.regions)) return 3;
	if (givenConflicts(p).size) return 2;
	const n = countSolutions(p);
	return n === 'one' ? 0 : n === 'none' ? 2 : 1;
}

/** The photo being scanned, between picking it and reading it. Never saved. */
class ScanSession {
	busy = $state(false);
	/** What the app is doing while busy, for the button label. */
	status = $state('');
	error = $state('');
	/** The photo as shown on the corner-adjusting screen. */
	previewUrl = $state('');
	width = $state(0);
	height = $state(0);
	/** The outline being adjusted: the chosen puzzle's corners. Empty until one is chosen. */
	corners = $state<Pt[]>([]);
	/** Every puzzle found in the photo, in reading order. A newspaper page often has several. */
	grids = $state<Pt[][]>([]);
	/** Which of `grids` is being worked on, or -1 when the user has yet to pick. */
	chosen = $state(-1);
	/** True when the app found the grid itself. */
	found = $state(false);
	private gray: Gray | null = null;
	private planes: Gray[] | null = null;
	private classifier: Promise<Classifier> | null = null;

	get ready() {
		return this.gray !== null;
	}

	private getClassifier(): Promise<Classifier> {
		this.classifier ??= (async () => {
			const [{ loadClassifier }, res] = await Promise.all([
				import('./digits'),
				fetch(asset('digits.bin'))
			]);
			if (!res.ok) throw new Error('digit model missing');
			return loadClassifier(await res.arrayBuffer());
		})();
		this.classifier.catch(() => (this.classifier = null));
		return this.classifier;
	}

	async load(file: File) {
		this.busy = true;
		this.error = '';
		try {
			const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
			const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
			const w = Math.round(bitmap.width * scale);
			const h = Math.round(bitmap.height * scale);
			const canvas = document.createElement('canvas');
			canvas.width = w;
			canvas.height = h;
			const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
			ctx.drawImage(bitmap, 0, 0, w, h);
			bitmap.close();
			const { toGray, toPlanes } = await import('./image');
			const { detectGrids, centre } = await import('./detect');
			const pixels = ctx.getImageData(0, 0, w, h);
			this.gray = toGray({ w, h, data: pixels.data });
			this.planes = toPlanes({ w, h, data: pixels.data });
			this.previewUrl = canvas.toDataURL('image/jpeg', 0.85);
			this.width = w;
			this.height = h;
			// Let the "looking" message paint before the heavy work.
			await new Promise((r) => setTimeout(r, 30));
			const hits = detectGrids(this.gray)
				.filter((f) => f.score >= 0.6)
				.map((f) => f.corners);
			// Reading order: down the page, and left to right for puzzles side by side.
			const size = hits.length ? Math.hypot(hits[0][1].x - hits[0][0].x, hits[0][1].y - hits[0][0].y) : 1;
			hits.sort((a, b) => {
				const p = centre(a);
				const q = centre(b);
				return Math.abs(p.y - q.y) > size / 2 ? p.y - q.y : p.x - q.x;
			});
			this.found = hits.length > 0;
			this.grids = hits;
			this.chosen = hits.length === 1 ? 0 : -1;
			if (hits.length === 1) this.corners = hits[0];
			else if (hits.length > 1) this.corners = [];
			else {
				// Start with a centred square for the user to drag into place.
				const s = Math.min(w, h) * 0.7;
				const x = (w - s) / 2;
				const y = (h - s) / 2;
				this.corners = [
					{ x, y },
					{ x: x + s, y },
					{ x: x + s, y: y + s },
					{ x, y: y + s }
				];
				this.grids = [this.corners];
				this.chosen = 0;
			}
			void this.getClassifier().catch(() => {});
			router.go('#/scan');
		} catch {
			this.error = "Sorry, that photo couldn't be opened. Please try another.";
		} finally {
			this.busy = false;
		}
	}

	/** Switch to another of the puzzles found in the photo. */
	choose(i: number) {
		if (i === this.chosen || !this.grids[i]) return;
		if (this.chosen >= 0) this.grids[this.chosen] = $state.snapshot(this.corners);
		this.chosen = i;
		this.corners = this.grids[i];
	}

	async read() {
		if (!this.gray || this.corners.length !== 4) return;
		this.busy = true;
		this.error = '';
		try {
			const [classify, { parseGrid }] = await Promise.all([
				this.getClassifier(),
				import('./parse')
			]);
			await new Promise((r) => setTimeout(r, 30));
			const result = parseGrid(
				this.gray,
				$state.snapshot(this.corners),
				classify,
				this.planes ?? undefined
			);
			let puzzle = result.puzzle;
			let unsure = result.unsure;
			let regionsRead = result.regionsRead;
			// If this phone has the helper switched on and the reading looks doubtful, get a second
			// opinion and keep whichever reading holds together better.
			// A grid that is mostly full has probably been filled in with something that looks like
			// print to this phone (pencil, black pen): the helper can tell handwriting by its shape.
			const crowded = puzzle.givens.filter((d) => d > 0).length > 45;
			let secondUsed = false;
			if (hasToken() && (unsure.length > 0 || !regionsRead || crowded || trouble(puzzle) > 0)) {
				this.status = 'Getting a second opinion…';
				try {
					const other = await this.secondOpinion();
					const differing: number[] = [];
					for (let i = 0; i < 81; i++) if (other.givens[i] !== puzzle.givens[i]) differing.push(i);
					if (crowded || trouble(other) <= trouble(puzzle)) {
						secondUsed = true;
						puzzle = other;
						regionsRead = regionsValid(other.regions);
					}
					unsure = differing;
				} catch {
					// The helper is a bonus: carry on with the phone's own reading.
				}
			}
			store.newDraft({
				puzzle,
				photo: toUrl([result.photo]),
				unsure,
				regionsRead,
				fromScan: true
			});
			// With several puzzles in the photo, Back returns here to pick the next one.
			if (this.grids.length > 1) router.go('#/edit');
			else router.replace('#/edit');
			const n = result.penned.length;
			if (n && !secondUsed)
				toast.show(`Left out ${n} ${n === 1 ? 'number' : 'numbers'} written in pen`, 4000);
		} catch {
			this.error = "Sorry, the puzzle couldn't be read. Check your connection and try again.";
		} finally {
			this.busy = false;
			this.status = '';
		}
	}

	/** Send a larger straightened copy of the photo to the vision helper. */
	async secondOpinion(): Promise<Puzzle> {
		if (!this.gray) throw new Error('no photo');
		const { warp } = await import('./image');
		// In colour where possible: pen against print is much easier to tell that way.
		const corners = $state.snapshot(this.corners);
		const big = (this.planes ?? [this.gray]).map((p) => warp(p, corners, 900, 16));
		return readRemotely(toUrl(big, 0.88).split(',')[1]);
	}
}

/** A JPEG data URL from one grey picture, or from red, green and blue planes. */
function toUrl(planes: Gray[], quality = 0.8): string {
	const g = planes[0];
	const canvas = document.createElement('canvas');
	canvas.width = g.w;
	canvas.height = g.h;
	const ctx = canvas.getContext('2d')!;
	const img = ctx.createImageData(g.w, g.h);
	for (let i = 0; i < g.data.length; i++) {
		img.data[i * 4] = g.data[i];
		img.data[i * 4 + 1] = (planes[1] ?? g).data[i];
		img.data[i * 4 + 2] = (planes[2] ?? g).data[i];
		img.data[i * 4 + 3] = 255;
	}
	ctx.putImageData(img, 0, 0);
	return canvas.toDataURL('image/jpeg', quality);
}

export const scan = new ScanSession();
