<script lang="ts">
	import { onMount } from 'svelte'
	import { placedFacets, waitingFacets } from 'core/manage/hourglass'
	import { SHOW_AFTER_MS } from 'core/manage/vaultRun'
	import type TaskTimeTracker from 'main'
	import Hourglass from './Hourglass.svelte'
	import { startTips } from './tipCarousel.svelte'
	import Tips from './Tips.svelte'

	type Props = {
		plugin: TaskTimeTracker
		/** The notes read so far; without it, the hourglass builds up over and over. */
		progress?: { done: number; total: number } | null
		/** Off where the loader is a small part of a page. */
		withTips?: boolean
		/** On screen: not at once, most waits being over before. */
		shown?: boolean
	}

	let {
		plugin,
		progress = null,
		withTips = true,
		shown = $bindable(false),
	}: Props = $props()

	const LABEL = 'Reading your notes…'
	const STEP_MS = 200

	let step = $state(0)
	const placed = $derived(
		progress ? placedFacets(progress.done, progress.total) : waitingFacets(step)
	)

	// svelte-ignore state_referenced_locally -- neither ever changes
	const tips = withTips ? startTips(plugin) : null

	$effect(() => {
		if (!shown || progress) return
		const timer = window.setInterval(() => step++, STEP_MS)
		return () => window.clearInterval(timer)
	})

	onMount(() => {
		const timer = window.setTimeout(() => (shown = true), SHOW_AFTER_MS)
		return () => {
			window.clearTimeout(timer)
			shown = false
			tips?.end()
		}
	})
</script>

{#if shown}
	<div class="notes-loading">
		<Hourglass {placed} />
		<p
			role="progressbar"
			aria-label={LABEL}
			aria-valuemin={progress ? 0 : undefined}
			aria-valuemax={progress?.total}
			aria-valuenow={progress?.done}
		>
			{LABEL}
		</p>
		{#if tips}
			<Tips carousel={tips.carousel} device={tips.device} />
		{/if}
	</div>
{/if}

<style>
	.notes-loading {
		--facet-gap: var(--background-primary);
		width: 100%;
		max-width: 460px;
		margin: auto;
	}

	p {
		margin: var(--size-4-4) 0 0;
		text-align: center;
		color: var(--text-muted);
	}
</style>
