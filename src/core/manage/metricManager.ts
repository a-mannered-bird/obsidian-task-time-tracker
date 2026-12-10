import { TIME_GOAL_LABEL } from 'core/goals/goalCards'
import { formatGoalNumber } from 'core/goals/goalEdits'
import { AGGREGATION_RULE_NAMES, AGGREGATION_RULES } from 'core/goals/goalStyle'
import {
	aggregate,
	defaultAggregation,
	GOAL_PERIODS,
	type AggregationRuleOf,
} from 'core/model/goals'
import type {
	AggregationRule,
	CheckGoal,
	GoalPeriod,
	MetricGoal,
} from 'core/model/types/goals'
import type { IndexedNote } from 'core/index/vaultTaskIndex'
import { NOTICE_ICON } from 'core/model/noticeText'

type MetricCounts = {
	/** Task names with a goal of the metric on at least one line. */
	taskCount: number
	/** Notes with at least one goal line of the metric. */
	noteCount: number
	/** Tags with a tag goal of the metric in some note, sorted. */
	tags: string[]
	/** Notes with at least one tag goal of the metric. */
	tagNoteCount: number
	/** The periods its goals are set for, shortest first. */
	periods: GoalPeriod[]
}

/**
 * The time goals' row. It has no Total: summing time against goals of
 * different tasks, days and directions answers no question.
 */
export type TimeMetricInfo = MetricCounts & {
	kind: 'time'
	metric: typeof TIME_GOAL_LABEL
	total: null
}

export type NamedMetricInfo = MetricCounts & {
	kind: 'metric'
	metric: string
	/** The unit of the most recent goal line; '' for a metric no note uses. */
	unit: string
	/** Goal lines per unit, the most used first: several mean unit drift. */
	units: { unit: string; count: number }[]
	/** Every recorded result in the current unit, in date order. */
	results: number[]
	/** The results combined with the metric's rule; null without one. */
	total: number | null
	/** Recorded results left out of the total for being in another unit. */
	leftOut: number
	/**
	 * Days a task had yes/no goals of the metric, and those answered `yes`;
	 * with no number line the metric is a yes/no one, its total the count
	 * of `yes`.
	 */
	checkLines: number
	yesCount: number
}

/** Aggregate of one metric over every daily note, for the Metrics tab. */
export type MetricInfo = TimeMetricInfo | NamedMetricInfo

export type MetricSortKey = 'metric' | 'tasks' | 'total'

type Result = { value: number; unit: string }

type Accumulator = Omit<MetricCounts, 'tags' | 'periods'> & {
	tasks: Set<string>
	tags: Set<string>
	periods: Set<GoalPeriod>
	/** By unit, counted in goal lines. */
	units: Map<string, number>
	latestUnit: { unit: string; date: Date } | null
	results: Result[]
	checkLines: number
	yesCount: number
}

/**
 * The time row, then one row per metric used in a goal line or having
 * settings (`settingsMetrics`), the ones on the most notes first. `ruleOf` is the metrics'
 * aggregation rule as set, so a rule changed in the tab changes the totals.
 */
