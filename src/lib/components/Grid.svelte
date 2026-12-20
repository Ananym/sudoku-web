<script lang="ts">
	import { type Puzzle, type PlayState, I_CELLS, wallsFromRegions } from '../puzzle';

	interface Props {
		puzzle: Puzzle;
		state?: PlayState | null;
		selected?: number | null;
		/** Cells to circle in red. */
		wrong?: Set<number>;
		/** Cells in a row, column or region that breaks the rules, tinted lightly. */
		clash?: Set<number>;
		/** Cells to underline as doubtful. */
		flagged?: Set<number>;
		/** A digit being hovered in the ring, shown faintly in its cell. */
		preview?: { cell: number; digit: number; pencil: boolean } | null;
		/** Colour each region, for editing wiggly borders. */
		tint?: boolean;
		/** Small, static version for the history list. */
		mini?: boolean;
		/** Cells to flash, with a stagger step each. `nonce` restarts the animation. */
		ripple?: { cells: Map<number, number>; nonce: number } | null;
		/** Stagger the printed digits appearing (after a scan). */
		inkIn?: boolean;
		el?: SVGSVGElement;
	}

	let {
		puzzle,
		state: play = null,
		selected = null,
		wrong,
		clash,
		flagged,
		preview = null,
		tint = false,
		mini = false,
		ripple = null,
		inkIn = false,
		el = $bindable()
	}: Props = $props();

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

	const x = (i: number) => (i % 9) * 100;
	const y = (i: number) => Math.floor(i / 9) * 100;

	let walls = $derived.by(() => {
		const { right, down } = wallsFromRegions(puzzle.regions);
		let d = '';
		for (let r = 0; r < 9; r++)
			for (let c = 0; c < 8; c++)
				if (right[r * 8 + c]) d += `M${(c + 1) * 100} ${r * 100}v100`;
		for (let r = 0; r < 8; r++)
			for (let c = 0; c < 9; c++) if (down[r * 9 + c]) d += `M${c * 100} ${(r + 1) * 100}h100`;
		return d;
	});

	const cells = Array.from({ length: 81 }, (_, i) => i);
	const markPos = (d: number) => ({
		mx: 20 + ((d - 1) % 3) * 30,
		my: 27 + Math.floor((d - 1) / 3) * 30
	});
</script>

<svg
	bind:this={el}
 class={['grid', { mini }]}
	viewBox="-8 -8 916 916"
	role="img"
	aria-label="Sudoku grid"
