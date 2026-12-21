<script lang="ts">
	import { router } from '../router.svelte';
	import { centre, insideQuad } from '../scan/detect';
	import { scan } from '../scan/session.svelte';

	let svg = $state<SVGSVGElement>();
	let dragging = $state<number | null>(null);

	function toImage(e: PointerEvent) {
		const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg!.getScreenCTM()!.inverse());
		return {
			x: Math.min(Math.max(pt.x, 0), scan.width),
			y: Math.min(Math.max(pt.y, 0), scan.height)
		};
	}

	function down(e: PointerEvent) {
		const p = toImage(e);
		// A tap on one of the other puzzles in the photo switches to it.
		const nearHandle = scan.corners.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < r * 1.5);
		if (!nearHandle) {
			const other = scan.grids.findIndex((g, i) => i !== scan.chosen && insideQuad(p, g));
			if (other >= 0) return scan.choose(other);
		}
		if (scan.chosen < 0) return;
		// Otherwise grab whichever corner is nearest, so the handles needn't be hit exactly.
		let best = 0;
		let bestD = Infinity;
		scan.corners.forEach((c, i) => {
			const d = Math.hypot(c.x - p.x, c.y - p.y);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		});
		dragging = best;
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
		scan.corners[best] = p;
	}
	function move(e: PointerEvent) {
		if (dragging !== null) scan.corners[dragging] = toImage(e);
	}

	let outline = $derived(scan.corners.map((c) => `${c.x},${c.y}`).join(' '));
	let r = $derived(Math.max(scan.width, scan.height) / 28);
</script>

<div class="scan">
	<header>
		<button class="link" onclick={() => router.back()}>&#8249; Back</button>
		<span class="title smallcaps">Find the grid</span>
		<span class="spacer"></span>
	</header>

	<p class="msg">
		{#if scan.chosen < 0}
			I found {scan.grids.length} puzzles. Tap the one you want.
		{:else if scan.grids.length > 1}
			Is the red outline on the edge of the puzzle? Drag a corner if not, or tap another puzzle.
		{:else if scan.found}
			Is the red outline on the edge of the puzzle? Drag a corner if not.
		{:else}
			I couldn't find the puzzle. Drag the four corners onto the corners of the grid.
		{/if}
	</p>

	<div class="photo">
		<svg
			bind:this={svg}
			viewBox="0 0 {scan.width} {scan.height}"
			role="application"
			aria-label="Photo with the grid outlined. Drag the corners to adjust."
			onpointerdown={down}
			onpointermove={move}
			onpointerup={() => (dragging = null)}
			onpointercancel={() => (dragging = null)}
		>
			<image href={scan.previewUrl} width={scan.width} height={scan.height} />
			{#each scan.grids as g, i (i)}
				{#if i !== scan.chosen}
					{const c = $derived(centre(g))}
					<polygon class="other" points={g.map((p) => `${p.x},${p.y}`).join(' ')} />
					<circle class="badge" cx={c.x} cy={c.y} r={r * 1.6} />
					<text x={c.x} y={c.y} font-size={r * 2} dy="0.35em">{i + 1}</text>
				{/if}
			{/each}
			{#if scan.chosen >= 0}
				<polygon points={outline} />
			{/if}
			{#each scan.corners as c, i (i)}
				<circle class={{ active: dragging === i }} cx={c.x} cy={c.y} {r} />
			{/each}
		</svg>
	</div>

	{#if scan.error}
		<p class="error" role="alert">{scan.error}</p>
	{/if}

	<div class="row">
		<button
			class="btn primary grow"
			disabled={scan.busy || scan.chosen < 0}
			onclick={() => scan.read()}
		>
			{scan.busy ? scan.status || 'Reading…' : scan.chosen < 0 ? 'Tap a puzzle first' : 'Read the puzzle'}
		</button>
	</div>
</div>

<style>
	.scan {
		min-height: 100dvh;
		max-width: 720px;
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
	.msg {
		margin: 0;
		text-align: center;
		font-style: italic;
		color: var(--ink-soft);
	}
	.photo {
		flex: 1;
		min-height: 0;
		display: grid;
		place-items: center;
	}
	svg {
		display: block;
		max-width: 100%;
		max-height: calc(100dvh - 220px);
		touch-action: none;
		border: 2px solid var(--ink);
	}
	polygon {
		fill: #b3261e22;
		stroke: #e0352b;
		stroke-width: 3;
		vector-effect: non-scaling-stroke;
	}
	circle {
		fill: #e0352b55;
		stroke: #fff;
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
	}
	circle.active {
		fill: #e0352b22;
	}
	polygon.other {
		fill: #1c1a1733;
		stroke: #fff;
		stroke-dasharray: 8 6;
		cursor: pointer;
	}
	circle.badge {
		fill: #1c1a17cc;
		pointer-events: none;
	}
	text {
		fill: #fff;
		font-family: var(--serif);
		font-weight: 700;
		text-anchor: middle;
		pointer-events: none;
	}
	.error {
		margin: 0;
		color: var(--red);
		font-weight: 700;
		text-align: center;
	}
	.row {
		display: flex;
	}
	.grow {
		flex: 1;
	}
</style>
