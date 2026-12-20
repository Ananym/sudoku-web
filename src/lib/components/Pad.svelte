<script lang="ts">
	interface Props {
		ondigit: (digit: number) => void;
		onerase: () => void;
		pencil?: boolean;
		disabled?: boolean;
		/** Bit d-1 set: digit d would clash in the selected cell, so show it faded. */
		dim?: number;
	}
	let { ondigit, onerase, pencil = false, disabled = false, dim = 0 }: Props = $props();
</script>

<div class={['pad', { pencil }]}>
	{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as d (d)}
		<button type="button" class={{ dim: dim & (1 << (d - 1)) }} {disabled} onclick={() => ondigit(d)}
			>{d}</button
		>
	{/each}
	<button type="button" class="erase" {disabled} onclick={onerase} aria-label="Rub out">
		<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
			<path
				d="M8 5h12v14H8l-6-7z M11 9l6 6 M17 9l-6 6"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linejoin="round"
				stroke-linecap="round"
			/>
		</svg>
	</button>
</div>

<style>
	.pad {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 8px;
	}
	button {
		height: var(--pad-h, clamp(52px, 8.5dvh, 74px));
		border: 2px solid var(--ink);
		border-radius: 3px;
		background: var(--paper);
		font-family: var(--hand);
		font-size: 34px;
		line-height: 1;
		color: var(--pen);
		cursor: pointer;
		display: grid;
		place-items: center;
		transition: transform 0.06s;
	}
	.pencil button:not(.erase) {
		color: var(--pencil);
		border-style: dashed;
		font-size: 26px;
	}
	button:active:not(:disabled) {
		transform: scale(0.93);
		background: var(--paper-deep);
	}
	button.dim:not(:disabled) {
		color: color-mix(in srgb, var(--pen) 28%, var(--paper));
		border-color: color-mix(in srgb, var(--ink) 35%, var(--paper));
	}
	button:disabled {
		opacity: 0.4;
	}
	.erase {
		color: var(--ink);
	}
</style>
