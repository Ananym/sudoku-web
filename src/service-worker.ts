/// <reference lib="webworker" />
/**
 * Makes the app work offline: everything it needs is copied into a cache when the app is first
 * opened, and served from there afterwards. A new release gets a new cache.
 */
import { version } from '$app/env';
import { assets, immutable, prerendered } from '$app/manifest';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `puzzle-page-${version}`;
const FILES = [...immutable, ...assets, ...prerendered]
	.map((f) => f.path as string)
	.filter((p) => !['CNAME', 'robots.txt', '.nojekyll'].includes(p) && !p.endsWith('.woff'));
// Relative URLs, so the app works wherever it is hosted. No duplicates: addAll rejects them.
const URLS = [...new Set(['./', ...FILES.map((p) => './' + p.replace(/^\//, ''))])];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(URLS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET' || new URL(req.url).origin !== sw.location.origin) return;
	event.respondWith(
		caches.open(CACHE).then(async (cache) => {
			const hit = await cache.match(req, { ignoreSearch: true });
			if (hit) return hit;
			try {
				return await fetch(req);
			} catch {
				// Offline and not cached: fall back to the app itself for page loads.
				const shell = req.mode === 'navigate' ? await cache.match('./') : undefined;
				return shell ?? Response.error();
			}
		})
	);
});
