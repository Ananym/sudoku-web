<script lang="ts">
	import { type PlayState, isComplete, merged, peers, units } from '../puzzle';
	import { check } from '../solver';
	import { store } from '../store.svelte';
	import { router } from '../router.svelte';
	import { share, toast, VARIANT_NAMES } from '../ui.svelte';
	import { encode } from '../codec';
	import { hasToken, shelfSave } from '../scan/remote';
	import Board from '../components/Board.svelte';
	import Pad from '../components/Pad.svelte';
	import Diagram from '../components/Diagram.svelte';
	import { FACTS } from '../facts';

	let { id }: { id: string } = $props();

	// The page re-creates this component when the id changes, so reading it once is right.
	// svelte-ignore state_referenced_locally
	const entry = store.get(id)!;
	const puzzle = entry.puzzle;
	const peerList = peers(puzzle);
	const unitList = units(puzzle);

	let cur = $state<PlayState>({ values: [...entry.state.values], marks: [...entry.state.marks] });
	let undoStack = $state<PlayState[]>([]);
	let selected = $state<number | null>(null);
	let pencil = $state(false);
	let wrong = $state(new Set<number>());
	let ripple = $state<{ cells: Map<number, number>; nonce: number } | null>(null);
	let solved = $state(entry.solved);
	let stamp = $state(false);
	let menu = $state<HTMLDialogElement>();
	let factSheet = $state<HTMLDialogElement>();
	// svelte-ignore state_referenced_locally
	let factIndex = $state<number | null>(entry.solved ? store.awardFact(id, FACTS.length) : null);
	let fact = $derived(factIndex === null ? null : FACTS[factIndex]);

	const isGiven = (cell: number) => puzzle.givens[cell] !== 0;
	const clone = (s: PlayState): PlayState => ({ values: [...s.values], marks: [...s.marks] });
	const unitDone = (grid: number[], u: number[]) => {
		let mask = 0;
		for (const i of u) mask |= 1 << grid[i];
		return mask === 0b1111111110;
	};

	function commit(next: PlayState, cell: number | null) {
		const before = merged(puzzle, cur);
		undoStack.push(clone(cur));
		if (undoStack.length > 500) undoStack.shift();
		cur = next;
		wrong = new Set();
		store.setState(id, clone(next));

		const after = merged(puzzle, next);
		const nowSolved = isComplete(puzzle, next);
		const cells = new Map<number, number>();
		if (cell !== null) {
			const dist = (i: number) =>
				Math.abs((i % 9) - (cell % 9)) + Math.abs(Math.floor(i / 9) - Math.floor(cell / 9));
			if (nowSolved && !solved) {
				for (let i = 0; i < 81; i++) cells.set(i, dist(i));
			} else {
				for (const u of unitList) {
					if (!u.includes(cell) || !unitDone(after, u) || unitDone(before, u)) continue;
					for (const i of u) cells.set(i, dist(i));
				}
			}
		}
		if (cells.size) ripple = { cells, nonce: Date.now() };
		if (nowSolved && !solved) {
			selected = null;
			setTimeout(() => (stamp = true), 500);
			factIndex = store.awardFact(id, FACTS.length);
		}
		solved = nowSolved;
	}

	function enter(cell: number, digit: number, asPencil = pencil) {
		if (isGiven(cell)) return;
		const next = clone(cur);
		const bit = 1 << (digit - 1);
		if (asPencil) {
			next.values[cell] = 0;
			next.marks[cell] ^= bit;
		} else if (next.values[cell] === digit) {
			next.values[cell] = 0;
		} else {
			next.values[cell] = digit;
			next.marks[cell] = 0;
			if (store.settings.autoClear) for (const j of peerList[cell]) next.marks[j] &= ~bit;
		}
		commit(next, asPencil ? null : cell);
	}

	function erase() {
		if (selected === null || isGiven(selected)) return;
		if (!cur.values[selected] && !cur.marks[selected]) return;
		const next = clone(cur);
		next.values[selected] = 0;
		next.marks[selected] = 0;
		commit(next, null);
	}

	function undo() {
		const prev = undoStack.pop();
		if (!prev) return;
		cur = prev;
		wrong = new Set();
		stamp = false;
		solved = isComplete(puzzle, prev);
		store.setState(id, clone(prev));
	}

	function runCheck() {
		const res = check(puzzle, cur);
		if (res.unsolvable) {
			toast.show('This puzzle has no solution. The printed numbers may be wrong.', 4500);
			return;
		}
		wrong = res.wrong;
		const placed = cur.values.filter(Boolean).length;
		if (!placed) toast.show('Nothing to check yet');
		else if (res.wrong.size === 0) toast.show('All correct so far');
		else toast.show(res.wrong.size === 1 ? '1 number is wrong' : `${res.wrong.size} numbers are wrong`);
	}

	function restart() {
		menu?.close();
		if (!cur.values.some(Boolean) && !cur.marks.some(Boolean)) return;
		stamp = false;
		commit({ values: new Array(81).fill(0), marks: new Array(81).fill(0) }, null);
	}

	async function saveOnline() {
		menu?.close();
		try {
			await shelfSave(id, encode(puzzle, cur));
			toast.show('Saved online. Open "Puzzles saved online" on your other device.', 4500);
		} catch {
			toast.show("Couldn't save online just now.", 4000);
		}
	}

	function editPuzzle() {
		menu?.close();
		store.newDraft({ id, puzzle: JSON.parse(JSON.stringify(puzzle)) });
		router.go('#/edit');
	}

	function key(e: KeyboardEvent) {
		if (menu?.open || factSheet?.open) return;
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			undo();
			return;
		}
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const digit = e.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1];
		if (digit && selected !== null) {
			enter(selected, +digit, pencil !== e.shiftKey);
		} else if (['Backspace', 'Delete', '0'].includes(e.key)) {
			erase();
		} else if (e.key === ' ' || e.key.toLowerCase() === 'p') {
			pencil = !pencil;
		} else if (e.key.startsWith('Arrow')) {
			const s = selected ?? 40;
			const r = Math.floor(s / 9);
			const c = s % 9;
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

	let grid = $derived(merged(puzzle, cur));
	let left = $derived(grid.filter((v) => !v).length);

	// In pen mode, digits already used in the selected cell's row, column or region are faded
	// on the pad and the ring. They can still be written.
	let dim = $derived.by(() => {
		if (pencil || selected === null || isGiven(selected)) return 0;
		let mask = 0;
		for (const j of peerList[selected]) if (grid[j]) mask |= 1 << (grid[j] - 1);
		return mask;
	});

	// Optional: tint every row, column or region that has the same digit twice.
	let clash = $derived.by(() => {
		const cells = new Set<number>();
		if (!store.settings.autoCheck) return cells;
		for (const u of unitList) {
			let seen = 0;
			let dup = false;
			for (const i of u) {
				const bit = grid[i] ? 1 << grid[i] : 0;
				if (seen & bit) dup = true;
				seen |= bit;
			}
			if (dup) for (const i of u) cells.add(i);
		}
		return cells;
	});
</script>

<svelte:window onkeydown={key} />

<div class="play">
	<header>
		<button class="link" onclick={() => router.go('#/')} aria-label="Back to all puzzles">
			&#8249; Puzzles
		</button>
		<span class="title smallcaps">
			{VARIANT_NAMES[puzzle.variant]} &middot; {solved ? 'solved' : `${left} to go`}
		</span>
		<button class="link" onclick={() => menu?.showModal()}>Menu</button>
	</header>

	<div class="boardwrap">
		<Board
			{puzzle}
			state={cur}
			bind:selected
			{pencil}
			locked={isGiven}
			ondigit={(cell, d) => enter(cell, d)}
			{wrong}
			{clash}
			{dim}
			{ripple}
		/>
		{#if stamp}
			<button class="stamp" onclick={() => (stamp = false)} aria-label="Solved. Tap to dismiss.">
				<span>Solved</span>
			</button>
		{/if}
	</div>

	<div class="controls">
		<div class="row">
			<div class="mode" role="group" aria-label="Writing mode">
				<button class={{ on: !pencil }} aria-pressed={!pencil} onclick={() => (pencil = false)}>
					<span class="pen">5</span> Pen
				</button>
				<button class={{ on: pencil }} aria-pressed={pencil} onclick={() => (pencil = true)}>
					<span class="pencilmark">123</span> Pencil
				</button>
			</div>
			<button class="btn small" onclick={undo} disabled={!undoStack.length}>Undo</button>
			<button class="btn small" onclick={runCheck}>Check</button>
		</div>
		{#if solved && fact}
			<button class="reward" onclick={() => factSheet?.showModal()}>
				<span class="well smallcaps">Well done</span>
				<span class="earned">You've earned a sudoku fact</span>
				<span class="open">Read it &#8250;</span>
			</button>
		{:else}
			<Pad
				{pencil}
				{dim}
				disabled={selected === null || isGiven(selected)}
				ondigit={(d) => selected !== null && enter(selected, d)}
				onerase={erase}
			/>
		{/if}
	</div>
</div>

<dialog bind:this={menu} onclick={(e) => e.target === menu && menu?.close()}>
	<div class="sheet">
		<button class="btn" onclick={() => (menu?.close(), share(puzzle))}>Share this puzzle</button>
		<button class="btn" onclick={() => (menu?.close(), share(puzzle, cur))}>
			Share with my progress
		</button>
		{#if hasToken()}
			<button class="btn" onclick={saveOnline}>Save online, with my progress</button>
		{/if}
		<button class="btn" onclick={editPuzzle}>Fix the printed numbers</button>
		<button class="btn" onclick={restart}>Start again</button>
		<label class="setting">
			<input
				type="checkbox"
				bind:checked={store.settings.autoClear}
				onchange={() => store.saveSettings()}
			/>
			Tidy pencil marks when I write a number
		</label>
		<label class="setting">
			<input
				type="checkbox"
				bind:checked={store.settings.autoCheck}
				onchange={() => store.saveSettings()}
			/>
			Highlight rows, columns and boxes with a repeated number
		</label>
		<button class="btn quiet" onclick={() => menu?.close()}>Close</button>
	</div>
</dialog>

<dialog bind:this={factSheet} onclick={(e) => e.target === factSheet && factSheet?.close()}>
	{#if fact}
		<div class="sheet fact">
			<h2>{fact.title}</h2>
			{#if fact.diagram}
				<Diagram diagram={fact.diagram} />
			{/if}
			<p>{fact.text}</p>
			<button class="btn quiet" onclick={() => factSheet?.close()}>Close</button>
		</div>
	{/if}
</dialog>

<style>
	.reward {
		height: calc(2 * var(--pad-h, clamp(52px, 8.5dvh, 74px)) + 8px);
		border: 2px solid var(--ink);
		border-radius: 3px;
		background: var(--paper);
		box-shadow: 4px 4px 0 var(--ink);
		cursor: pointer;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		animation: rise 0.4s 0.9s ease-out both;
	}
	.well {
		color: var(--red);
		font-size: 1rem;
	}
	.earned {
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1.25rem;
	}
	.open {
		font-size: 0.95rem;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.fact {
		max-height: 88dvh;
		overflow-y: auto;
	}
	.fact h2 {
		margin: 0;
		font-family: var(--serif);
		font-size: 1.5rem;
		line-height: 1.15;
		text-align: center;
	}
	.fact p {
		margin: 0;
		line-height: 1.5;
	}
	.play {
		height: 100dvh;
		max-width: 560px;
		margin: 0 auto;
		padding: 0 10px calc(10px + env(safe-area-inset-bottom));
		display: flex;
		flex-direction: column;
		gap: 10px;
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
	.boardwrap {
		position: relative;
		width: min(100%, calc(100dvh - 300px));
		margin: 0 auto;
	}
	.controls {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.row {
		display: flex;
		gap: 8px;
		align-items: stretch;
	}
	.mode {
		flex: 1;
		display: flex;
		border: 2px solid var(--ink);
		border-radius: 3px;
		overflow: hidden;
	}
	.mode button {
		flex: 1;
		min-height: 52px;
		border: 0;
		background: var(--paper);
		font-family: var(--serif);
		font-weight: 700;
		font-size: 1rem;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
	}
	.mode button.on {
		background: var(--ink);
		color: var(--paper);
	}
	.pen {
		font-family: var(--hand);
		font-size: 1.5rem;
		line-height: 1;
	}
	.pencilmark {
		font-family: var(--hand);
		font-size: 0.8rem;
		letter-spacing: 1px;
	}
	.btn.small {
		min-height: 52px;
		padding: 0 0.8em;
		font-size: 1rem;
	}

	.stamp {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: none;
		border: 0;
		cursor: pointer;
	}
	.stamp span {
		font-family: var(--serif);
		font-weight: 900;
		font-size: clamp(3rem, 17vw, 6rem);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--red);
		border: 0.09em solid var(--red);
		border-radius: 0.12em;
		padding: 0 0.25em;
		transform: rotate(-12deg);
		background: color-mix(in srgb, var(--paper) 70%, transparent);
		/* Patchy ink, like a rubber stamp. */
		mask-image:
			radial-gradient(circle at 20% 30%, #0000 0 3px, #000 4px),
			radial-gradient(circle at 70% 60%, #0000 0 2px, #000 3px),
			radial-gradient(circle at 45% 80%, #0000 0 4px, #000 5px);
		mask-composite: intersect;
		mask-size:
			37px 31px,
			23px 29px,
			53px 47px;
		animation: thud 0.45s cubic-bezier(0.3, 0, 0.2, 1) both;
	}
	@keyframes thud {
		0% {
			transform: rotate(-4deg) scale(3.2);
			opacity: 0;
		}
		60% {
			transform: rotate(-12deg) scale(0.94);
			opacity: 1;
		}
		80% {
			transform: rotate(-12deg) scale(1.04);
		}
		100% {
			transform: rotate(-12deg) scale(1);
		}
	}

	dialog {
		border: 0;
		padding: 0;
		margin: auto auto 0;
		width: 100%;
		max-width: 560px;
		max-height: 100dvh;
		overflow: visible;
		background: none;
		color: inherit;
	}
	dialog::backdrop {
		background: #0008;
	}
	.sheet {
		background: var(--paper);
		border-top: 3px double var(--ink);
		padding: 18px 16px calc(14px + env(safe-area-inset-bottom));
		display: flex;
		flex-direction: column;
		gap: 12px;
		animation: rise 0.2s ease-out;
	}
	.setting {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 48px;
	}
	.setting input {
		width: 24px;
		height: 24px;
		accent-color: var(--ink);
	}
	@keyframes rise {
		from {
			transform: translateY(40px);
			opacity: 0;
		}
	}
</style>
