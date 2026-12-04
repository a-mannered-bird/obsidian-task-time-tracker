import { formatGoal } from 'core/model/goals'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { TagMapping } from 'core/model/types/tags'
import type { GoalCard } from './goalCards'
import {
	crossingSound,
	noticedCrossings,
	soundedCrossings,
	type GoalCrossing,
	type GoalSound,
} from './goalCrossings'
import { cardColor, cardEmoji, type MetricSettings } from './goalStyle'

/**
 * Where a day stands with its goals taken together. Every "at least" goal
 * reached and no limit broken is enough to celebrate, but the limits only
 * hold for good (`reached`) once the day is over.
 */
export type AllGoalsState = 'open' | 'limits-open' | 'reached'

/** The goals that can be reached: with a target, each counted once. */
function judgedCards(cards: GoalCard[]): GoalCard[] {
	const seen = new Set<string>()
	return cards.filter((card) => {
		if (card.target === null || seen.has(card.id)) return false
		seen.add(card.id)
		return true
	})
}

export function allGoalsState(cards: GoalCard[]): AllGoalsState {
	const judged = judgedCards(cards)
	if (judged.length === 0) return 'open'
	if (judged.every((card) => card.state === 'done')) return 'reached'
	const targets = judged.filter((card) => !card.goal.atMost)
	return targets.length > 0 &&
		targets.every((card) => card.state === 'done') &&
		!judged.some((card) => card.state === 'over')
		? 'limits-open'
		: 'open'
}

/**
 * Whether these crossings complete the day: an "at least" goal was reached
 * and all are now. A day with only limits has nothing to reach, and is
 * completed by its end being set, not by midnight passing over a clock
 * still running.
 */
export function completesAllGoals(
	crossings: GoalCrossing[],
	cards: GoalCard[],
	dayEnded: boolean
): boolean {
	if (allGoalsState(cards) === 'open') return false
	const onlyLimits = judgedCards(cards).every((card) => card.goal.atMost)
	return crossings.some(
		({ card, sound }) =>
			sound === 'reached' && (onlyLimits ? dayEnded : !card.goal.atMost)
	)
}

export type GoalAlert = {
	sound: GoalSound | null
	/** The goals with a notice of their own. */
	notices: GoalCrossing[]
	celebrates: boolean
}

/** A celebration, with its own sound, stands for those of the goals just reached. */
export function goalAlert(
	crossings: GoalCrossing[],
	cards: GoalCard[],
	{ dayEnded, celebrate }: { dayEnded: boolean; celebrate: boolean }
): GoalAlert {
	if (celebrate && completesAllGoals(crossings, cards, dayEnded))
		return { sound: null, notices: [], celebrates: true }
	return {
		sound: crossingSound(soundedCrossings(crossings)),
		notices: noticedCrossings(crossings),
		celebrates: false,
	}
}

export type AllGoalsText = {
	title: string
	/** What is left of the day, if anything is worth saying. */
	hint: string | null
}

/** The banner of a day whose goals are all reached, null for any other. */
export function describeAllGoals(
	cards: GoalCard[],
	dayOver: boolean
): AllGoalsText | null {
	const state = allGoalsState(cards)
	if (state === 'open') return null
	const hint =
		state === 'limits-open'
			? 'Just stay under your limit goals for the rest of the day'
			: dayOver
				? 'Your day is complete'
				: null
	const judged = judgedCards(cards)
	const reached = reachedCards(cards).length
	if (judged.every((card) => card.goal.atMost)) {
		return {
			title: reached === 1 ? 'Limit held' : `All ${reached} limits held`,
			hint,
		}
	}
	return {
		title:
			reached === 1
				? 'Goal of the day reached'
				: `All ${reached} goals reached`,
		hint,
	}
}

function reachedCards(cards: GoalCard[]): GoalCard[] {
	return judgedCards(cards).filter((card) => card.state === 'done')
}

/** The goals behind the banner, one line each: `Run · distance 10/10 km`. */
export function reachedGoalLines(cards: GoalCard[]): string[] {
	return reachedCards(cards).map(
		(card) => `${card.tag ?? card.key.taskName} · ${formatGoal(card.goal)}`
	)
}

export type ReachedIcon = { emoji: string; color: string }

/** The reached goals' emojis, each shown once, in its first goal's color. */
export function reachedIcons(
	cards: GoalCard[],
	settings: MetricSettings,
	mappings: TagMapping[]
): ReachedIcon[] {
	const icons = new Map<string, ReachedIcon>()
	for (const card of reachedCards(cards)) {
		const emoji = cardEmoji(card, settings, mappings)
		if (!icons.has(emoji))
			icons.set(emoji, { emoji, color: cardColor(card, settings, mappings) })
	}
	return [...icons.values()]
}

/** The celebration's notice, naming the goal when it is the only one. */
export function describeCelebration(
	cards: GoalCard[],
	dayOver: boolean
): string | null {
	const text = describeAllGoals(cards, dayOver)
	if (!text) return null
	const reached = reachedCards(cards)
	const only = reached.length === 1 ? reached[0] : undefined
	const named = only
		? `: ${only.tag ?? noticeTask(only.key.taskName)} · ${formatGoal(only.goal)}`
		: ''
	const hint = text.hint ? ` ${text.hint}.` : ''
	return `${NOTICE_ICON.celebration} ${text.title}${named}.${hint}`
}
