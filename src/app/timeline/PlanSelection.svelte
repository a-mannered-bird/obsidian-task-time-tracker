<script lang="ts">
	import { tagIcon } from 'core/model/icons'
	import {
		describeCandidate,
		describeUnfit,
		planChanges,
		PLANNING_TITLES,
	} from 'core/tracking/planDay'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'
	import type TaskTimeTracker from 'main'
	import { blockColor } from './blockColor'
	import type { DayPlanner, Planning } from './dayPlanner.svelte'

	type Props = {
		plugin: TaskTimeTracker
		planner: DayPlanner
		planning: Planning
		/** Called before accepting, for the moves under way to count. */
		onaccept: () => void
	}

	const { plugin, planner, planning, onaccept }: Props = $props()

	const titleId = $props.id()
	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const { candidates, proposal } = $derived(planning)
	const allSelected = $derived(
		candidates.every(({ id }) => planner.isSelected(id))
	)
	const unfit = $derived(
		planner.until && describeUnfit(proposal.unfit.length, planner.until)
	)
	const changes = $derived(planChanges(candidates, proposal.times))

	let element = $state<HTMLElement>()

	// The button that opened this is gone, and the focus with it.
	$effect(() => element?.focus({ preventScroll: true }))

	function accept() {
		onaccept()
		void planner.accept()
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return
		event.stopPropagation()
		planner.close()
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -- Escape is a shortcut for Cancel -->
<section
	class="plan-selection"
	aria-labelledby={titleId}
	tabindex="-1"
	bind:this={element}
	onkeydown={onKeyDown}
>
	<div class="head">
		<span id={titleId} class="title">{PLANNING_TITLES[planning.mode]}</span>
		<button class="select-all" onclick={() => planner.selectAll(!allSelected)}
			>{allSelected ? 'Deselect all' : 'Select all'}</button
		>
	</div>
	<ul>
		{#each candidates as candidate (candidate.id)}
			{@const { id, task } = candidate}
			{@const tag = tagIcon(task.tags, tagMappings, iconAvailable)}
			{@const details = describeCandidate(candidate, proposal)}
			{@const label = `${task.name} · ${details}`}
			<li>
				<label
					class="row"
					style:--block-color={blockColor(
						task.name,
						task.tags,
						taskColors,
						tagMappings
					)}
					use:instantTooltip={() => [label]}
				>
					<input
						type="checkbox"
						aria-label={label}
						checked={planner.isSelected(id)}
						onchange={(event) =>
							planner.select(id, event.currentTarget.checked)}
					/>
					{#if tag}
						<span class="icon" use:icon={tag.id}></span>
					{/if}
					<span class="name">{task.name}</span>
					<span class="details">· {details}</span>
				</label>
			</li>
		{/each}
	</ul>
	<div class="foot">
		<span class="unfit" role="status">{unfit ?? ''}</span>
		<button onclick={() => planner.close()}>Cancel</button>
		<button
			class="mod-cta"
			disabled={changes.length === 0 || planner.accepting}
			onclick={accept}>Accept</button
		>
	</div>
</section>

<style>
	.plan-selection {
		--row-height: 1.9em;
		margin: 0.25em 0;
		font-size: var(--font-ui-smaller);
		outline: none;
	}

	:global(body.is-mobile) .plan-selection {
		--row-height: 2.8em;
	}

	.head,
	.foot {
		display: flex;
		align-items: center;
		gap: 0.5em;
	}

	.title {
		margin-right: auto;
		font-weight: var(--font-semibold);
	}

	button {
		height: auto;
		padding: 0.25em 0.6em;
		font-size: inherit;
	}

	:global(body.is-mobile) button {
		padding: 0.5em 0.8em;
	}

	/* Cut through a row, to show that there are more. */
	ul {
		max-height: calc(var(--row-height) * 5.5);
		margin: 0.3em 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}

	li {
		height: var(--row-height);
		margin: 0;
		padding: 0 0 2px;
		box-sizing: border-box;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.35em;
		height: 100%;
		padding: 0 6px 0 7px;
		box-sizing: border-box;
		border-left: 3px solid var(--block-color);
		border-radius: var(--radius-s);
		background: var(--background-modifier-hover);
	}

	.row:hover {
		background: var(--background-modifier-active-hover);
	}

	.row input {
		flex: none;
		margin: 0;
	}

	.icon {
		display: flex;
		flex: none;
		--icon-size: 1em;
	}

	.name,
	.details {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	/* The other way round from the Not scheduled strip: where the task goes
	   is what is being chosen here. */
	.name {
		flex: 0 1 auto;
	}

	.details {
		flex: 0 0 auto;
		max-width: 75%;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.unfit {
		margin-right: auto;
		color: var(--text-muted);
	}
</style>
