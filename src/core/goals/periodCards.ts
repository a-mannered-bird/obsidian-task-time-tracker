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
 * for a limit, the share an even pace would have used. Null without a pace
 * or a target.
 */
export function describePace(card: GoalCard): string | null {
	if (card.pace === null || card.target === null) return null
	const value = (amount: number) => formatCardValue(card, amount)
	const achieved = card.achieved ?? 0
	const expected = roundLike(card.target * card.pace, card)
	const limit = isLimit(card.goal)
	const done = `${value(achieved)} of ${limit ? 'at most ' : ''}${value(card.target)}`
	if (limit) return `${done} · an even pace would have used ${value(expected)}`
	return achieved >= expected
		? `${done} · on pace (expected ${value(expected)})`
		: `${done} · behind pace by ${value(roundLike(expected - achieved, card))}`
}

/** Whole minutes and days; a metric's value to two decimals at most. */
function roundLike(value: number, card: GoalCard): number {
	return card.goal.kind === 'metric'
		? Math.round(value * 100) / 100
		: Math.round(value)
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
 * The period's total beside a card's day field: `week 22`, `month 6h10m`,
 * `week avg 7.1` for a metric that averages. Null for a day's goal, and
 * for a yes/no goal, whose title counts its days.
 */
export function periodTotalLabel(
	card: GoalCard,
	rule: AggregationRule | null
): string | null {
	const { goal } = card
	if (goal.period === 'day' || goal.kind === 'check') return null
	const total =
		card.achieved === null ? '–' : formatCardNumber(card, card.achieved)
	return `${goal.period}${rule === 'average' ? ' avg' : ''} ${total}`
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
 * and weekly goals of one metric are told apart.
 */
export function cardName(card: GoalCard, name: string): string {
	return card.goal.period === 'day' ? card.title : `${card.title} (${name})`
}
