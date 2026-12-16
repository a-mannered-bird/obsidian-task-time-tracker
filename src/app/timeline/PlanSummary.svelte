<script lang="ts">
	import {
		describeBudget,
		PLANNING_TITLES,
		type PlanningMode,
	} from 'core/tracking/planDay'
	import { instantTooltip } from 'app/kit/tooltip'
	import type { DayPlanner } from './dayPlanner.svelte'

	type Props = {
		planner: DayPlanner
		onopen: () => void
	}

	const { planner, onopen }: Props = $props()

	const HINTS: Record<PlanningMode, string> = {
		plan: 'Propose a slot for each task not scheduled',
		replan: 'Propose a new time for the slots not started in time',
	}

	const text = $derived(
		planner.budget && planner.until
			? describeBudget(planner.budget, planner.until)
			: null
	)
	const offered = $derived(planner.planning ? null : planner.offered)
</script>

<div class="plan-summary" aria-busy={text === null}>
	{#if text}
		<span
			class="task-time-tracker-has-tooltip"
			use:instantTooltip={() => [
				'Time without a planned slot. Drag the Until line on the plan to change when it ends.',
			]}>{text}</span
		>
	{/if}
	{#if offered}
		<button
			disabled={!planner.ready}
			use:instantTooltip={() => [HINTS[offered]]}
			onclick={onopen}>{PLANNING_TITLES[offered]}</button
		>
	{/if}
</div>

<style>
	/* As tall before its text comes, once the vault is read: the timeline
	   below must not move then. */
	.plan-summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25em 0.75em;
		min-height: 2em;
		font-size: var(--font-ui-smaller);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	button {
		height: auto;
		margin-left: auto;
		padding: 0.25em 0.6em;
		font-size: inherit;
	}

	:global(body.is-mobile) button {
		padding: 0.5em 0.8em;
	}
</style>
