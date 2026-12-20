import { encode } from './codec';
import type { Puzzle, PlayState } from './puzzle';

class Toast {
	text = $state('');
	private timer: ReturnType<typeof setTimeout> | undefined;
	show(text: string, ms = 2600) {
		this.text = text;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => (this.text = ''), ms);
	}
}
export const toast = new Toast();

export function shareUrl(puzzle: Puzzle, state?: PlayState): string {
	return `${location.origin}${location.pathname}#s=${encode(puzzle, state)}`;
}

/** Hand the link to the phone's share sheet, or copy it where there isn't one. */
export async function share(puzzle: Puzzle, state?: PlayState) {
	const url = shareUrl(puzzle, state);
	if (navigator.share) {
		try {
			await navigator.share({ title: 'A sudoku for you', url });
			return;
		} catch (e) {
			if ((e as Error).name === 'AbortError') return;
		}
	}
	try {
		await navigator.clipboard.writeText(url);
		toast.show('Link copied');
	} catch {
		prompt('Copy this link', url);
	}
}

export const VARIANT_NAMES = { classic: 'Classic', jigsaw: 'Wiggly', idoku: 'iDoku' } as const;
