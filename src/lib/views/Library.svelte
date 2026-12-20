<script lang="ts">
	import { onMount } from 'svelte';
	import { decode } from '../codec';
	import type { Puzzle, PlayState } from '../puzzle';
	import { store } from '../store.svelte';
	import { router } from '../router.svelte';
	import { toast, VARIANT_NAMES } from '../ui.svelte';
	import { shelfList, shelfRemove } from '../scan/remote';
	import Grid from '../components/Grid.svelte';

	interface Item {
		id: string;
		saved: number;
		puzzle: Puzzle;
		state: PlayState | null;
	}

	let items = $state<Item[] | null>(null);
	let failed = $state(false);
	let confirming = $state<string | null>(null);

	async function refresh() {
		failed = false;
		try {
			const raw = await shelfList();
			const out: Item[] = [];
			for (const r of raw) {
				try {
					out.push({ id: r.id, saved: r.saved, ...decode(r.code) });
				} catch {
					// An entry this version can't read is left out, not deleted.
				}
			}
			items = out;
		} catch {
			failed = true;
		}
	}
	onMount(refresh);

	const when = (t: number) =>
		new Date(t).toLocaleString(undefined, {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});

	function progress(it: Item): string {
		const blank = it.puzzle.givens.filter((g) => !g).length;
		const done = it.state?.values.filter(Boolean).length ?? 0;
		return done === blank ? 'Solved' : done ? `${done} of ${blank} filled in` : 'Not started';
	}

	function open(it: Item) {
		store.put(it.id, it.puzzle, it.state);
		router.go('#/play/' + it.id);
	}

	async function remove(id: string) {
		try {
			await shelfRemove(id);
			items = items?.filter((i) => i.id !== id) ?? null;
		} catch {
			toast.show("Couldn't delete that just now.");
		}
		confirming = null;
	}
</script>

<div class="library">
	<header>
		<button class="link" onclick={() => router.go('#/')}>&#8249; Puzzles</button>
		<span class="title smallcaps">Saved online</span>
		<button class="link" onclick={refresh}>Refresh</button>
	</header>

	{#if failed}
		<p class="note">Couldn't reach the online shelf. Check the connection and try Refresh.</p>
	{:else if items === null}
		<p class="note">Fetching…</p>
	{:else if items.length === 0}
		<p class="note">
			Nothing saved yet. Open a puzzle, then choose Menu and "Save online" to carry on with it on
			another device.
		</p>
	{:else}
		<ul>
			{#each items as it (it.id)}
				{const mine = $derived(store.get(it.id))}
				<li>
					<button class="open" onclick={() => open(it)}>
						<span class="thumb"><Grid puzzle={it.puzzle} state={it.state} mini /></span>
						<span class="meta">
							<strong>{VARIANT_NAMES[it.puzzle.variant]}</strong>
							<span>{progress(it)}</span>
							<small>Saved {when(it.saved)}</small>
							<small class="id">No. {it.id}{mine ? ' · replaces the copy on this device' : ''}</small>
						</span>
					</button>
					{#if confirming === it.id}
						<span class="confirm">
							<button class="btn small" onclick={() => remove(it.id)}>Delete</button>
							<button class="btn small quiet" onclick={() => (confirming = null)}>Keep</button>
						</span>
					{:else}
						<button class="bin" aria-label="Delete from the online shelf" onclick={() => (confirming = it.id)}>
							&times;
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#if items && !failed}
		<p class="note small">A puzzle saved in the last minute can take a moment to appear. Try Refresh.</p>
	{/if}
</div>

<style>
	.library {
		max-width: 560px;
		margin: 0 auto;
		padding: 0 14px 40px;
		position: relative;
		z-index: 1;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 52px;
		border-bottom: 3px double var(--ink);
	}
	.title {
		font-size: 1rem;
		color: var(--ink-soft);
	}
	.link {
		background: none;
		border: 0;
		min-height: 48px;
		padding: 0 6px;
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1.05rem;
		cursor: pointer;
	}
	.note {
		font-style: italic;
		color: var(--ink-soft);
	}
	.note.small {
		font-size: 0.85rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 6px;
		border-bottom: 1px solid var(--rule);
	}
	.open {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px 0;
		background: none;
		border: 0;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.thumb {
		width: 96px;
		flex: none;
	}
	.meta {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.meta strong {
		font-family: var(--serif);
		font-size: 1.15rem;
	}
	.meta small {
		color: var(--ink-soft);
		font-style: italic;
	}
	.meta .id {
		font-style: normal;
		font-size: 0.75rem;
	}
	.bin {
		width: 48px;
		height: 48px;
		border: 0;
		background: none;
		font-size: 1.7rem;
		color: var(--ink-soft);
		cursor: pointer;
	}
	.confirm {
		display: flex;
		align-items: center;
	}
	.btn.small {
		min-height: 44px;
		font-size: 0.95rem;
		padding: 0 0.7em;
	}
</style>
