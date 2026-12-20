<script lang="ts">
	import '../app.css';
	import { asset } from '$app/paths';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<title>The Puzzle Page</title>
	<meta name="description" content="Photograph a newspaper sudoku and play it on your phone." />
	<link rel="icon" href={asset('icon.svg')} type="image/svg+xml" />
	<link rel="apple-touch-icon" href={asset('icon-192.png')} />
	<link rel="manifest" href={asset('manifest.webmanifest')} />
	<meta name="theme-color" content="#f3eee2" media="(prefers-color-scheme: light)" />
	<meta name="theme-color" content="#181715" media="(prefers-color-scheme: dark)" />
</svelte:head>

{@render children()}
