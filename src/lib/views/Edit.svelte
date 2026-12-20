<script lang="ts">
	import {
		type Puzzle,
		type Variant,
		BOX_REGIONS,
		VARIANTS,
		givenConflicts,
		regionsValid
	} from '../puzzle';
	import { countSolutions } from '../solver';
	import { store } from '../store.svelte';
	import { router } from '../router.svelte';
	import { toast, VARIANT_NAMES } from '../ui.svelte';
	import { scan } from '../scan/session.svelte';
	import { hasToken } from '../scan/remote';
	import Board from '../components/Board.svelte';
	import Pad from '../components/Pad.svelte';

	const draft = store.draft!;
	const TINTS = [
		'#e8a598',
		'#f0cf85',
		'#b9d6a3',
		'#9fcfd6',
		'#b3b8e6',
		'#e0b0dc',
		'#d6c2a3',
		'#a8dcc0',
		'#f2b88a'
	];

	let variant = $state<Variant>(draft.puzzle.variant);
	let givens = $state([...draft.puzzle.givens]);
	// Wiggly regions are kept while switching variants, so a mis-tap loses nothing.
	let wiggly = $state(
		draft.puzzle.variant === 'jigsaw' ? [...draft.puzzle.regions] : [...BOX_REGIONS]
	);
	let unsure = $state(new Set(draft.unsure));
	let selected = $state<number | null>(null);
	let tool = $state<'numbers' | 'regions'>(
		draft.puzzle.variant === 'jigsaw' && !draft.regionsRead ? 'regions' : 'numbers'
	);
	let brush = $state(0);
	let showPhoto = $state(false);
	// After a scan the photo sits over the grid and fades away.
	let reveal = $state(draft.fromScan && !!draft.photo);
	$effect(() => {
		if (!reveal) return;
		const t = setTimeout(() => (reveal = false), 2200);
		return () => clearTimeout(t);
	});

	let puzzle = $derived<Puzzle>({
		variant,
		givens,
		regions: variant === 'jigsaw' ? wiggly : BOX_REGIONS
	});
	let regionCounts = $derived.by(() => {
		const n = new Array(9).fill(0);
		for (const r of wiggly) n[r]++;
		return n;
	});
	let regionsOk = $derived(variant !== 'jigsaw' || regionsValid(wiggly));
	let conflicts = $derived(givenConflicts(puzzle));
	let count = $derived(givens.filter(Boolean).length);
	let solutions = $derived(
		regionsOk && conflicts.size === 0 && count >= 8 ? countSolutions(puzzle) : null
	);
	let flagged = $derived(new Set([...unsure, ...conflicts]));
	let painting = $derived(variant === 'jigsaw' && tool === 'regions');

	function setDigit(cell: number, digit: number) {
		givens[cell] = givens[cell] === digit ? 0 : digit;
		unsure.delete(cell);
		unsure = new Set(unsure);
	}
	function erase() {
		if (selected === null) return;
		givens[selected] = 0;
		unsure.delete(selected);
		unsure = new Set(unsure);
	}
	function paint(cell: number) {
		wiggly[cell] = brush;
	}

	function key(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey || selected === null) return;
		const digit = e.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1];
		if (digit) setDigit(selected, +digit);
		else if (['Backspace', 'Delete', '0'].includes(e.key)) erase();
		else if (e.key.startsWith('Arrow')) {
			const r = Math.floor(selected / 9);
			const c = selected % 9;
			selected =
				e.key === 'ArrowUp'
					? ((r + 8) % 9) * 9 + c
					: e.key === 'ArrowDown'
						? ((r + 1) % 9) * 9 + c
						: e.key === 'ArrowLeft'
							? r * 9 + ((c + 8) % 9)
							: r * 9 + ((c + 1) % 9);
		} else return;
		e.preventDefault();
	}

	// The vision helper, offered only on a device that has been given its token.
	const canAsk = draft.fromScan && scan.ready && hasToken();
	let asking = $state(false);
	async function ask() {
		asking = true;
		try {
			const other = await scan.secondOpinion();
			const changed = new Set<number>();
			for (let i = 0; i < 81; i++) if (other.givens[i] !== givens[i]) changed.add(i);
			givens = [...other.givens];
			variant = other.variant;
			if (other.variant === 'jigsaw') wiggly = [...other.regions];
			unsure = changed;
			toast.show(
				changed.size
					? `${changed.size} ${changed.size === 1 ? 'square' : 'squares'} changed. Please check the underlined ones.`
					: 'The second reading agrees.',
				4000
			);
		} catch {
			toast.show("Couldn't get a second opinion just now.", 4000);
		} finally {
			asking = false;
		}
	}

	function done() {
		const final: Puzzle = JSON.parse(JSON.stringify(puzzle));
		let id = draft.id;
		if (id && store.get(id)) store.setPuzzle(id, final);
		else id = store.add(final);
		store.draft = null;
		router.replace('#/play/' + id);
	}

	let message = $derived.by(() => {
		if (!regionsOk) {
			return { bad: true, text: 'Each colour needs exactly 9 squares. The counts are on the colours below.' };
		}
		if (conflicts.size) return { bad: true, text: 'Two of the same number clash. Check the underlined squares.' };
		if (solutions === 'none')
			return { bad: true, text: "This can't be solved as it stands. Check it against the paper." };
		if (unsure.size)
			return { bad: false, text: 'Underlined squares were hard to read. Please check them.' };
		if (solutions === 'one') return { bad: false, text: 'Looks good: exactly one solution.' };
		if (solutions === 'many')
			return { bad: false, text: 'This has more than one solution. A number may be missing.' };
		return { bad: false, text: 'Tap a square, then a number. Copy the puzzle as printed.' };
	});
</script>

<svelte:window onkeydown={key} />

