import type {
	AggregationRule,
	CheckGoal,
	GoalPeriod,
	MetricGoal,
} from 'core/model/types/goals'
import { defaultAggregation } from 'core/model/goals'
import {
	metricNameProblem,
	parseTypedAnswer,
	parseTypedCount,
	parseTypedTargetUnit,
	typedPeriod,
} from './goalEdits'
import { AGGREGATION_RULE_NAMES, AGGREGATION_RULES } from './goalStyle'

/** What the new goal form holds, as typed and chosen. */
export type NewGoalForm = {
	name: string
	kind: 'metric' | 'check'
	/** A number goal's target and unit, `10 km`, or its unit alone. */
	targetUnit: string
	period: GoalPeriod
	/** A number goal's "Total shows"; null keeps the default of its unit. */
	rule: AggregationRule | null
	/** A yes/no goal to avoid rather than to do. */
	avoid: boolean
	/** A yes/no period goal's days (or slips allowed, to avoid). */
	times: string
}

export type NewGoalField = 'name' | 'targetUnit' | 'times'

export type NewGoal =
	| { goal: MetricGoal | CheckGoal; rule: AggregationRule | null }
	| { errors: Partial<Record<NewGoalField, string>> }

/**
 * The goal the form describes, with the "Total shows" rule to save for its
 * metric, or each field's error. `known` are the metric names in use: the
 * form creates a goal, so a name taken is refused rather than mixed into.
 * `yes` or `no` typed as a number goal's target makes a yes/no goal, as it
 * always has.
 */
export function newGoalFrom(form: NewGoalForm, known: string[]): NewGoal {
	const name = form.name.trim()
	const errors: Partial<Record<NewGoalField, string>> = {}
	const nameProblem = metricNameProblem(name)
	if (nameProblem) errors.name = nameProblem
	else if (known.includes(name)) {
		errors.name = `"${name}" is already a goal: pick it in the list`
	}

	if (form.kind === 'check') {
		const check = checkGoalFrom(form, name)
		if ('error' in check) errors.times = check.error
		if (errors.name || 'error' in check) return { errors }
		return { goal: check.goal, rule: null }
	}

	const { text, period } = typedPeriod(form.targetUnit, form.period)
	const answer = parseTypedAnswer(text)
	if (answer !== null) {
		if (errors.name) return { errors }
		return {
			goal: {
				kind: 'check',
				metric: name,
				achieved: null,
				target: answer,
				period,
				times: null,
			},
			rule: null,
		}
	}
	const parsed = parseTypedTargetUnit(text)
	if ('error' in parsed) errors.targetUnit = parsed.error
	if (errors.name || 'error' in parsed) return { errors }
	return {
		goal: {
			kind: 'metric',
			metric: name,
			achieved: null,
			...parsed,
			decimalComma: text.includes(','),
			period,
		},
		rule: form.rule,
	}
}

/**
 * The form's yes/no part: a goal on `metric` from its direction, period
 * and days, or the error of its days. Also asked alone, for a yes/no
 * metric already in use.
 */
export function checkGoalFrom(
	form: Pick<NewGoalForm, 'avoid' | 'period' | 'times'>,
	metric: string
): { goal: CheckGoal } | { error: string } {
	const count =
		form.period === 'day'
			? { times: null }
			: parseTypedCount(form.times, form.avoid)
	if ('error' in count) return { error: count.error }
	return {
		goal: {
			kind: 'check',
			metric,
			achieved: null,
			target: !form.avoid,
			period: form.period,
			times: count.times,
		},
	}
}

/** What each rule suits, shown beside it in the form's menu only. */
const RULE_EXAMPLES: Record<AggregationRule, string> = {
	sum: 'distance, pages, glasses of water',
	average: 'pace, speed, a mood score',
	last: 'body weight, the page you are on',
	min: 'best time, resting heart rate',
	max: 'heaviest lift, longest run',
}

/**
 * The "Total shows" choices of the form, the default first, named after
 * the rule the unit typed so far gets (`Default (average)` for `min/km`),
 * each rule with examples of what it suits.
 */
export function newGoalRuleChoices(
	targetUnit: string
): { rule: AggregationRule | null; label: string; example: string | null }[] {
	const parsed = parseTypedTargetUnit(typedPeriod(targetUnit, 'day').text)
	const unit = 'error' in parsed ? '' : parsed.unit
	return [
		{
			rule: null,
			label: `Default (${defaultAggregation(unit)})`,
			example: null,
		},
		...AGGREGATION_RULES.map((rule) => ({
			rule,
			label: AGGREGATION_RULE_NAMES[rule],
			example: RULE_EXAMPLES[rule],
		})),
	]
}

const TOTAL_SHOWS_DEFAULT =
	'By default, units with a "/" (like min/km) are averaged and others are summed.'

/** The help of Manage goals' "Total shows" column. */
export const TOTAL_SHOWS_HELP = [
	'How several results become one number: in the Total column, in statistics and when goals merge.',
	TOTAL_SHOWS_DEFAULT,
]

/** The description of "Total shows" in the new goal form. */
export const NEW_GOAL_TOTAL_SHOWS_HINT = `How several results become one number in statistics. ${TOTAL_SHOWS_DEFAULT}`

/** The periods with their words in a "How often?" choice and its count. */
export const HOW_OFTEN: Record<
	Exclude<GoalPeriod, 'day'>,
	{ choice: string; unit: string }
> = {
	week: { choice: 'Days per week', unit: 'a week' },
	month: { choice: 'Days per month', unit: 'a month' },
	year: { choice: 'Days per year', unit: 'a year' },
}

/** The label and question of a yes/no period goal's count. */
export function howOftenCount(
	period: Exclude<GoalPeriod, 'day'>,
	avoid: boolean
): { label: string; description: string } {
	const { unit } = HOW_OFTEN[period]
	return avoid
		? {
				label: 'Slips allowed',
				description: `How many slips are allowed ${unit}? 0 for none.`,
			}
		: { label: 'Days', description: `How many days ${unit}?` }
}
