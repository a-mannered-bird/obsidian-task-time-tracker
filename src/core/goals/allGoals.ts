import { formatGoal } from 'core/model/goals'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { GoalCard } from './goalCards'
import {
	crossingSound,
	noticedCrossings,
	soundedCrossings,
	type GoalCrossing,
	type GoalSound,
} from './goalCrossings'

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
	sound: GoalSound | 'celebration' | null
	/** The goals with a notice of their own. */
	notices: GoalCrossing[]
	celebrates: boolean
}

/** A celebration stands for the sound and notices of the goals just reached. */
export function goalAlert(
	crossings: GoalCrossing[],
	cards: GoalCard[],
	{ dayEnded, celebrate }: { dayEnded: boolean; celebrate: boolean }
): GoalAlert {
	if (celebrate && completesAllGoals(crossings, cards, dayEnded))
		return { sound: 'celebration', notices: [], celebrates: true }
	return {
		sound: crossingSound(soundedCrossings(crossings)),
		notices: noticedCrossings(crossings),
		celebrates: false,
	}
}

export type AllGoalsText = {
	title: string
	/** What is still to hold, while a limit is open. */
	hint: string | null
}

/** The header of a day whose goals are all reached, null for any other. */
export function describeAllGoals(cards: GoalCard[]): AllGoalsText | null {
	const state = allGoalsState(cards)
	if (state === 'open') return null
	const judged = judgedCards(cards)
	const limits = judged.filter((card) => card.goal.atMost)
	const hint =
		state === 'reached'
			? null
			: limits.length === 1
				? 'Stay under your limit'
				: 'Stay under your limits'
	if (limits.length === judged.length) {
		return {
			title:
				limits.length === 1 ? 'Limit held' : `All ${limits.length} limits held`,
			hint,
		}
	}
	const reached = judged.filter((card) => card.state === 'done').length
	return {
		title:
			reached === 1
				? 'Goal of the day reached'
				: `All ${reached} goals reached`,
		hint,
	}
}

/** The celebration's notice, naming the goal when it is the only one. */
export function describeCelebration(cards: GoalCard[]): string | null {
	const text = describeAllGoals(cards)
	if (!text) return null
	const done = judgedCards(cards).filter((card) => card.state === 'done')
	const only = done.length === 1 ? done[0] : undefined
	const named = only
		? `: ${only.tag ?? noticeTask(only.key.taskName)} · ${formatGoal(only.goal)}`
		: ''
	const hint = text.hint ? ` ${text.hint}.` : ''
	return `${NOTICE_ICON.celebration} ${text.title}${named}.${hint}`
}
