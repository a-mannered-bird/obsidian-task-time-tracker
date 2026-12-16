<script lang="ts">
	import {
		periodPhrase,
		type GoalCard,
		type PeriodContext,
	} from 'core/goals/goalCards'
	import { cardSpeed, describeCardSpeed } from 'core/goals/goalSpeed'
	import type { Task } from 'core/model/types/tasks'
	import { isLimit } from 'core/model/goals'
	import type { MetricGoal } from 'core/model/types/goals'
	import {
		describeGoalBar,
		goalColor,
		goalIcon,
		trackerGoals,
		type GoalBarChoice,
		type MetricSettings,
	} from 'core/goals/goalStyle'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		/** The task's goals, in note order. */
		cards: GoalCard[]
		/** Every task of the note. */
		tasks: Task[]
		periods: PeriodContext
		now: Date
		metricSettings: MetricSettings
		/** The bars the user hid or showed against their default. */
		choices: GoalBarChoice[]
		/** A metric bar records its result. */
		onrecord: (taskName: string, goal: MetricGoal) => void
		/** A bar's icon, and a time goal's bar, open the Goals tab. */
		onedit: (goalId: string) => void
	}

	const {
		cards,
		tasks,
		periods,
		now,
		metricSettings,
		choices,
		onrecord,
		onedit,
	}: Props = $props()

	const bars = $derived(trackerGoals(cards, choices, metricSettings))
</script>

{#if bars.length > 0}
	<ul class="goal-bars" aria-label="Goals">
		{#each bars as { card, longer } (card.id)}
			{@const description = describeGoalBar(card, longer)}
			{@const speed = cardSpeed(tasks, card, periods, now)}
			<li
				style:--goal-color={goalColor(card.goal, metricSettings)}
				style:--progress={card.progress}
			>
				<button
					class="goal-bar"
					class:is-done={card.state === 'done'}
					class:is-over={card.state === 'over'}
					class:is-at-most={isLimit(card.goal)}
					aria-label={description}
					use:instantTooltip={() => [
						description,
						speed && describeCardSpeed(speed, periodPhrase(card.goal.period)),
						card.goal.kind === 'time'
							? 'Click to open it in the Goals tab'
							: 'Click to record the result',
					]}
					onclick={() =>
						card.goal.kind === 'time'
							? onedit(card.id)
							: onrecord(card.key.taskName, card.goal)}
				>
					<span class="track"
						><span class="fill"></span>{#if card.pace !== null}<span
								class="pace"
								style:--pace={card.pace}
							></span>{/if}</span
					>
				</button>
				<button
					class="goal-icon"
					aria-label="Open {card.title} in the Goals tab"
					use:instantTooltip
					use:icon={goalIcon(card.goal, metricSettings, iconAvailable)}
					onclick={() => onedit(card.id)}
				></button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	/* Under the whole row, the checkbox included, one bar per line. */
	.goal-bars {
		flex-basis: 100%;
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin: -4px 0 6px;
		padding: 0;
		list-style: none;
	}

	.goal-bars > li {
		display: grid;
		/* As wide as the row's buttons above, so the icon sits under the
		   three dots. */
		grid-template-columns: 1fr 28px;
		align-items: center;
		gap: 6px;
	}

	:global(body.is-mobile) .goal-bars > li {
		grid-template-columns: 1fr 36px;
	}

	.goal-bar,
	.goal-icon {
		all: unset;
		box-sizing: border-box;
		cursor: pointer;
	}

	/* Taller than its track, so the thin bar is easy to hit. */
	.goal-bar {
		display: grid;
		align-items: center;
		min-height: 1em;
	}

	.goal-bar:focus-visible,
	.goal-icon:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
		border-radius: var(--radius-s);
	}

	.track {
		position: relative;
		height: 5px;
		overflow: hidden;
		border-radius: 3px;
		background: var(--background-modifier-border);
	}

	/* The used part of an "at most" bar is pale red, like its ring's. */
	.goal-bar.is-at-most .track {
		background: color-mix(
			in srgb,
			var(--color-red) 35%,
			var(--background-modifier-border)
		);
	}

	/* Where an even pace would be by the note's day. */
	.pace {
		position: absolute;
		top: 0;
		left: calc(var(--pace) * 100% - 1px);
		width: 2px;
		height: 100%;
		background: var(--text-normal);
	}

	/* Fills or empties itself on a change, like the goal rings. */
	.fill {
		display: block;
		width: calc(var(--progress) * 100%);
		height: 100%;
		border-radius: 3px;
		background: var(--goal-color);
		transition:
			width 700ms cubic-bezier(0.2, 0.8, 0.2, 1),
			background-color 700ms;
	}

	@starting-style {
		.fill {
			width: 0;
		}

		.goal-bar.is-at-most .fill {
			width: 100%;
		}
	}

	.goal-bar.is-over .fill {
		width: 100%;
		background: var(--color-red);
	}

	.goal-icon {
		display: flex;
		justify-content: center;
		color: var(--goal-color);
	}

	.goal-icon :global(svg) {
		width: 14px;
		height: 14px;
	}

	.goal-icon:hover {
		transform: scale(1.25);
	}
</style>
