<script lang="ts">
	import type { Puzzle, PlayState } from '../puzzle';
	import Grid from './Grid.svelte';

	interface Props {
		puzzle: Puzzle;
		state?: PlayState | null;
		selected: number | null;
		/** Pencil-mark mode: the ring toggles small digits. */
		pencil?: boolean;
		/** Cells that cannot be changed. */
		locked?: (cell: number) => boolean;
		ondigit?: (cell: number, digit: number) => void;
		/** When set, dragging paints cells instead of opening the ring. */
		onpaint?: ((cell: number) => void) | null;
		wrong?: Set<number>;
		clash?: Set<number>;
		/** Bit d-1 set: digit d would clash in the selected cell, so show it faded. */
		dim?: number;
		flagged?: Set<number>;
		tint?: boolean;
		ripple?: { cells: Map<number, number>; nonce: number } | null;
		inkIn?: boolean;
	}

	let {
		puzzle,
		state: play = null,
		selected = $bindable(),
		pencil = false,
		locked,
		ondigit,
		onpaint = null,
		wrong,
		clash,
		dim = 0,
		flagged,
		tint = false,
		ripple = null,
		inkIn = false
	}: Props = $props();

	const RADIUS = 86; // centre of the ring to centre of each digit, in CSS px
	const BUBBLE = 46;
	const DEAD = 24; // movement below this picks nothing
	const EDGE = RADIUS + BUBBLE / 2 + 6;

	let svg = $state<SVGSVGElement>();
	let drag = $state<{
		id: number;
		cell: number;
		downX: number;
		downY: number;
		x: number;
		y: number;
		cx: number;
		cy: number;
		shown: boolean;
	} | null>(null);
	let holdTimer: ReturnType<typeof setTimeout> | undefined;

	function cellAt(clientX: number, clientY: number): number | null {
		if (!svg) return null;
		const pt = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM()!.inverse());
		const c = Math.floor(pt.x / 100);
		const r = Math.floor(pt.y / 100);
		if (c < 0 || c > 8 || r < 0 || r > 8) return null;
		return r * 9 + c;
	}

	let active = $derived.by(() => {
		if (!drag) return 0;
		const dx = drag.x - drag.downX;
		const dy = drag.y - drag.downY;
		if (Math.hypot(dx, dy) < DEAD) return 0;
		// Angle clockwise from straight up; 1 sits at the top.
		const a = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
		return (Math.round(a / ((Math.PI * 2) / 9)) % 9) + 1;
	});

	function down(e: PointerEvent) {
		if (e.button !== 0) return;
		const cell = cellAt(e.clientX, e.clientY);
		if (cell === null) return;
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
		e.preventDefault();
		if (onpaint) {
			drag = { id: e.pointerId, cell, downX: 0, downY: 0, x: 0, y: 0, cx: 0, cy: 0, shown: false };
			onpaint(cell);
			return;
		}
		selected = cell;
		if (locked?.(cell) || !ondigit) return;
		// The ring is centred on the finger, but pushed inwards near the screen edge. Picking is
		// by direction of travel only, so it still works when the ring is not under the finger.
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		drag = {
			id: e.pointerId,
			cell,
			downX: e.clientX,
			downY: e.clientY,
			x: e.clientX,
			y: e.clientY,
			cx: Math.min(Math.max(e.clientX, EDGE), vw - EDGE),
			cy: Math.min(Math.max(e.clientY, EDGE), vh - EDGE),
			shown: false
		};
		clearTimeout(holdTimer);
		holdTimer = setTimeout(() => drag && (drag.shown = true), 180);
	}

	function move(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.id) return;
		if (onpaint) {
			const cell = cellAt(e.clientX, e.clientY);
			if (cell !== null && cell !== drag.cell) {
				drag.cell = cell;
				onpaint(cell);
			}
			return;
		}
		drag.x = e.clientX;
		drag.y = e.clientY;
		if (!drag.shown && Math.hypot(drag.x - drag.downX, drag.y - drag.downY) > 8) drag.shown = true;
	}

	function up(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.id) return;
		clearTimeout(holdTimer);
		const digit = active;
		const cell = drag.cell;
		const painting = !!onpaint;
		drag = null;
		if (!painting && digit) ondigit?.(cell, digit);
	}

	function cancel() {
		clearTimeout(holdTimer);
		drag = null;
	}

	let preview = $derived(
		drag && drag.shown && active && !onpaint ? { cell: drag.cell, digit: active, pencil } : null
	);
</script>

<div
	class="board"
	role="application"
	aria-label="Sudoku board. Press a cell and drag towards a digit."
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={cancel}
	oncontextmenu={(e) => e.preventDefault()}
>
	<Grid
		bind:el={svg}
		{puzzle}
		state={play}
		{selected}
		{wrong}
		{clash}
		{flagged}
		{preview}
		{tint}
		{ripple}
		{inkIn}
	/>
</div>

{#if drag && drag.shown && !onpaint}
	<div class={['ring', { pencil }]} style="left:{drag.cx}px;top:{drag.cy}px">
		<div class="disc"></div>
		{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as d (d)}
			{const a = $derived(((d - 1) * Math.PI * 2) / 9)}
			<span
			 class={['digit', { on: active === d, dim: dim & (1 << (d - 1)) }]}
				style="left:{Math.sin(a) * RADIUS}px;top:{-Math.cos(a) * RADIUS}px">{d}</span
			>
		{/each}
		<span
		 class={['cursor', { idle: !active }]}
			style="left:{Math.max(-RADIUS, Math.min(RADIUS, drag.x - drag.downX))}px;top:{Math.max(
				-RADIUS,
				Math.min(RADIUS, drag.y - drag.downY)
			)}px"
		></span>
	</div>
{/if}

<style>
	.board {
		touch-action: none;
		cursor: pointer;
	}
	.ring {
		position: fixed;
		z-index: 50;
		width: 0;
		height: 0;
		pointer-events: none;
		animation: open 0.14s cubic-bezier(0.2, 1.3, 0.4, 1);
	}
	.disc {
		position: absolute;
		left: -118px;
		top: -118px;
		width: 236px;
		height: 236px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--paper) 88%, transparent);
		border: 2px solid var(--ink);
		box-shadow: 0 6px 24px #0005;
		backdrop-filter: blur(2px);
	}
	.pencil .disc {
		border-style: dashed;
		border-color: var(--pencil);
	}
	.digit {
		position: absolute;
		width: 46px;
		height: 46px;
		margin: -23px 0 0 -23px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		font-family: var(--hand);
		font-size: 30px;
		line-height: 1;
		color: var(--pen);
		transition:
			transform 0.08s,
			background 0.08s;
	}
	.pencil .digit {
		color: var(--pencil);
	}
	.digit.dim:not(.on) {
		opacity: 0.25;
	}
	.digit.on.dim {
		background: color-mix(in srgb, var(--pen) 45%, var(--paper));
	}
	.digit.on {
		background: var(--pen);
		color: var(--paper);
		transform: scale(1.45);
		box-shadow: 0 2px 8px #0006;
	}
	.pencil .digit.on {
		background: var(--pencil);
	}
	.cursor {
		position: absolute;
		width: 14px;
		height: 14px;
		margin: -7px 0 0 -7px;
		border-radius: 50%;
		background: var(--ink);
		opacity: 0.55;
	}
	.cursor.idle {
		opacity: 0.25;
	}
	@keyframes open {
		from {
			transform: scale(0.5);
			opacity: 0;
		}
		to {
			transform: scale(1);
			opacity: 1;
		}
	}
</style>
