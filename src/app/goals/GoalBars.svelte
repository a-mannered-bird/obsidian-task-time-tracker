<script lang="ts">
	import type { GoalCard } from 'core/goals/goalCards'
	import type { GoalKey } from 'core/goals/goalEdits'
	import { isLimit } from 'core/model/goals'
	import type { CheckGoal, MetricGoal } from 'core/model/types/goals'
	import {
		describeGoalBar,
		goalColor,
		goalEmoji,
		trackerGoals,
		type MetricSettings,
	} from 'core/goals/goalStyle'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		/** The task's goals, in note order. */
		cards: GoalCard[]
		metricSettings: MetricSettings
		/** Goals whose bar the user hid from the tracker. */
		hidden: GoalKey[]
		/** A metric bar or a yes/no badge records its result. */
		onrecord: (taskName: string, goal: MetricGoal | CheckGoal) => void
		/** A bar's emoji, and a time goal's bar, open the Goals tab. */
		onedit: (goalId: string) => void
	}

	const { cards, metricSettings, hidden, onrecord, onedit }: Props = $props()

	const shown = $derived(trackerGoals(cards, hidden))
	const bars = $derived(shown.bars)
	const badges = $derived(shown.badges)
</script>

{#if bars.length > 0}
	<div class="goal-row">
		<ul class="goal-bars" aria-label="Goals">
			{#each bars as { card, longer } (card.id)}
				{@const emoji = goalEmoji(card.goal, metricSettings)}
				{@const description = describeGoalBar(card, emoji, longer)}
				<li
					style:--goal-color={goalColor(card.goal, metricSettings)}
					style:--progress={card.progress}
				>
					<button
						class="goal-bar"
						class:is-done={card.state === 'done'}
						class:is-over={card.state === 'over'}
						class:is-at-most={isLimit(card.goal)}
						class:is-untargeted={card.target === null}
						aria-label={description}
						use:instantTooltip={() => [
							description,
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
						class="emoji"
						aria-label="Open {card.title} in the Goals tab"
						use:instantTooltip={() => [
							card.title,
							'Click to open it in the Goals tab',
						]}
						onclick={() => onedit(card.id)}>{emoji}</button
					>
				</li>
			{/each}
		</ul>
		{#if badges.length > 0}
			<ul class="goal-badges" aria-label="Yes/no goals">
				{#each badges as { card, longer } (card.id)}
					{@const emoji = goalEmoji(card.goal, metricSettings)}
					{@const description = describeGoalBar(card, emoji, longer)}
					<li style:--goal-color={goalColor(card.goal, metricSettings)}>
						<button
							class="goal-badge"
							class:is-done={card.state === 'done'}
							class:is-over={card.state === 'over'}
							aria-label={description}
							use:instantTooltip={() => [description, 'Click to answer']}
							onclick={() => {
								if (card.goal.kind === 'check') {
									onrecord(card.key.taskName, card.goal)
								}
							}}
						>
							{emoji}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}

<style>
	/*
	 * Under the whole row, the checkbox included. Bars and badges share a
	 * line: bars take the space left, down to a minimum width before they
	 * wrap; badges keep together, at the end.
	 */
	.goal-row {
		flex-basis: 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 3px 12px;
		margin: -4px 0 6px;
	}

	.goal-bars {
		flex: 1 1 7em;
		display: flex;
		flex-wrap: wrap;
		gap: 3px 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.goal-bars > li {
		flex: 1 1 7em;
		display: grid;
		grid-template-columns: 1fr 1.4em;
		align-items: center;
		gap: 6px;
	}

	.goal-bar,
	.emoji {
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
	.emoji:focus-visible {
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

	/* Without a target there is nothing to fill: a dotted line instead. */
	.goal-bar.is-untargeted .track {
		border-radius: 0;
		background: radial-gradient(
				circle,
				var(--goal-color) 1.25px,
				transparent 1.75px
			)
			0 50% / 7px 5px repeat-x;
	}

	.goal-bar.is-untargeted .fill {
		display: none;
	}

	/* Where an even pace would be by the note's day, as on the ring. */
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

	.emoji {
		font-size: 0.8em;
		line-height: 1;
		text-align: center;
	}

	.emoji:hover {
		transform: scale(1.25);
	}

	.goal-badges {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0 0 0 auto;
		padding: 0;
		list-style: none;
	}

	/* Centered like the bars' emojis, rather than on an inline text line. */
	.goal-badges > li {
		display: grid;
		align-items: center;
	}

	/*
	 * Faded while unanswered, in full color once done. An emoji cannot turn
	 * red, so a missed goal is struck through instead.
	 */
	.goal-badge {
		all: unset;
		box-sizing: border-box;
		position: relative;
		display: block;
		font-size: 0.8em;
		line-height: 1;
		cursor: pointer;
		filter: grayscale(1);
		opacity: 0.45;
		transition:
			filter 700ms,
			opacity 700ms,
			transform 150ms;
	}

	.goal-badge:hover {
		transform: scale(1.25);
	}

	.goal-badge:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
		border-radius: var(--radius-s);
	}

	.goal-badge.is-done,
	.goal-badge.is-over {
		filter: none;
		opacity: 1;
	}

	.goal-badge.is-over::after {
		content: '';
		position: absolute;
		inset: 50% -0.15em auto;
		height: 2px;
		border-radius: 1px;
		background: var(--color-red);
		transform: rotate(-35deg);
	}
</style>
