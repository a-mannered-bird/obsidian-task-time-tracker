import type { AggregationRule, GoalPeriod } from 'core/model/types/goals'
import { formatGoalMinutes, isLimit } from 'core/model/goals'
import { periodOf, type WeekStart } from 'core/notes/periods'
import { formatGoalNumber } from './goalEdits'
import type { GoalCard } from './goalCards'

/**
 * The period holding the note's day, as seen from today: `this week` while
 * it runs, else `week of Dec 7`, `December`, `December 2025`, `2025`; a
 * day's is `today` or `that day`.
 */
export function periodName(
	period: GoalPeriod,
	noteDate: Date,
	today: Date,
	weekStart: WeekStart
): string {
	const span = periodOf(noteDate, period, weekStart)
	const running = periodOf(today, period, weekStart)
	if (span.start.valueOf() === running.start.valueOf()) {
		return period === 'day' ? 'today' : `this ${period}`
	}
	switch (period) {
		case 'day':
			return 'that day'
		case 'week':
			return `week of ${span.start.toLocaleDateString(undefined, {
				day: 'numeric',
				month: 'short',
			})}`
		case 'month':
			return span.start.toLocaleDateString(undefined, {
				month: 'long',
				...(span.start.getFullYear() === today.getFullYear()
					? {}
					: { year: 'numeric' }),
			})
		case 'year':
			return String(span.start.getFullYear())
	}
}

/** A card's value as its goal writes it: `1h20m`, `7,5`, `3 days`. */
export function formatCardValue(card: GoalCard, value: number): string {
	const { goal } = card
	if (goal.kind === 'time') return formatGoalMinutes(Math.round(value))
	if (goal.kind === 'check') return `${value} day${value === 1 ? '' : 's'}`
	const number = formatGoalNumber(value, goal.decimalComma)
	return goal.unit ? `${number} ${goal.unit}` : number
}

/**
 * Where a period goal stands against an even pace, for its ring's tooltip:
 * `22 km of 30 km · on pace (expected 13 km)`, `… · behind pace by 4 km`;
 * for a limit, the share an even pace would have used. Once judged, the
 * values alone. Null without a pace or a target.
 */
export function describePace(card: GoalCard): string | null {
	const expected = paceExpected(card)
	if (expected === null || card.target === null) return null
	const value = (amount: number) => formatCardValue(card, amount)
	const achieved = card.achieved ?? 0
	const limit = isLimit(card.goal)
	const done = `${value(achieved)} of ${limit ? 'at most ' : ''}${value(card.target)}`
	if (card.state !== 'open') return done
	if (limit) return `${done} · an even pace would have used ${value(expected)}`
	return achieved >= expected
		? `${done} · on pace (expected ${value(expected)})`
		: `${done} · behind pace by ${value(roundLike(expected - achieved, card))}`
}

/**
 * An open period goal falling behind an even pace: short of it, or for a
 * limit, past what it would have used.
 */
export function isOffPace(card: GoalCard): boolean {
	const expected = paceExpected(card)
	if (expected === null || card.state !== 'open') return false
	const achieved = card.achieved ?? 0
	return isLimit(card.goal) ? achieved > expected : achieved < expected
}

/**
 * How far an open period goal's pace arc runs, inside its ring, as a share
 * of the ring: where the fill would end at an even pace, or for a limit,
 * whose ring shows what is left, what an even pace would leave. Null once
 * judged, and where the arc would have no length.
 */
export function paceArc(card: GoalCard): number | null {
	if (card.pace === null || !card.target || card.state !== 'open') return null
	const length = isLimit(card.goal) ? 1 - card.pace : card.pace
	return length > 0 ? Math.min(1, length) : null
}

/** What an even pace would have reached by the note's day, rounded. */
function paceExpected(card: GoalCard): number | null {
	if (card.pace === null || card.target === null) return null
	return roundLike(card.target * card.pace, card)
}

/**
 * How a period total's ring splits at the note's day, as shares of the
 * ring: the part of the fill brought by the earlier days, or for a limit,
 * the part used up on the note's day, just past what is left. Null where
 * days do not add up (averages, a day's goal), without a target, and once
 * reached: a reached ring stays in the goal's full color.
 */
export type RingSplit = { earlier: number } | { spent: number }

export function ringSplit(card: GoalCard): RingSplit | null {
	if (
		card.goal.period === 'day' ||
		card.pace === null ||
		!card.target ||
		card.state === 'done'
	) {
		return null
	}
	const day = card.dayValue ?? 0
	if (isLimit(card.goal)) {
		return { spent: Math.min(1 - card.progress, day / card.target) }
	}
	const earlier = ((card.achieved ?? 0) - day) / card.target
	return { earlier: Math.min(card.progress, Math.max(0, earlier)) }
}