export function metricInfos(
	notes: IndexedNote[],
	settingsMetrics: string[],
	ruleOf: AggregationRuleOf
): MetricInfo[] {
	const byMetric = new Map<string, Accumulator>()
	const accumulatorOf = (metric: string) => {
		let acc = byMetric.get(metric)
		if (!acc) {
			acc = {
				taskCount: 0,
				noteCount: 0,
				tagNoteCount: 0,
				tasks: new Set(),
				tags: new Set(),
				periods: new Set(),
				units: new Map(),
				latestUnit: null,
				results: [],
				checkLines: 0,
				yesCount: 0,
			}
			byMetric.set(metric, acc)
		}
		return acc
	}
	accumulatorOf(TIME_GOAL_LABEL)

	// Oldest first, so a `last` rule takes the most recent result.
	const ordered = [...notes].sort((a, b) => a.date.valueOf() - b.date.valueOf())
	for (const note of ordered) {
		const inNote = new Set<string>()
		for (const task of note.tasks) {
			const checks = new Map<string, CheckGoal[]>()
			const numbers = new Map<string, MetricGoal[]>()
			for (const goal of task.goals) {
				const metric = goal.kind === 'time' ? TIME_GOAL_LABEL : goal.metric
				const acc = accumulatorOf(metric)
				acc.tasks.add(task.name)
				acc.periods.add(goal.period)
				inNote.add(metric)
				if (goal.kind === 'time') continue
				if (goal.kind === 'check') {
					checks.set(metric, [...(checks.get(metric) ?? []), goal])
					continue
				}
				acc.units.set(goal.unit, (acc.units.get(goal.unit) ?? 0) + 1)
				// Strictly newer: within a note, the first line's unit stands.
				if (!acc.latestUnit || note.date > acc.latestUnit.date) {
					acc.latestUnit = { unit: goal.unit, date: note.date }
				}
				const id = JSON.stringify([metric, goal.unit])
				numbers.set(id, [...(numbers.get(id) ?? []), goal])
			}
			for (const [metric, lines] of checks) {
				const acc = accumulatorOf(metric)
				acc.checkLines++
				if (dayResult(lines)?.achieved) acc.yesCount++
			}
			for (const lines of numbers.values()) {
				const held = dayResult(lines)
				if (held?.achieved != null) {
					accumulatorOf(held.metric).results.push({
						value: held.achieved,
						unit: held.unit,
					})
				}
			}
		}
		for (const metric of inNote) accumulatorOf(metric).noteCount++
		// Tag goals are all time goals until metric tag goals exist.
		if (note.tagGoals.length > 0) {
			const acc = accumulatorOf(TIME_GOAL_LABEL)
			for (const goal of note.tagGoals) {
				acc.tags.add(goal.tag)
				acc.periods.add(goal.period)
			}
			acc.tagNoteCount++
		}
	}
	for (const metric of settingsMetrics) accumulatorOf(metric)

	return [...byMetric]
		.map(([metric, acc]) => metricInfo(metric, acc, ruleOf))
		.sort(
			(a, b) => b.noteCount - a.noteCount || a.metric.localeCompare(b.metric)
		)
}

/**
 * The line holding a task's day's result of a metric: the shortest
 * period's with one, so a result written on two lines counts once.
 */
function dayResult<T extends MetricGoal | CheckGoal>(lines: T[]): T | null {
	const answered = lines.filter((line) => line.achieved !== null)
	return (
		answered.sort(
			(a, b) => GOAL_PERIODS.indexOf(a.period) - GOAL_PERIODS.indexOf(b.period)
		)[0] ?? null
	)
}

function metricInfo(
	metric: string,
	acc: Accumulator,
	ruleOf: AggregationRuleOf
): MetricInfo {
	const counts: MetricCounts = {
		taskCount: acc.tasks.size,
		noteCount: acc.noteCount,
		tags: [...acc.tags].sort((a, b) => a.localeCompare(b)),
		tagNoteCount: acc.tagNoteCount,
		periods: GOAL_PERIODS.filter((period) => acc.periods.has(period)),
	}
	if (metric === TIME_GOAL_LABEL) {
		return { kind: 'time', metric, ...counts, total: null }
	}
	const unit = acc.latestUnit?.unit ?? ''
	const results = acc.results
		.filter((result) => result.unit === unit)
		.map((result) => result.value)
	return {
		kind: 'metric',
		metric,
		...counts,
		unit,
		units: [...acc.units]
			.map(([unit, count]) => ({ unit, count }))
			.sort((a, b) => b.count - a.count || a.unit.localeCompare(b.unit)),
		results,
		total:
			acc.checkLines > 0 && acc.units.size === 0
				? acc.yesCount
				: aggregate(ruleOf(metric, unit), results),
		leftOut: acc.results.length - results.length,
		checkLines: acc.checkLines,
		yesCount: acc.yesCount,
	}
}

/**
 * A metric whose goal lines are all yes/no: no unit to change, no rule to
 * choose (two answers combine as yes if either says yes).
 */
export function isCheckMetric(info: NamedMetricInfo): boolean {
	return info.checkLines > 0 && info.units.length === 0
}

/** The notice of a unit change asked for a yes/no metric. */
export function describeNoUnit(metric: string): string {
	return `${NOTICE_ICON.info} "${metric}" is a yes/no goal: it has no unit.`
}

