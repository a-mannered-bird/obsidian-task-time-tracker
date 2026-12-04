<script lang="ts">
	import type { AllGoalsText, ReachedIcon } from 'core/goals/allGoals'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		text: AllGoalsText
		icons: ReachedIcon[]
		/** The goals reached, one line each. */
		goals: string[]
		/** Stamp the medal, pop the icons and glow. */
		playing: boolean
	}

	const { text, icons, goals, playing }: Props = $props()
</script>

<div class="banner" class:is-playing={playing}>
	<span class="medal" aria-hidden="true">🏆</span>
	<span class="title">{text.title}</span>
	<span
		class="icons"
		role="img"
		aria-label={goals.join(', ')}
		use:instantTooltip={() => goals}
	>
		{#each icons as { emoji, color }, i (emoji)}
			<span class="goal-icon" style:--goal-color={color} style:--order={i}
				>{emoji}</span
			>
		{/each}
	</span>
	{#if text.hint}
		<span class="hint">{text.hint}</span>
	{/if}
</div>

<style>
	.banner {
		--gold: var(--color-yellow);
		display: grid;
		justify-items: center;
		gap: var(--size-4-3);
		padding: var(--size-4-5) var(--size-4-4);
		border: 2px solid var(--color-green);
		border-radius: 12px;
		background: color-mix(
			in srgb,
			var(--color-green) 12%,
			var(--background-primary)
		);
		text-align: center;
	}

	.medal {
		display: grid;
		place-items: center;
		width: 92px;
		height: 92px;
		border: 6px solid var(--gold);
		border-radius: 50%;
		background: color-mix(in srgb, var(--gold) 35%, var(--background-primary));
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--gold) 25%, transparent);
		font-size: 44px;
		line-height: 1;
	}

	.title {
		font-size: 1.4em;
		font-weight: var(--font-bold);
		line-height: 1.2;
		text-wrap: balance;
	}

	.icons {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--size-4-2);
	}

	.goal-icon {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border: 3px solid var(--goal-color);
		border-radius: 50%;
		background: var(--background-primary);
		font-size: 16px;
		line-height: 1;
	}

	.hint {
		color: var(--text-muted);
		font-size: var(--font-ui-small);
		line-height: 1.4;
		text-wrap: balance;
	}

	@media (prefers-reduced-motion: no-preference) {
		.is-playing {
			animation: all-goals-glow 1s ease-out 3;
		}

		.is-playing .medal {
			animation: all-goals-stamp 600ms cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
		}

		.is-playing .title {
			animation: all-goals-pop 400ms 350ms cubic-bezier(0.2, 0.9, 0.3, 1.4) both;
		}

		.is-playing .goal-icon {
			animation: all-goals-pop 400ms cubic-bezier(0.2, 0.9, 0.3, 1.4) both;
			animation-delay: calc(600ms + min(var(--order), 8) * 110ms);
		}
	}

	@keyframes all-goals-glow {
		from {
			box-shadow: 0 0 0 0
				color-mix(in srgb, var(--color-green) 55%, transparent);
		}

		to {
			box-shadow: 0 0 0 12px transparent;
		}
	}

	@keyframes all-goals-stamp {
		0% {
			scale: 2;
			opacity: 0;
		}

		60% {
			scale: 0.9;
			opacity: 1;
		}
	}

	@keyframes all-goals-pop {
		from {
			scale: 0.3;
			opacity: 0;
		}
	}
</style>