/** Whole minutes and days; a metric's value to two decimals at most. */
function roundLike(value: number, card: GoalCard): number {
	return card.goal.kind === 'metric'
		? Math.round(value * 100) / 100
		: Math.round(value)
}

/**
 * A suggestion's title with its period, as the card it becomes will have
 * it (see periodTitle): `Run · distance · this week`. The suggestions are
 * never grouped, so a day's goal alone goes without.
 */
export function suggestionTitle(
	label: string,
	period: GoalPeriod,
	name: string
): string {
	return period === 'day' ? label : `${label} · ${name}`
}

/**
 * A card's title with its period: `distance · this week`, a yes/no goal's
 * count of days in it, `stretched · 2 of 3 this week`; a day's as given.
 * Grouped by period, the group names it already.
 */
export function periodTitle(
	label: string,
	card: GoalCard,
	name: string,
	grouped: boolean
): string {
	if (card.goal.period === 'day') return label
	const count =
		card.goal.kind === 'check' && card.target !== null
			? `${card.achieved ?? 0} of ${card.target}`
			: null
	if (grouped) return count ? `${label} · ${count}` : label
	return `${label} · ${count ? `${count} ` : ''}${name}`
}

/**
 * The period's line of a card's counter: its total so far, `22`,
 * `6h10m`, `avg 7.1` for a metric that averages, and what it is, for its
 * icon's tooltip: `Total for this week so far`. Null for a day's goal, and
 * for a yes/no goal, whose title counts its days.
 */
export function periodCounter(
	card: GoalCard,
	rule: AggregationRule | null,
	name: string
): { total: string; help: string } | null {
	const { goal } = card
	if (goal.period === 'day' || goal.kind === 'check') return null
	const value =
		card.achieved === null ? '–' : formatCardNumber(card, card.achieved)
	return {
		total: rule === 'average' ? `avg ${value}` : value,
		help: `${RULE_WORDS[rule ?? 'sum']} for ${name} so far`,
	}
}

const RULE_WORDS: Record<AggregationRule, string> = {
	sum: 'Total',
	average: 'Average',
	last: 'Latest',
	min: 'Lowest',
	max: 'Highest',
}

/** The help of the day's line of a counter: `Today`, `That day`. */
export function dayCounterHelp(dayName: string): string {
	return dayName.charAt(0).toUpperCase() + dayName.slice(1)
}

function formatCardNumber(card: GoalCard, value: number): string {
	return card.goal.kind === 'metric'
		? formatGoalNumber(value, card.goal.decimalComma)
		: formatGoalMinutes(Math.round(value))
}

/**
 * A yes/no period goal's answer of the note's day, by outcome: `Done`,
 * `Not done`, `Not yet`; for an avoidance `Kept`, `Slipped`, `On track`.
 * The day's answer is the card's `dayValue`: 1 for yes, 0 for no.
 */
export function describeDayAnswer(card: GoalCard): string {
	const { goal } = card
	if (goal.kind !== 'check') return ''
	const avoid = goal.target === false
	if (card.dayValue === null) return avoid ? 'On track' : 'Not yet'
	const yes = card.dayValue === 1
	if (avoid) return yes ? 'Slipped' : 'Kept'
	return yes ? 'Done' : 'Not done'
}

/** The day's answer of a yes/no period goal, from its card. */
export function dayAnswer(card: GoalCard): boolean | null {
	return card.dayValue === null ? null : card.dayValue === 1
}

/** The streak setting of a goal, worded by its period. */
export function streakSkipLabel(period: GoalPeriod): string {
	return `Skip ${period}s without goal in streaks`
}

/** The periods a goal can be set for, as the Per choice offers them. */
/** The help under a target's "Per" choice. */
export const PER_PERIOD_HINT =
	'The period the target covers. Over a week or longer, the results of its days combine into one total.'

export const PERIOD_CHOICES: { value: GoalPeriod; label: string }[] = [
	{ value: 'day', label: 'Day' },
	{ value: 'week', label: 'Week' },
	{ value: 'month', label: 'Month' },
	{ value: 'year', label: 'Year' },
]

/**
 * A card's name for its controls and screen readers: its title, with the
 * period of a period goal, `Run · distance (this week)`, so a task's daily
 * and weekly goals of one metric are told apart. Suggestions too.
 */
export function cardName(
	card: { title: string; goal: { period: GoalPeriod } },
	name: string
): string {
	return card.goal.period === 'day' ? card.title : `${card.title} (${name})`
}
