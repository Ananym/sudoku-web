/**
 * Optional second opinion from a vision model, via a small Cloudflare Worker (see /worker).
 *
 * It is off unless this phone has been given the access token, which arrives once in a link:
 *   https://sudoku.thestope.com/#k=<token>
 * The token is kept in this browser's storage and sent only to the worker.
 */
import { type Puzzle, type Variant, VARIANTS } from '../puzzle';

const API = 'https://sudoku-api.thestope.com';
const ENDPOINT = API + '/read';
const KEY = 'sudoku.helper.v1';

export function saveToken(token: string) {
	try {
		localStorage.setItem(KEY, token);
	} catch {
		/* storage blocked: the helper just stays off */
	}
}

export function clearToken() {
	try {
		localStorage.removeItem(KEY);
	} catch {
		/* ignore */
	}
}

export function hasToken(): boolean {
	try {
		return !!localStorage.getItem(KEY);
	} catch {
		return false;
	}
}

/** Ask the worker to read a straightened photo. `jpegBase64` has no data-URL prefix. */
export async function readRemotely(jpegBase64: string): Promise<Puzzle> {
	const token = localStorage.getItem(KEY);
	if (!token) throw new Error('no token');
	const res = await fetch(ENDPOINT, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
		body: JSON.stringify({ image: jpegBase64 }),
		signal: AbortSignal.timeout(90_000)
	});
	if (res.status === 401) {
		// The token has been changed or withdrawn; stop trying with this one.
		clearToken();
		throw new Error('not allowed');
	}
	if (!res.ok) throw new Error('reader unavailable');
	const data = (await res.json()) as { variant: Variant; givens: number[]; regions: number[] };
	const ok =
		VARIANTS.includes(data.variant) &&
		Array.isArray(data.givens) &&
		data.givens.length === 81 &&
		data.givens.every((d) => Number.isInteger(d) && d >= 0 && d <= 9) &&
		Array.isArray(data.regions) &&
		data.regions.length === 81 &&
		data.regions.every((r) => Number.isInteger(r) && r >= 0 && r <= 8);
	if (!ok) throw new Error('bad answer');
	return { variant: data.variant, givens: data.givens, regions: data.regions };
}

/** Call the saved-puzzle shelf on the worker. */
async function shelf(method: string, path: string, body?: unknown): Promise<unknown> {
	const token = localStorage.getItem(KEY);
	if (!token) throw new Error('no token');
	const res = await fetch(API + path, {
		method,
		headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
		body: body === undefined ? undefined : JSON.stringify(body),
		signal: AbortSignal.timeout(20_000)
	});
	if (res.status === 401) {
		clearToken();
		throw new Error('not allowed');
	}
	if (!res.ok) throw new Error('shelf unavailable');
	return res.json();
}

export interface ShelfItem {
	id: string;
	/** The puzzle and its progress, as a share code. */
	code: string;
	saved: number;
}

export async function shelfList(): Promise<ShelfItem[]> {
	const data = await shelf('GET', '/puzzles');
	if (!Array.isArray(data)) throw new Error('bad answer');
	return data.filter(
		(d): d is ShelfItem =>
			typeof d?.id === 'string' && typeof d?.code === 'string' && typeof d?.saved === 'number'
	);
}

export const shelfSave = (id: string, code: string) => shelf('PUT', '/puzzles/' + id, { code });
export const shelfRemove = (id: string) => shelf('DELETE', '/puzzles/' + id);