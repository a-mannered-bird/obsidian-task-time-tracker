<script lang="ts">
	import { untrack } from 'svelte'
	import { placedFacets } from 'core/manage/hourglass'
	import { nextTip, tipText, type TipDevice } from 'core/manage/tips'
	import { KEEP_OPEN, progressText } from 'core/manage/vaultRun'
	import Hourglass from './Hourglass.svelte'
	import type { VaultRunState } from './vaultRunState.svelte'

	let {
		run,
		title,
		device,
		seenTips,
		onTipSeen,
		close,
	}: {
		run: VaultRunState
		title: string
		device: TipDevice
		/** The tips seen so far, the latest last. */
		seenTips: () => string[]
		onTipSeen: (id: string) => void
		close: () => void
	} = $props()

	/** On screen long enough to have been read; cut shorter, it comes back. */
	const TIP_READ_MS = 5000
	const TIP_SHOWN_MS = 8000

	const pickTip = () => nextTip(seenTips(), device)
	let tip = $state(untrack(pickTip))

	$effect(() => {
		if (!tip || run.problem) return
		const { id } = tip
		const read = window.setTimeout(() => onTipSeen(id), TIP_READ_MS)
		const change = window.setTimeout(() => (tip = pickTip()), TIP_SHOWN_MS)
		return () => {
			window.clearTimeout(read)
			window.clearTimeout(change)
		}
	})
</script>

{#if run.problem}
	<div role="alert">
		<p>⚠️ {run.problem.message}</p>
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
	<p class="keep-open">⚠️ {KEEP_OPEN}</p>
	{#if tip}
		<div class="tip" role="note" aria-label="Tip">
			<strong>Tip</strong>
			<p>{tipText(tip, device)}</p>
		</div>
	{/if}
{/if}

<style>
	p {
		margin: 0;
	}

	.progress {
		margin-top: var(--size-4-4);
		text-align: center;
		font-size: var(--font-ui-large);
		font-variant-numeric: tabular-nums;
	}

	.keep-open {
		margin-top: var(--size-4-1);
		text-align: center;
		color: var(--text-muted);
	}

	.tip {
		margin-top: var(--size-4-5);
		padding: var(--size-4-3) var(--size-4-4);
		/* The longest tip's height: the screen keeps its size as they change. */
		min-height: 7.5em;
		border-radius: var(--radius-m);
		background: var(--background-secondary);
		font-size: var(--font-ui-small);
		line-height: var(--line-height-normal);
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
