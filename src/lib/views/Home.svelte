<script lang="ts">
	import { store, type Entry } from '../store.svelte';
	import { router } from '../router.svelte';
	import { scan } from '../scan/session.svelte';
	import { VARIANT_NAMES } from '../ui.svelte';
	import Grid from '../components/Grid.svelte';
	import { hasToken } from '../scan/remote';

	let confirming = $state<string | null>(null);

	const today = new Date().toLocaleDateString(undefined, {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});

	function progress(e: Entry): string {
		if (e.solved) return 'Solved';
		const blank = e.puzzle.givens.filter((g) => !g).length;
		const done = e.state.values.filter(Boolean).length;
		return done ? `${done} of ${blank} filled in` : 'Not started';
	}

	function when(t: number): string {
		const d = new Date(t);
		const days = Math.floor((Date.now() - t) / 86400000);
		if (new Date().toDateString() === d.toDateString()) return 'Today';
		if (days < 6) return d.toLocaleDateString(undefined, { weekday: 'long' });
		return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
	}

	function picked(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file) scan.load(file);
	}

	function byHand() {
		store.newDraft();
		router.go('#/edit');
	}
</script>

<div class="home">
	<header class="masthead">
		<p class="dateline smallcaps">{today}</p>
		<h1>The Puzzle Page</h1>
	</header>

	<div class="actions">
		<label class={['btn primary big', { busy: scan.busy }]}>
			<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
				<path
					d="M3 8h4l2-3h6l2 3h4v11H3z"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linejoin="round"
				/>
				<circle cx="12" cy="13" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8" />
			</svg>
			{scan.busy ? 'Looking for the grid…' : 'Photograph a puzzle'}
			<input type="file" accept="image/*" capture="environment" onchange={picked} hidden />
		</label>
		<div class="minor">
			<label class="btn quiet">
				Use a saved photo
				<input type="file" accept="image/*" onchange={picked} hidden />
			</label>
			<button class="btn quiet" onclick={byHand}>Type one in</button>
		</div>
		{#if hasToken()}
			<button class="btn" onclick={() => router.go('#/library')}>Puzzles saved online</button>
		{/if}
		{#if scan.error}
			<p class="error" role="alert">{scan.error}</p>
		{/if}
	</div>

	<section>
		<h2 class="smallcaps">Your puzzles</h2>
		{#if store.entries.length === 0}
			<p class="empty">Nothing here yet. Photograph a puzzle from the paper to begin.</p>
		{/if}
		<ul>
			{#each store.entries as e (e.id)}
				<li>
					<a href="#/play/{e.id}">
						<span class="thumb"><Grid puzzle={e.puzzle} state={e.state} mini /></span>
						<span class="meta">
							<strong>{VARIANT_NAMES[e.puzzle.variant]}</strong>
							<span class={{ solved: e.solved }}>{progress(e)}</span>
							<small>{when(e.updated)}</small>
						</span>
					</a>
					{#if confirming === e.id}
						<span class="confirm">
							<button class="btn small" onclick={() => store.remove(e.id)}>Delete</button>
							<button class="btn small quiet" onclick={() => (confirming = null)}>Keep</button>
						</span>
					{:else}
						<button class="bin" aria-label="Delete this puzzle" onclick={() => (confirming = e.id)}>
							&times;
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
</div>

<style>
	.home {
		max-width: 560px;
		margin: 0 auto;
		padding: 14px 14px 40px;
		position: relative;
		z-index: 1;
	}
	.masthead {
		text-align: center;
		border-top: 4px solid var(--ink);
		border-bottom: 3px double var(--ink);
		padding: 6px 0 10px;
	}
	.masthead h1 {
		font-family: var(--serif);
		font-weight: 900;
		font-size: clamp(2.1rem, 10.4vw, 3.3rem);
		line-height: 1;
		margin: 6px 0 8px;
		letter-spacing: -0.01em;
	}
	.dateline {
		margin: 0;
		font-size: 0.85rem;
		color: var(--ink-soft);
		border-bottom: 1px solid var(--rule);
		padding-bottom: 5px;
	}
	.actions {
		margin: 22px 0 26px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.big {
		min-height: 68px;
		font-size: 1.25rem;
	}
	.busy {
		opacity: 0.7;
		pointer-events: none;
	}
	.minor {
		display: flex;
		justify-content: space-around;
	}
	.error {
		margin: 4px 0 0;
		color: var(--red);
		font-weight: 700;
		text-align: center;
	}
	h2 {
		font-size: 1rem;
		margin: 0;
		padding-bottom: 4px;
		border-bottom: 1px solid var(--ink);
	}
	.empty {
		font-style: italic;
		color: var(--ink-soft);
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
	a {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px 0;
		color: inherit;
		text-decoration: none;
	}
	.thumb {
		width: 76px;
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
	.solved {
		color: var(--red);
		font-weight: 700;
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
