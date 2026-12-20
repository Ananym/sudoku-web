/**
 * Second-opinion reader for the sudoku app.
 *
 * The app normally reads a photo on the phone. When that reading looks doubtful, and the phone
 * has been given the access token, it posts the straightened photo here and Claude reads it.
 * This worker exists only to keep the Anthropic API key off the phone.
 *
 *   POST /read   Authorization: Bearer <ACCESS_TOKEN>
 *                { "image": "<base64 JPEG of the straightened grid>" }
 *   ->           { "variant": "classic" | "jigsaw" | "idoku", "givens": number[81], "regions": number[81] }
 *
 * The same token also unlocks a small shelf of saved puzzles, so one can be photographed on a
 * phone and carried on at a computer. A puzzle is stored as the app's own share code.
 *
 *   GET    /puzzles       -> [{ id, code, saved }]
 *   PUT    /puzzles/<id>  { "code": "<share code>" }
 *   DELETE /puzzles/<id>
 *
 * Secrets (set with `wrangler secret put`): ANTHROPIC_API_KEY, ACCESS_TOKEN.
 */
import Anthropic from '@anthropic-ai/sdk';

interface Env {
	ANTHROPIC_API_KEY: string;
	ACCESS_TOKEN: string;
	/** Comma-separated origins allowed to call this worker. */
	ALLOWED_ORIGINS: string;
	PUZZLES: KVNamespace;
}

const MAX_SAVED = 300;

const MAX_IMAGE_CHARS = 2_000_000; // about 1.5 MB of JPEG

const SYSTEM = `You read sudoku puzzles from photographs of newspapers.

The image is one sudoku grid, already cropped and straightened: 9 rows by 9 columns, the outer frame at the image edge.

Report three things.

1. rows: nine strings of nine characters, top row first, left to right. Use the printed digit for a cell that has one and "." for an empty cell. Only printed digits count. Ignore anything handwritten in pen or pencil.

2. variant:
   - "classic": heavy lines split the grid into the usual nine 3x3 boxes and nothing else is special.
   - "idoku": as classic, plus a shaded shape like a lower-case letter i in the middle of the grid (a dot in row 2, a stem down the centre column, a foot across row 8).
   - "jigsaw": the heavy lines do not form 3x3 boxes; they outline nine irregular regions of nine cells each.

3. regions: nine strings of nine letters, same layout as rows, giving the region each cell belongs to. Use the letters A to I, one letter per region, each letter exactly nine times. A region is a group of cells enclosed by heavy lines; thin lines do not separate regions. For classic and idoku this is always the 3x3 boxes: AAABBBCCC three times, DDDEEEFFF three times, GGGHHHIII three times.

Work across each row cell by cell and count columns carefully: a digit placed one column out makes the puzzle unsolvable. For a jigsaw, trace each heavy line cell by cell and check every letter appears exactly nine times before answering.`;

const SCHEMA = {
	type: 'object',
	properties: {
		variant: { type: 'string', enum: ['classic', 'jigsaw', 'idoku'] },
		rows: { type: 'array', items: { type: 'string' } },
		regions: { type: 'array', items: { type: 'string' } }
	},
	required: ['variant', 'rows', 'regions'],
	additionalProperties: false
} as const;

