<script lang="ts">
	import { onMount } from 'svelte';
	import { decode, encode } from '../lib/codec';
	import { router } from '../lib/router.svelte';
	import { store } from '../lib/store.svelte';
	import { scan } from '../lib/scan/session.svelte';
	import { hasToken, saveToken } from '../lib/scan/remote';
	import Library from '../lib/views/Library.svelte';
	import { toast } from '../lib/ui.svelte';
	import Home from '../lib/views/Home.svelte';
	import Play from '../lib/views/Play.svelte';
	import Edit from '../lib/views/Edit.svelte';
	import Scan from '../lib/views/Scan.svelte';

	let ready = $state(false);

	onMount(() => {
		store.init();
		router.init();
		ready = true;
	});

	// Routes that can't be shown (stale link, page reloaded mid-scan) fall back to the front page.
	$effect(() => {
		if (!ready) return;
		const r = router.route;
		if (r.name === 'key') {
			// A set-up link: remember the helper token on this phone and drop it from the address.
			if (r.token) saveToken(decodeURIComponent(r.token));
			toast.show('Photo helper and online saving switched on for this device', 4000);
			router.replace('#/');
		} else if (r.name === 'shared') {
			try {
				const { puzzle, state } = decode(r.payload);
				// A link without progress reopens the copy already on this phone, if there is one.
				const same = state
					? undefined
					: store.entries.find((e) => encode(e.puzzle) === r.payload);
				router.replace('#/play/' + (same ? same.id : store.add(puzzle, state)));
			} catch {
				toast.show("Sorry, that link didn't work.", 4000);
				router.replace('#/');
			}
		} else if (
			(r.name === 'play' && !store.get(r.id)) ||
			(r.name === 'edit' && !store.draft) ||
			(r.name === 'scan' && !scan.ready) ||
			(r.name === 'library' && !hasToken())
		) {
			router.replace('#/');
		}
	});

	let route = $derived(router.route);
</script>

{#if ready}
	{#if route.name === 'play' && store.get(route.id)}
		{#key route.id}
			<Play id={route.id} />
		{/key}
	{:else if route.name === 'edit' && store.draft}
		<Edit />
	{:else if route.name === 'scan' && scan.ready}
		<Scan />
	{:else if route.name === 'library' && hasToken()}
		<Library />
	{:else if route.name === 'home'}
		<Home />
	{/if}
{/if}

{#if toast.text}
	<div class="toast" role="status">{toast.text}</div>
{/if}

<style>
	.toast {
		position: fixed;
		left: 50%;
		top: 6px;
		transform: translateX(-50%);
		z-index: 100;
		max-width: min(92vw, 480px);
		padding: 12px 18px;
		background: var(--ink);
		color: var(--paper);
		font-family: var(--serif);
		font-weight: 700;
		text-align: center;
		border-radius: 3px;
		box-shadow: 0 6px 24px #0006;
		animation: drop 0.22s ease-out;
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translate(-50%, -12px);
		}
	}
</style>
