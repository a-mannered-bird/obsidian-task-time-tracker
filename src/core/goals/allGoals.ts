import { formatGoal, isLimit } from 'core/model/goals'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { TagMapping } from 'core/model/types/tags'
import { heldByDayEnd, type GoalCard, type GoalDayStatus } from './goalCards'
import { hasGoalKey, type GoalKey } from './goalEdits'
import {
	noticedCrossings,
	soundedCrossings,
	type GoalCrossing,
} from './goalCrossings'
import {
	alertSound,
	type SoundChain,
	type GoalOwnSound,
	type TypeSounds,
} from './goalSounds'
import { cardColor, cardIcon, type MetricSettings } from './goalStyle'
import { isNewRecord, type Streak } from './streaks'
import type { IconAvailable } from 'core/model/icons'

/**
 * Where a day stands with its goals taken together. Every "at least" goal
 * reached and no limit broken is enough to celebrate, but the limits only
 * hold for good (`reached`) once the day is over.
 */
export type AllGoalsState = 'open' | 'limits-open' | 'reached'

/**
 * The cards taking part in "All goals reached": the day's goals but those
 * left out of it from their card's menu. A week's, a month's or a year's
 * goal is judged over its period, never as part of a day. Every function
 * below takes cards already through it; the goals left out keep their own
 * badge, sound and notice.
 */
export function countedInAllGoals(
	cards: GoalCard[],
	leftOut: GoalKey[]
): GoalCard[] {
	return cards.filter((card) => countsInAllGoals(card, leftOut))
}

function countsInAllGoals(card: GoalCard, leftOut: GoalKey[]): boolean {
	return card.goal.period === 'day' && !hasGoalKey(leftOut, card.key)
}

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
	const targets = judged.filter((card) => !heldByDayEnd(card.goal))
	return targets.length > 0 &&
		targets.every((card) => card.state === 'done') &&
		!judged.some((card) => card.state === 'over')
		? 'limits-open'
		: 'open'
}

export type AllGoalsCount = { reached: number; total: number }

/** How many of the day's goals are reached, limits once held. */
export function countGoals(cards: GoalCard[]): AllGoalsCount {
	return {
		reached: reachedCards(cards).length,
		total: judgedCards(cards).length,
	}
}

/**
 * A Goals tab group's header by period: `This week · 2 of 4 reached`, or
 * the period alone without goals to judge.
 */
export function describeGroupReached(label: string, cards: GoalCard[]): string {
	const { reached, total } = countGoals(cards)
	const name = label.charAt(0).toUpperCase() + label.slice(1)
	return total ? `${name} · ${reached} of ${total} reached` : name
}

/** The verdict on the day's goals taken together. */
export function allGoalsStatus(
	cards: GoalCard[],
	dayOver: boolean
): GoalDayStatus {
	if (judgedCards(cards).length === 0) return 'none'
	if (allGoalsState(cards) === 'reached') return 'met'
	return dayOver || cards.some((card) => card.state === 'over')
		? 'missed'
		: 'pending'
}

/**
 * Whether these crossings complete the day: an "at least" goal was reached,
 * or a goal not reached lost its target (`released`), and all are now. A
 * day with only limits has nothing to reach, and is completed by its end
 * being set, not by midnight passing over a clock still running.
 */
export function completesAllGoals(
	crossings: GoalCrossing[],
	cards: GoalCard[],
	dayEnded: boolean,
	released = false
): boolean {
	if (allGoalsState(cards) === 'open') return false
	const onlyLimits = judgedCards(cards).every((card) => heldByDayEnd(card.goal))
	if (released) return !onlyLimits || dayEnded
	return crossings.some(
		({ card, sound }) =>
			sound === 'reached' && (onlyLimits ? dayEnded : !heldByDayEnd(card.goal))
	)
}

export type GoalAlert = {
	/** The sound to play now; the celebration plays its own once it starts. */
	sound: SoundChain
	/** The goals with a notice of their own. */
	notices: GoalCrossing[]
	celebrates: boolean
}

/**
 * A celebration stands for the notices of the day's goals just reached; the
 * goals taking no part in it (a week's, one left out) keep theirs.
 */