>
	<rect class="paper" x="0" y="0" width="900" height="900" />

	{#if tint}
		{#each cells as i (i)}
			<rect
				x={x(i)}
				y={y(i)}
				width="100"
				height="100"
				fill={TINTS[puzzle.regions[i]] ?? '#ccc'}
				opacity="0.55"
			/>
		{/each}
	{/if}

	{#if puzzle.variant === 'idoku'}
		{#each I_CELLS as i (i)}
			<rect class="ishade" x={x(i)} y={y(i)} width="100" height="100" />
		{/each}
	{/if}

	{#if clash?.size}
		<defs>
			<pattern id="clash-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
				<line class="hatch" x1="0" y1="0" x2="0" y2="14" />
			</pattern>
		</defs>
		{#each [...clash] as i (i)}
			<rect class="clash" x={x(i)} y={y(i)} width="100" height="100" />
		{/each}
	{/if}

	{#if selected !== null && !mini}
		<rect class="selected" x={x(selected)} y={y(selected)} width="100" height="100" />
	{/if}

	{#if ripple}
		{#key ripple.nonce}
			{#each [...ripple.cells] as [i, step] (i)}
				<rect
					class="ripple"
					x={x(i)}
					y={y(i)}
					width="100"
					height="100"
					style="animation-delay:{step * 45}ms"
				/>
			{/each}
		{/key}
	{/if}

	<path
		class="thin"
		d={Array.from({ length: 8 }, (_, k) => `M${(k + 1) * 100} 0v900M0 ${(k + 1) * 100}h900`).join(
			''
		)}
	/>
	<path class="thick" d={walls} />
	<rect class="frame" x="0" y="0" width="900" height="900" />

	{#each cells as i (i)}
		{const given = $derived(puzzle.givens[i])}
		{const placed = $derived(play?.values[i] ?? 0)}
		{const marks = $derived(play?.marks[i] ?? 0)}
		{const pv = $derived(preview && preview.cell === i ? preview : null)}
		{#if given}
			<text
			 class={['given', { inkin: inkIn }]}
				style={inkIn ? `animation-delay:${400 + i * 12}ms` : undefined}
				x={x(i) + 50}
				y={y(i) + 52}>{given}</text
			>
		{:else if pv && !pv.pencil}
			<text class="placed ghost" x={x(i) + 50} y={y(i) + 54}>{pv.digit}</text>
		{:else if placed}
			{#key placed}
				<text class="placed" x={x(i) + 50} y={y(i) + 54}>{placed}</text>
			{/key}
		{:else if !mini}
			{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as d (d)}
				{const on = $derived((marks >> (d - 1)) & 1)}
				{const ghost = $derived(pv?.pencil && pv.digit === d)}
				{#if on || ghost}
					{const { mx, my } = $derived(markPos(d))}
					<text class={['mark', { ghost, off: ghost && on }]} x={x(i) + mx} y={y(i) + my}
						>{d}</text
					>
				{/if}
			{/each}
		{/if}
		{#if flagged?.has(i)}
			<path class="flag" d="M{x(i) + 22} {y(i) + 88}q14 -8 28 0t28 0" />
		{/if}
		{#if wrong?.has(i)}
			<path
				class="wrong"
				d="M{x(i) + 50} {y(i) + 10}c-34 0 -42 22 -42 42s14 40 44 40s40 -20 40 -42s-16 -44 -50 -38"
			/>
		{/if}
	{/each}
</svg>

<style>
	.grid {
		display: block;
		width: 100%;
		height: auto;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.paper {
		fill: var(--paper);
	}
	.ishade {
		fill: var(--shade);
		opacity: 0.75;
	}
	.clash {
		fill: url(#clash-hatch);
	}
	.hatch {
		stroke: var(--red);
		stroke-width: 3;
		opacity: 0.3;
	}
	.selected {
		fill: var(--select);
		opacity: 0.6;
	}
	.thin {
		stroke: var(--ink);
		stroke-width: 1.5;
		opacity: 0.55;
		fill: none;
	}
	.thick {
		stroke: var(--ink);
		stroke-width: 7;
		stroke-linecap: square;
		fill: none;
	}
	.frame {
		stroke: var(--ink);
		stroke-width: 9;
		fill: none;
	}
	text {
		text-anchor: middle;
		dominant-baseline: central;
		pointer-events: none;
	}
	.given {
		font-family: var(--serif);
		font-weight: 700;
		font-size: 62px;
		fill: var(--ink);
	}
	.given.inkin {
		animation: inkin 0.5s both;
	}
	.placed {
		font-family: var(--hand);
		font-size: 78px;
		fill: var(--pen);
		transform-box: fill-box;
		transform-origin: center;
		animation: scribble 0.28s cubic-bezier(0.2, 1.4, 0.4, 1) both;
	}
	.mark {
		font-family: var(--hand);
		font-size: 33px;
		fill: var(--pencil);
	}
	.ghost {
		opacity: 0.45;
		animation: none;
	}
	.mark.ghost.off {
		opacity: 1;
		text-decoration: line-through;
		fill: var(--red);
	}
	.flag {
		stroke: var(--red);
		stroke-width: 4;
		fill: none;
		stroke-linecap: round;
	}
	.wrong {
		stroke: var(--red);
		stroke-width: 5;
		fill: none;
		stroke-linecap: round;
		stroke-dasharray: 300;
		stroke-dashoffset: 300;
		animation: draw 0.45s ease-out forwards;
	}
	.ripple {
		fill: var(--pen);
		opacity: 0;
		animation: ripple 0.6s ease-out;
		pointer-events: none;
	}
	.mini .thin {
		stroke-width: 3;
	}
	.mini .thick {
		stroke-width: 12;
	}
	.mini .frame {
		stroke-width: 14;
	}
	.mini .placed,
	.mini .given {
		animation: none;
		font-size: 74px;
	}

	@keyframes scribble {
		from {
			opacity: 0;
			transform: scale(1.6) rotate(-8deg);
		}
		to {
			opacity: 1;
			transform: scale(1) rotate(0);
		}
	}
	@keyframes inkin {
		from {
			opacity: 0;
			filter: blur(6px);
		}
		to {
			opacity: 1;
			filter: blur(0);
		}
	}
	@keyframes draw {
		to {
			stroke-dashoffset: 0;
		}
	}
	@keyframes ripple {
		0% {
			opacity: 0;
		}
		30% {
			opacity: 0.28;
		}
		100% {
			opacity: 0;
		}
	}
</style>
