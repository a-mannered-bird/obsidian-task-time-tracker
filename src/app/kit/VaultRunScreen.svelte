<script lang="ts">
	import { placedFacets } from 'core/manage/hourglass'
	import type { TipDevice } from 'core/manage/tips'
	import { FINISHED, KEEP_OPEN, progressText } from 'core/manage/vaultRun'
	import Hourglass from './Hourglass.svelte'
	import { icon } from './icon'
	import type { TipCarousel } from './tipCarousel.svelte'
	import Tips from './Tips.svelte'
	import type { VaultRunState } from './vaultRunState.svelte'

	let {
		run,
		title,
		tips,
		device,
		close,
	}: {
		run: VaultRunState
		title: string
		tips: TipCarousel
		device: TipDevice
		close: () => void
	} = $props()

	let closeButton = $state<HTMLButtonElement>()
	// Enter or Space dismisses the screen once the run is over.
	$effect(() => closeButton?.focus())
</script>

{#if run.problem}
	<div role="alert">
		<p>
			<span
				class="task-time-tracker-inline-icon is-warning"
				use:icon={'lucide-triangle-alert'}
			></span>{run.problem.message}
		</p>
		{#if run.problem.failures.length > 0}
			<ul class="failures">
				{#each run.problem.failures as failure (failure.path)}
					<li>{failure.path} <span class="reason">{failure.message}</span></li>
				{/each}
			</ul>
		{/if}
	</div>
	<div class="modal-button-container">
		<button class="mod-cta" onclick={close}>Close</button>
	</div>
{:else}
	<Hourglass placed={placedFacets(run.done, run.total)} />
	<p
		class="progress"
		role="progressbar"
		aria-label={title}
		aria-valuemin={0}
		aria-valuemax={run.total}
		aria-valuenow={run.done}
		aria-valuetext={progressText(run.done, run.total)}
	>
		{progressText(run.done, run.total)}
	</p>
	{#if run.finished}
		<p class="status">
			<span
				class="task-time-tracker-inline-icon is-success"
				use:icon={'lucide-circle-check'}
			></span>{FINISHED}
		</p>
	{:else}
		<p class="status">
			<span
				class="task-time-tracker-inline-icon is-warning"
				use:icon={'lucide-triangle-alert'}
			></span>{KEEP_OPEN}
		</p>
	{/if}
	<Tips carousel={tips} {device} />
	{#if run.finished}
		<div class="modal-button-container">
			<button class="mod-cta" bind:this={closeButton} onclick={close}
				>Close</button
			>
		</div>
	{/if}
{/if}

<style>
	p {
		margin: 0;
	}

	.is-warning {
		color: var(--text-warning);
	}

	.is-success {
		color: var(--color-green);
	}

	.progress {
		margin-top: var(--size-4-4);
		text-align: center;
		font-size: var(--font-ui-large);
		font-variant-numeric: tabular-nums;
	}

	.status {
		margin-top: var(--size-4-1);
		text-align: center;
		color: var(--text-muted);
	}

	.failures {
		max-height: 40vh;
		overflow-y: auto;
		overflow-wrap: anywhere;
	}

	.reason {
		color: var(--text-muted);
	}
</style>