<div class="edit">
	<header>
		<button class="link" onclick={() => router.back()}>&#8249; Back</button>
		<span class="title smallcaps">{draft.fromScan ? 'Check the scan' : 'Printed numbers'}</span>
		<span class="spacer"></span>
	</header>

	<div class="seg" role="group" aria-label="Kind of puzzle">
		{#each VARIANTS as v (v)}
			<button class={{ on: variant === v }} aria-pressed={variant === v} onclick={() => (variant = v)}>
				{VARIANT_NAMES[v]}
			</button>
		{/each}
	</div>

	<div class="boardwrap">
		<Board
			{puzzle}
			bind:selected
			ondigit={setDigit}
			onpaint={painting ? paint : null}
			{flagged}
			tint={painting}
			inkIn={reveal}
		/>
		{#if draft.photo}
			<img
			 class={['photo', { reveal, show: showPhoto }]}
				src={draft.photo}
				alt="The photographed puzzle"
			/>
		{/if}
	</div>

	<p class={['msg', { bad: message.bad }]} aria-live="polite">{message.text}</p>

	<div class="controls">
		{#if variant === 'jigsaw'}
			<div class="seg small" role="group" aria-label="What to change">
				<button class={{ on: tool === 'numbers' }} onclick={() => (tool = 'numbers')}>Numbers</button>
				<button class={{ on: tool === 'regions' }} onclick={() => (tool = 'regions')}>Shapes</button>
			</div>
		{/if}

		{#if painting}
			<div class="swatches" role="group" aria-label="Colour to paint with">
				{#each TINTS as colour, k (k)}
					<button class={{ on: brush === k, off: regionCounts[k] !== 9 }}
						style="background:{colour}"
						aria-label="Colour {k + 1}, {regionCounts[k]} squares"
						aria-pressed={brush === k}
						onclick={() => (brush = k)}>{regionCounts[k]}</button
					>
				{/each}
			</div>
			<p class="hint">Pick a colour, then drag over the squares of one shape.</p>
		{:else}
			<Pad disabled={selected === null} ondigit={(d) => selected !== null && setDigit(selected, d)} onerase={erase} />
		{/if}

		{#if canAsk}
			<button class="btn" disabled={asking} onclick={ask}>
				{asking ? 'Reading it again…' : 'Not right? Get a second opinion'}
			</button>
		{/if}
		<div class="row">
			{#if draft.photo}
				<button class="btn" onclick={() => (showPhoto = !showPhoto)}>
					{showPhoto ? 'Hide photo' : 'Show photo'}
				</button>
			{/if}
			<button class="btn primary grow" disabled={!regionsOk || count === 0} onclick={done}>
				{draft.id ? 'Save' : 'Play'}
			</button>
		</div>
	</div>
</div>

<style>
	.edit {
		min-height: 100dvh;
		max-width: 560px;
		margin: 0 auto;
		padding: 0 10px calc(10px + env(safe-area-inset-bottom));
		display: flex;
		flex-direction: column;
		gap: 8px;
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
		color: var(--ink-soft);
	}
	.spacer {
		width: 70px;
	}
	.link {
		background: none;
		border: 0;
		min-height: 48px;
		min-width: 70px;
		text-align: left;
		padding: 0 6px;
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1.05rem;
		cursor: pointer;
	}
	.seg {
		display: flex;
		border: 2px solid var(--ink);
		border-radius: 3px;
		overflow: hidden;
	}
	.seg button {
		flex: 1;
		min-height: 46px;
		border: 0;
		background: var(--paper);
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1rem;
		cursor: pointer;
	}
	.seg button + button {
		border-left: 2px solid var(--ink);
	}
	.seg button.on {
		background: var(--ink);
		color: var(--paper);
	}
	.boardwrap {
		position: relative;
		width: min(100%, max(calc(100dvh - 450px), 300px));
		margin: 0 auto;
	}
	.photo {
		position: absolute;
		/* The grid's drawing has a small margin around the frame; the photo is cropped to the frame. */
		left: 0.873%;
		top: 0.873%;
		width: 98.254%;
		height: 98.254%;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.2s;
		filter: sepia(0.25);
	}
	.photo.show {
		opacity: 1;
	}
	.photo.reveal {
		animation: develop 2s ease-in-out both;
	}
	@keyframes develop {
		0%,
		25% {
			opacity: 1;
			filter: sepia(0.25) contrast(1);
		}
		60% {
			opacity: 0.8;
			filter: sepia(0.25) contrast(1.6) brightness(1.15);
		}
		100% {
			opacity: 0;
			filter: sepia(0.25) contrast(2) brightness(1.4);
		}
	}
	.msg {
		margin: 0;
		min-height: 2.6em;
		font-size: 0.95rem;
		font-style: italic;
		text-align: center;
		color: var(--ink-soft);
	}
	.msg.bad {
		color: var(--red);
		font-style: normal;
		font-weight: 700;
	}
	.controls {
		--pad-h: 50px;
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(9, 1fr);
		gap: 5px;
	}
	.swatches button {
		aspect-ratio: 1;
		min-height: 36px;
		border: 2px solid var(--ink);
		border-radius: 50%;
		font-family: var(--body);
		font-size: 0.85rem;
		font-weight: 700;
		color: #1c1b19;
		cursor: pointer;
		padding: 0;
	}
	.swatches button.on {
		outline: 3px solid var(--ink);
		outline-offset: 2px;
	}
	.swatches button.off {
		border-color: var(--red);
		border-style: dashed;
	}
	.hint {
		margin: 0;
		font-size: 0.9rem;
		text-align: center;
		color: var(--ink-soft);
	}
	.row {
		display: flex;
		gap: 10px;
	}
	.grow {
		flex: 1;
	}
</style>