/** Metrics containing the query, case folded. */
export function filterMetricInfos(
	infos: MetricInfo[],
	query: string
): MetricInfo[] {
	const needle = query.trim().toLowerCase()
	if (!needle) return infos
	return infos.filter((info) => info.metric.toLowerCase().includes(needle))
}

/**
 * Sort for the Metrics tab, the time row among the others. `ascending` flips the
 * natural direction of the key: tasks and total biggest first, metrics
 * alphabetical. Metrics without a total come last either way,
 * and ties fall back to the metric, so the order is stable.
 */
export function sortMetricInfos(
	infos: MetricInfo[],
	key: MetricSortKey,
	ascending = key === 'metric'
): MetricInfo[] {
	const direction = ascending ? 1 : -1
	return [...infos].sort(
		(a, b) =>
			(key === 'total' ? missingTotal(a) - missingTotal(b) : 0) ||
			direction * compare(a, b, key) ||
			a.metric.localeCompare(b.metric)
	)
}

function missingTotal(info: MetricInfo): number {
	return info.total === null ? 1 : 0
}

function compare(a: MetricInfo, b: MetricInfo, key: MetricSortKey): number {
	switch (key) {
		case 'metric':
			return a.metric.localeCompare(b.metric)
		case 'tasks':
			return a.taskCount - b.taskCount
		case 'total':
			return (a.total ?? 0) - (b.total ?? 0)
	}
}

/**
 * The Total cell: a metric's total with its unit, or a yes/no metric's yes
 * out of its goal lines; `title` says which results were left out for their
 * unit.
 */
export function describeMetricTotal(info: MetricInfo): {
	text: string
	title: string | null
} {
	if (info.total === null) return { text: '—', title: null }
	if (info.kind === 'metric' && isCheckMetric(info)) {
		return { text: `${info.yesCount} of ${info.checkLines} yes`, title: null }
	}
	const text = formatTotal(info.total, info.unit)
	if (info.leftOut === 0) return { text, title: null }
	const others = info.units
		.map(({ unit }) => unit || 'no unit')
		.filter((unit) => unit !== (info.unit || 'no unit'))
	const values = info.leftOut === 1 ? 'value' : 'values'
	return {
		text,
		title: `Leaves out ${info.leftOut} ${values} in ${others.join(', ')}`,
	}
}

function formatTotal(total: number, unit: string): string {
	return [formatGoalNumber(total, false), unit].filter(Boolean).join(' ')
}

export type TotalShowsOption = {
	/** Null goes back to the default rule. */
	rule: AggregationRule | null
	label: string
	/** The label with the total the option gives, when there are results. */
	preview: string
}

/** The choices of a metric's "Total shows", the default one first. */
export function totalShowsOptions(info: NamedMetricInfo): TotalShowsOption[] {
	const option = (
		rule: AggregationRule | null,
		applied: AggregationRule,
		label: string
	): TotalShowsOption => {
		const total = aggregate(applied, info.results)
		return {
			rule,
			label,
			preview:
				total === null ? label : `${label}: ${formatTotal(total, info.unit)}`,
		}
	}
	const byDefault = defaultAggregation(info.unit)
	return [
		option(null, byDefault, `Default (${byDefault})`),
		...AGGREGATION_RULES.map((rule) =>
			option(rule, rule, AGGREGATION_RULE_NAMES[rule])
		),
	]
}

/**
 * The periods a metric's goals are set for, when one is longer than a day:
 * `day, week`; null for daily goals only.
 */
export function describeMetricPeriods(info: MetricInfo): string | null {
	return info.periods.some((period) => period !== 'day')
		? info.periods.join(', ')
		: null
}

/** The tooltip of the link to the tags with a goal of the metric. */
export function describeMetricTags(info: MetricInfo): string {
	const tags = info.tags.length === 1 ? 'tag' : 'tags'
	const notes = info.tagNoteCount === 1 ? 'note' : 'notes'
	return `${info.tags.length} ${tags} with a ${info.metric} goal, on ${info.tagNoteCount} ${notes}: ${info.tags.join(', ')}`
}
