<script lang="ts">
	import { onMount } from 'svelte'
	import { placedFacets } from 'core/manage/hourglass'
	import { SHOW_AFTER_MS } from 'core/manage/vaultRun'
	import Hourglass from 'app/kit/Hourglass.svelte'
	import { startTips } from 'app/kit/tipCarousel.svelte'
	import Tips from 'app/kit/Tips.svelte'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		/** The notes read so far, out of `total`. */
		done: number
		total: number
		/** On screen: not at once, most vaults being read before. */
		shown?: boolean
	}

	let { plugin, done, total, shown = $bindable(false) }: Props = $props()

	const LABEL = 'Reading your notes…'

	// svelte-ignore state_referenced_locally -- the plugin never changes
	const tips = startTips(plugin)

	onMount(() => {
		const timer = window.setTimeout(() => (shown = true), SHOW_AFTER_MS)
		return () => {
			window.clearTimeout(timer)
			shown = false
			tips.end()
		}
	})
</script>

{#if shown}
	<div class="plan-loading">
		<Hourglass placed={placedFacets(done, total)} />
		<p
			role="progressbar"
			aria-label={LABEL}
			aria-valuemin={0}
			aria-valuemax={total}
			aria-valuenow={done}
		>
			{LABEL}
		</p>
		<Tips carousel={tips.carousel} device={tips.device} />
	</div>
{/if}

<style>
	.plan-loading {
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
