<script lang="ts">
	import type { FactDiagram } from '../facts';

	let { diagram }: { diagram: FactDiagram } = $props();

	const n = $derived(diagram.size);
	const box = $derived(n === 9 ? 3 : 2);
	const cells = $derived(Array.from({ length: n * n }, (_, i) => i));
	const a = $derived(new Set(diagram.a ?? []));
	const b = $derived(new Set(diagram.b ?? []));
	const lines = (step: number) => {
		let d = '';
		for (let k = step; k < n; k += step) d += `M${k * 100} 0v${n * 100}M0 ${k * 100}h${n * 100}`;
		return d;
	};
</script>

<figure>
	<svg viewBox="-6 -6 {n * 100 + 12} {n * 100 + 12}" class={{ small: n === 4 }} role="img" aria-label={diagram.caption ?? 'Diagram'}>
		<rect class="paper" width={n * 100} height={n * 100} />
		{#each cells as i (i)}
			{#if a.has(i) || b.has(i)}
				<rect
					class={a.has(i) ? 'a' : 'b'}
					x={(i % n) * 100}
					y={Math.floor(i / n) * 100}
					width="100"
					height="100"
				/>
			{/if}
		{/each}
		<path class="thin" d={lines(1)} />
		<path class="thick" d={lines(box)} />
		<rect class="frame" width={n * 100} height={n * 100} />
		{#each cells as i (i)}
			{#if /[1-9]/.test(diagram.digits[i] ?? '')}
				<text x={(i % n) * 100 + 50} y={Math.floor(i / n) * 100 + 54}>{diagram.digits[i]}</text>
			{/if}
		{/each}
	</svg>
	{#if diagram.caption}
		<figcaption>{diagram.caption}</figcaption>
	{/if}
</figure>

<style>
	figure {
		margin: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}
	svg {
		width: min(100%, 250px);
		display: block;
	}
	svg.small {
		width: min(100%, 150px);
	}
	.paper {
		fill: var(--paper);
	}
	.a {
		fill: var(--select);
		opacity: 0.8;
	}
	.b {
		fill: var(--shade);
		opacity: 0.85;
	}
	.thin {
		stroke: var(--ink);
		stroke-width: 1.5;
		opacity: 0.45;
		fill: none;
	}
	.thick,
	.frame {
		stroke: var(--ink);
		stroke-width: 7;
		fill: none;
	}
	text {
		font-family: var(--serif);
		font-weight: 700;
		font-size: 60px;
		fill: var(--ink);
		text-anchor: middle;
		dominant-baseline: central;
	}
	figcaption {
		font-size: 0.85rem;
		color: var(--ink-soft);
		text-align: center;
	}
</style>