export function besideCelebration<T extends GoalCrossing>(
	crossings: T[],
	celebrates: boolean,
	leftOut: GoalKey[]
): T[] {
	return celebrates
		? crossings.filter(({ card }) => !countsInAllGoals(card, leftOut))
		: crossings
}

/** The sound, notices and celebration of the goals just crossed. */
export function goalAlert(
	crossings: GoalCrossing[],
	cards: GoalCard[],
	{
		dayEnded,
		celebrate,
		sounds,
		goalSounds,
		released = [],
		leftOut = [],
	}: {
		dayEnded: boolean
		celebrate: boolean
		sounds: TypeSounds
		goalSounds: GoalOwnSound[]
		/** The goals not reached that lost their target in this change. */
		released?: GoalCard[]
		/** The goals left out of "All goals reached" (see countedInAllGoals). */
		leftOut?: GoalKey[]
	}
): GoalAlert {
	const isCounted = ({ card }: GoalCrossing) => countsInAllGoals(card, leftOut)
	const celebrates =
		celebrate &&
		completesAllGoals(
			crossings.filter(isCounted),
			countedInAllGoals(cards, leftOut),
			dayEnded,
			countedInAllGoals(released, leftOut).length > 0
		)
	return {
		sound: alertSound(
			soundedCrossings(crossings),
			celebrates,
			sounds,
			goalSounds
		),
		notices: noticedCrossings(
			besideCelebration(crossings, celebrates, leftOut)
		),
		celebrates,
	}
}

export type AllGoalsText = {
	title: string
	/** What is still to hold, while a limit is open. */
	hint: string | null
}

/** The banner of a day whose goals are all reached, null for any other. */
export function describeAllGoals(cards: GoalCard[]): AllGoalsText | null {
	const state = allGoalsState(cards)
	if (state === 'open') return null
	const hint =
		state === 'limits-open'
			? 'Just stay under your limit goals for the rest of the day'
			: null
	const judged = judgedCards(cards)
	const reached = reachedCards(cards).length
	if (judged.every((card) => isLimit(card.goal))) {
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

export type ReachedBadge = {
	icon: string
	color: string
	/** The goals it stands for: `Run · distance 10/10 km`. */
	goals: string[]
}

/** The reached goals by icon, in the color of the first one with it. */
export function reachedBadges(
	cards: GoalCard[],
	settings: MetricSettings,
	mappings: TagMapping[],
	available: IconAvailable
): ReachedBadge[] {
	const badges = new Map<string, ReachedBadge>()
	for (const card of reachedCards(cards)) {
		const icon = cardIcon(card, settings, mappings, available)
		const badge = badges.get(icon) ?? {
			icon,
			color: cardColor(card, settings, mappings),
			goals: [],
		}
		badge.goals.push(
			`${card.tag ?? card.key.taskName} · ${formatGoal(card.goal)}`
		)
		badges.set(icon, badge)
	}
	return [...badges.values()]
}

export function describeStreak(count: number): string {
	return count === 1 ? 'First perfect day' : `${count} perfect days in a row`
}

/**
 * The celebration's notice, naming the goal when it is the only one, the
 * streak from its second day on, and the record on the day it is beaten. It
 * starts with the party popper even then: it celebrates the day, not the
 * goal.
 */
export function describeCelebration(
	cards: GoalCard[],
	streak: Streak
): string | null {
	const text = describeAllGoals(cards)
	if (!text) return null
	const reached = reachedCards(cards)
	const only = reached.length === 1 ? reached[0] : undefined
	const named = only
		? `: ${only.tag ?? noticeTask(only.key.taskName)} · ${formatGoal(only.goal)}`
		: ''
	const sentences = [
		`${text.title}${named}`,
		streak.count > 1 ? describeStreak(streak.count) : null,
		isNewRecord(streak)
			? `A new best, beating ${streak.previousBest} days`
			: null,
		text.hint,
	].filter((sentence) => sentence !== null)
	return `${NOTICE_ICON.celebration} ${sentences.map((s) => `${s}.`).join(' ')}`
}
