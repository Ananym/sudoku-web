import { asset } from '$app/paths';
import { router } from '../router.svelte';
import { store } from '../store.svelte';
import type { Classifier } from './digits';
import type { Gray, Pt } from './image';

/** The photo being scanned, between picking it and reading it. Never saved. */
class ScanSession {
	busy = $state(false);
	error = $state('');
	/** The photo as shown on the corner-adjusting screen. */
	previewUrl = $state('');
	width = $state(0);
	height = $state(0);
	corners = $state<Pt[]>([]);
	/** True when the app found the grid itself. */
	found = $state(false);
	private gray: Gray | null = null;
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
			const { toGray } = await import('./image');
			const { detectGrid } = await import('./detect');
			const pixels = ctx.getImageData(0, 0, w, h);
			this.gray = toGray({ w, h, data: pixels.data });
			this.previewUrl = canvas.toDataURL('image/jpeg', 0.85);
			this.width = w;
			this.height = h;
			// Let the "looking" message paint before the heavy work.
			await new Promise((r) => setTimeout(r, 30));
			const hit = detectGrid(this.gray);
			this.found = !!hit && hit.score >= 0.6;
			if (hit && this.found) this.corners = hit.corners;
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
			}
			void this.getClassifier().catch(() => {});
			router.go('#/scan');
		} catch {
			this.error = "Sorry, that photo couldn't be opened. Please try another.";
		} finally {
			this.busy = false;
		}
	}

	async read() {
		if (!this.gray) return;
		this.busy = true;
		this.error = '';
		try {
			const [classify, { parseGrid }] = await Promise.all([
				this.getClassifier(),
				import('./parse')
			]);
			await new Promise((r) => setTimeout(r, 30));
			const result = parseGrid(this.gray, $state.snapshot(this.corners), classify);
			store.newDraft({
				puzzle: result.puzzle,
				photo: grayToUrl(result.photo),
				unsure: result.unsure,
				regionsRead: result.regionsRead,
				fromScan: true
			});
			router.replace('#/edit');
		} catch {
			this.error = "Sorry, the puzzle couldn't be read. Check your connection and try again.";
		} finally {
			this.busy = false;
		}
	}
}

function grayToUrl(g: Gray): string {
	const canvas = document.createElement('canvas');
	canvas.width = g.w;
	canvas.height = g.h;
	const ctx = canvas.getContext('2d')!;
	const img = ctx.createImageData(g.w, g.h);
	for (let i = 0; i < g.data.length; i++) {
		img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g.data[i];
		img.data[i * 4 + 3] = 255;
	}
	ctx.putImageData(img, 0, 0);
	return canvas.toDataURL('image/jpeg', 0.8);
}

export const scan = new ScanSession();