function sameToken(a: string, b: string): boolean {
	// Compare in constant time so the token can't be guessed a character at a time.
	const enc = new TextEncoder();
	const x = enc.encode(a);
	const y = enc.encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

/** Turn the model's answer into the app's shape, or throw if it is not a usable grid. */
export function toPuzzle(answer: { variant: string; rows: string[]; regions: string[] }) {
	const cells = (lines: string[]) => {
		if (!Array.isArray(lines) || lines.length !== 9) throw new Error('expected nine rows');
		const flat = lines.map((l) => l.replace(/\s/g, '')).join('');
		if (flat.length !== 81) throw new Error('expected 81 cells');
		return [...flat];
	};
	const givens = cells(answer.rows).map((ch) => (/[1-9]/.test(ch) ? Number(ch) : 0));
	let variant = answer.variant as 'classic' | 'jigsaw' | 'idoku';
	if (!['classic', 'jigsaw', 'idoku'].includes(variant)) variant = 'classic';
	const boxes = Array.from(
		{ length: 81 },
		(_, i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3)
	);
	let regions = boxes;
	if (variant === 'jigsaw') {
		const ids = new Map<string, number>();
		regions = cells(answer.regions).map((ch) => {
			if (!ids.has(ch)) ids.set(ch, ids.size);
			return ids.get(ch)!;
		});
		// Regions of the wrong size are passed on as they are; the app asks the user to fix them.
		if (ids.size > 9) throw new Error('more than nine regions');
	}
	return { variant, givens, regions };
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const origin = request.headers.get('Origin') ?? '';
		const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim());
		const cors: Record<string, string> = allowed.includes(origin)
			? {
					'Access-Control-Allow-Origin': origin,
					'Access-Control-Allow-Headers': 'Authorization, Content-Type',
					'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
					'Access-Control-Max-Age': '86400',
					Vary: 'Origin'
				}
			: {};
		const reply = (status: number, body: unknown) =>
			new Response(JSON.stringify(body), {
				status,
				headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors }
			});

		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
		const path = new URL(request.url).pathname;
		const saved = path.match(/^\/puzzles(?:\/([a-z0-9]{6,20}))?$/);
		if (!(request.method === 'POST' && path === '/read') && !saved)
			return reply(404, { error: 'not found' });

		const auth = request.headers.get('Authorization') ?? '';
		const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
		if (!env.ACCESS_TOKEN || !token || !sameToken(token, env.ACCESS_TOKEN))
			return reply(401, { error: 'not allowed' });

		if (saved) {
			const id = saved[1];
			type Meta = { code: string; saved: number };
			if (request.method === 'GET' && !id) {
				// The share code is short enough to live in the key's metadata, so one list call
				// returns everything.
				const list = await env.PUZZLES.list<Meta>({ prefix: 'p:' });
				const items = list.keys
					.filter((k) => k.metadata)
					.map((k) => ({ id: k.name.slice(2), ...k.metadata! }))
					.sort((a, b) => b.saved - a.saved);
				return reply(200, items);
			}
			if (request.method === 'PUT' && id) {
				let code: unknown;
				try {
					code = ((await request.json()) as { code?: unknown }).code;
				} catch {
					return reply(400, { error: 'bad request' });
				}
				if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(code))
					return reply(400, { error: 'bad puzzle' });
				if (!(await env.PUZZLES.getWithMetadata('p:' + id)).metadata) {
					const count = (await env.PUZZLES.list({ prefix: 'p:' })).keys.length;
					if (count >= MAX_SAVED) return reply(507, { error: 'shelf full' });
				}
				const meta: Meta = { code, saved: Date.now() };
				await env.PUZZLES.put('p:' + id, '', { metadata: meta });
				return reply(200, { id, ...meta });
			}
			if (request.method === 'DELETE' && id) {
				await env.PUZZLES.delete('p:' + id);
				return reply(200, { id });
			}
			return reply(405, { error: 'not allowed here' });
		}

		let image: unknown;
		try {
			image = ((await request.json()) as { image?: unknown }).image;
		} catch {
			return reply(400, { error: 'bad request' });
		}
		if (typeof image !== 'string' || !image || image.length > MAX_IMAGE_CHARS)
			return reply(400, { error: 'image missing or too large' });

		const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
		try {
			const response = await client.beta.messages.create({
				model: 'claude-opus-5-5',
				max_tokens: 16000,
				// If the model declines, the API retries on a fallback model in the same call.
				betas: ['server-side-fallback-2026-07-01'],
				fallbacks: 'default',
				system: SYSTEM,
				output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
				messages: [
					{
						role: 'user',
						content: [
							{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
							{ type: 'text', text: 'Read this sudoku.' }
						]
					}
				]
			});
			if (response.stop_reason === 'refusal') return reply(502, { error: 'declined' });
			if (response.stop_reason === 'max_tokens') return reply(502, { error: 'answer cut short' });
			let text = '';
			for (const block of response.content) if (block.type === 'text') text += block.text;
			return reply(200, toPuzzle(JSON.parse(text)));
		} catch (error) {
			if (error instanceof Anthropic.AuthenticationError)
				return reply(502, { error: 'the API key is not working' });
			if (error instanceof Anthropic.RateLimitError) return reply(429, { error: 'busy, try again' });
			if (error instanceof Anthropic.APIError) return reply(502, { error: 'reader unavailable' });
			return reply(502, { error: 'could not read the puzzle' });
		}
	}
};
