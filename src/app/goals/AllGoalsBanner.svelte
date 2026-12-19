<script lang="ts">
	import {
		describeStreak,
		type AllGoalsText,
		type ReachedBadge,
	} from 'core/goals/allGoals'
	import {
		describeStreakDay,
		type AllGoalsStreak,
	} from 'core/goals/allGoalsStreak'
	import type { GoalDayStatus } from 'core/goals/goalCards'
	import { isRecord } from 'core/goals/streaks'
	import { icon } from 'app/kit/icon'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		text: AllGoalsText
		badges: ReachedBadge[]
		/** Null until the notes are read. */
		streak: AllGoalsStreak | null
		/** Stamp the medal, pop the badges, then today and the streak, and glow. */
		playing: boolean
	}

	const { text, badges, streak, playing }: Props = $props()

	const record = $derived(streak !== null && isRecord(streak))

	const MARKS: Record<GoalDayStatus, string> = {
		met: '✓',
		pending: '✓',
		missed: '✕',
		none: '',
	}
</script>

<div class="banner" class:is-playing={playing}>
	<span class="award" aria-hidden="true">
		<span class="rays"></span>
		{@render laurel()}
		<span class="medal"><span class="trophy" use:icon={'trophy'}></span></span>
		<span class="mirrored">{@render laurel()}</span>
	</span>
	<span class="title">{text.title}</span>
	<span class="badges">
		{#each badges as badge, i (badge.icon)}
			<span
				class="goal-badge"
				role="img"
				aria-label={badge.goals.join(', ')}
				style:--goal-color={badge.color}
				style:--order={i}
				use:instantTooltip={() => badge.goals}
				use:icon={badge.icon}
			></span>
		{/each}
	</span>
	{#if streak}
		<span class="week" role="list" aria-label="Last seven days">
			{#each streak.week as day (day.date.valueOf())}
				<span
					class="day"
					role="listitem"
					aria-label={describeStreakDay(day)}
					aria-current={day.current ? 'date' : undefined}
					use:instantTooltip={() => [describeStreakDay(day)]}
				>
					<span
						class="dot is-{day.status}"
						aria-hidden="true"
						style:--share={day.total ? day.reached / day.total : 1}
					>
						{MARKS[day.status]}
					</span>
					<span aria-hidden="true">
						{day.date.toLocaleDateString(undefined, { weekday: 'narrow' })}
					</span>
				</span>
			{/each}
		</span>
		<span class="streak">
			<span
				class="flame"
				aria-hidden="true"
				use:icon={record ? 'crown' : 'flame'}
			></span>
			<span>{describeStreak(streak.count)}</span>
		</span>
		{#if record}
			<span class="record">Your longest streak</span>
		{/if}
	{/if}
	{#if text.hint}
		<span class="hint">{text.hint}</span>
	{/if}
</div>

{#snippet laurel()}
	<svg class="laurel" viewBox="0 0 42 104">
		<path d="M38 100C8 84 4 40 24 6" />
		<ellipse cx="25" cy="92" rx="11" ry="4.5" transform="rotate(20 25 92)" />
		<ellipse cx="13" cy="76" rx="11" ry="4.5" transform="rotate(42 13 76)" />
		<ellipse cx="8" cy="56" rx="11" ry="4.5" transform="rotate(65 8 56)" />
		<ellipse cx="10" cy="35" rx="11" ry="4.5" transform="rotate(90 10 35)" />
		<ellipse cx="19" cy="14" rx="11" ry="4.5" transform="rotate(115 19 14)" />
	</svg>
{/snippet}

<style>
	/*
	 * An award has colors of its own, whatever the theme's: ivory and gold in
	 * light mode, dark green and gold in dark mode.
	 */
	.banner {
		--surface: #fffaec;
		--edge: #ef9f27;
		--text: #412402;
		--muted: #854f0b;
		--faint: #b08a55;
		--ray: rgba(250, 199, 117, 0.33);
		--laurel: #d9942b;
		--accent: #ba7517;
		--badge: white;
		--met: #1d9e75;
		--on-met: white;
		--track: #ebddbd;
		position: relative;
		isolation: isolate;
		overflow: hidden;
		display: grid;
		justify-items: center;
		gap: var(--size-4-4);
		padding: var(--size-4-6) var(--size-4-3);
		border: 2px solid var(--edge);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		text-align: center;
	}

	:global(.theme-dark) .banner {
		--surface: #04342c;
		--edge: #fac775;
		--text: #e1f5ee;
		--muted: #aac5bd;
		--faint: #7e9f96;
		--ray: rgba(250, 199, 117, 0.22);
		--laurel: #fac775;
		--accent: #fac775;
		--badge: #04342c;
		--met: #3ecf97;
		--on-met: #04342c;
		--track: #3b645d;
	}

	.award {
		position: relative;
		display: flex;
		align-items: center;
		gap: 2px;
	}

	/* Centered on the trophy, behind everything, cut by the banner. */
	.rays {
		position: absolute;
		z-index: -1;
		top: calc(50% - 350px);
		left: calc(50% - 350px);
		width: 700px;
		height: 700px;
		background: repeating-conic-gradient(
			var(--ray) 0 9deg,
			transparent 9deg 18deg
		);
		mask: radial-gradient(circle, black 8%, transparent 62%);
		pointer-events: none;
	}

	.laurel {
		display: block;
		width: 42px;
		height: 104px;
		overflow: visible;
		fill: var(--laurel);
	}

	.laurel path {
		fill: none;
		stroke: var(--laurel);
		stroke-width: 2;
	}

	.mirrored {
		transform: scaleX(-1);
	}

	.medal {
		position: relative;
		overflow: hidden;
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: 96px;
		height: 96px;
		border: 5px solid #ef9f27;
		border-radius: 50%;
		background: radial-gradient(
			circle at 35% 28%,
			#fff3c9,
			#fac775 45%,
			#ba7517
		);
		color: #633806;
	}

	/* A band of light, off the medal until it sweeps across. */
	.medal::after {
		content: '';
		position: absolute;
		inset-block: -30%;
		left: -70%;
		width: 45%;
		rotate: 18deg;
		background: linear-gradient(
			90deg,
			transparent,
			rgba(255, 255, 255, 0.85),
			transparent
		);
	}

	.trophy {
		--icon-size: 48px;
		--icon-stroke: 1.75px;
		display: flex;
	}

	.title {
		font-size: 1.4em;
		font-weight: var(--font-bold);
		line-height: 1.2;
		text-wrap: balance;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--size-4-2);
	}

	.goal-badge {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border: 3px solid var(--goal-color);
		border-radius: 50%;
		background: var(--badge);
		color: var(--goal-color);
	}

	.goal-badge :global(svg) {
		width: 16px;
		height: 16px;
	}

	.week {
		display: flex;
		gap: var(--size-4-2);
	}

	.day {
		display: grid;
		justify-items: center;
		gap: 6px;
		color: var(--muted);
		font-size: var(--font-ui-smaller);
		line-height: 1;
	}

	.dot {
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: 22px;
		height: 22px;
		border: 2px solid transparent;
		border-radius: 50%;
		font-size: 12px;
		font-weight: var(--font-bold);
	}

	.dot.is-met {
		background: var(--met);
		color: var(--on-met);
	}

	/* Reached, but a limit can still lose the day. */
	.dot.is-pending {
		border: 2px dashed var(--accent);
		color: var(--accent);
	}

	.dot.is-missed {
		color: var(--faint);
	}

	/*
	 * A ring like the cards', filled by the share of the goals reached; a day
	 * without goals has nothing missing. Masked, to show the banner inside.
	 */
	.dot.is-missed,
	.dot.is-none {
		position: relative;
	}

	.dot.is-missed::before,
	.dot.is-none::before {
		content: '';
		position: absolute;
		inset: -2px;
		border-radius: 50%;
		background: conic-gradient(
			var(--met) calc(var(--share) * 1turn),
			var(--track) 0
		);
		mask: radial-gradient(
			farthest-side,
			transparent calc(100% - 3px),
			black calc(100% - 2.5px)
		);
	}

	.day[aria-current] {
		color: var(--text);
		font-weight: var(--font-bold);
	}

	.streak {
		display: flex;
		align-items: center;
		gap: var(--size-4-1);
		font-weight: var(--font-semibold);
		line-height: 1.2;
	}

	.flame {
		--icon-size: 18px;
		display: flex;
		color: var(--accent);
	}

	/* Under a streak longer than any before it. */
	.record {
		margin-top: calc(-1 * var(--size-4-2));
		padding: 2px var(--size-4-2);
		border-radius: var(--radius-s);
		background: color-mix(in srgb, var(--edge) 40%, transparent);
		font-size: var(--font-ui-small);
		font-weight: var(--font-semibold);
		line-height: 1.4;
	}

	.hint {
		color: var(--muted);
		font-size: var(--font-ui-small);
		line-height: 1.4;
		text-wrap: balance;
	}

	@media (prefers-reduced-motion: no-preference) {
		.rays {
			animation: all-goals-turn 60s linear infinite;
		}

		.medal::after {
			animation: all-goals-shine 5s ease-in-out infinite;
		}

		.is-playing {
			animation: all-goals-glow 1s ease-out 3;
		}

		.is-playing .medal {
			animation: all-goals-stamp 600ms cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
		}

		.is-playing .title {
			animation: all-goals-pop 400ms 350ms cubic-bezier(0.2, 0.9, 0.3, 1.4) both;
		}

		.is-playing .goal-badge {
			animation: all-goals-pop 400ms cubic-bezier(0.2, 0.9, 0.3, 1.4) both;
			animation-delay: calc(600ms + min(var(--order), 8) * 110ms);
		}

		/* Once the badges are in. */
		.is-playing .day[aria-current] .dot {
			animation: all-goals-stamp 500ms 1500ms cubic-bezier(0.2, 0.9, 0.3, 1.3)
				both;
		}

		.is-playing :is(.streak, .record) {
			animation: all-goals-pop 400ms 1900ms cubic-bezier(0.2, 0.9, 0.3, 1.4)
				both;
		}
	}

	@keyframes all-goals-turn {
		to {
			rotate: 1turn;
		}
	}

	/* The medal rests between two sweeps. */
	@keyframes all-goals-shine {
		0%,
		20% {
			left: -70%;
		}

		50%,
		100% {
			left: 130%;
		}
	}

	@keyframes all-goals-glow {
		from {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--edge) 65%, transparent);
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
