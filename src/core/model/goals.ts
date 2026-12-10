import type {
	AggregationRule,
	CheckGoal,
	Goal,
	GoalPeriod,
	MetricGoal,
	TimeGoal,
} from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'

export const GOAL_KEY = 'goal'

const NUMBER = String.raw`\d+(?:[.,]\d+)?`
const DURATION = new RegExp(
	String.raw`^(?:(${NUMBER})\s*h)?\s*(?:(${NUMBER})\s*m)?$`,
	'i'
)
const BARE_NUMBER = new RegExp(String.raw`^<?\s*${NUMBER}$`)
const VALUES = new RegExp(
	String.raw`^(${NUMBER})?\s*(?:\/\s*(<)?\s*(${NUMBER})?)?\s*(.*)$`
)

// `stretched /yes`, `snacks no/no`, `5k run: yes/`; at least one answer.
const CHECK = /^(.+?)(\s*:\s*|\s+)(yes|no)?\s*\/\s*(yes|no)?\s*$/i
// `stretched yes`: an answer without a target.
const CHECK_RESULT = /^(.+?)(\s*:\s*|\s+)(yes|no)\s*$/i

export const BARE_NUMBER_PROBLEM = 'Add h or m, or a metric name'

/** Shortest first. */
export const GOAL_PERIODS: readonly GoalPeriod[] = [
	'day',
	'week',
	'month',
	'year',
]

// The full-width `＠` comes from Chinese and Japanese input methods.
const PERIOD_TOKEN = /(?:^|\s)[@\uFF20](\p{L}+)\s*$/u
const COUNT_TOKEN = /\s+(\d+)\s*x$/i
const PERIOD_PROBLEM = 'Write the period as @week, @month or @year'

/** The line without its period token, and the period it names. */
export function splitPeriod(
	text: string
): { body: string; period: GoalPeriod } | { problem: string } {
	const match = PERIOD_TOKEN.exec(text)
	if (!match) return { body: text, period: 'day' }
	const period = GOAL_PERIODS.find(
		(p) => p !== 'day' && p === match[1]!.toLowerCase()
	)
	if (!period) return { problem: PERIOD_PROBLEM }
	return { body: text.slice(0, match.index).trim(), period }
}

export type ParsedGoal = { goal: Goal } | { problem: string }

/**
 * Read what a `[goal::…]` line holds: a goal as `parseDailyGoal` reads it,
 * then a period (`@week`, `@month`, `@year`), a yes/no goal's count before
 * it (`3x @week`).
 */
export function parseGoal(text: string): ParsedGoal {
	const split = splitPeriod(text.trim())
	if ('problem' in split) return split
	const { period } = split
	const count = period === 'day' ? null : COUNT_TOKEN.exec(split.body)
	const body = count ? split.body.slice(0, count.index) : split.body
	if (period === 'day' && isCheckWithCount(body)) {
		return { problem: 'Add @week, @month or @year after the count' }
	}
	const parsed = parseDailyGoal(body)
	if ('problem' in parsed) return parsed
	const goal = parsed.goal
	if (goal.kind !== 'check') {
		return count
			? { problem: 'Counts like 3x are for yes/no goals' }
			: { goal: { ...goal, period } }
	}
	const times = count ? Number(count[1]) : null
	if (times === 0) return { problem: 'Write a count of 1 or more' }
	return { goal: { ...goal, period, times } }
}

// `stretched /yes 3x` would otherwise read as a number goal whose unit is
// `yes 3x`; a number goal's unit may still end with one (`laps /4 pool 3x`).
function isCheckWithCount(body: string): boolean {
	const count = COUNT_TOKEN.exec(body)
	if (!count) return false
	const before = parseDailyGoal(body.slice(0, count.index))
	return 'goal' in before && before.goal.kind === 'check'
}

/**
 * A goal line's text without its period: a time goal (`1h30m`, `<30m`,
 * `1.5h`) or a metric (`distance 8/10 km`, `weight 81.4/<80 kg`, `5k pace:
 * 5.2/5 min/km`). The metric is the text before the first number or `/`, or
 * before a colon when there is one; achieved and target are optional.
 */
function parseDailyGoal(text: string): ParsedGoal {
	const trimmed = text.trim()
	if (trimmed === '')
		return { problem: 'Write a goal, like 1h or distance /10 km' }

	const time = parseGoalDuration(trimmed)
	if (time) return { goal: { kind: 'time', ...time, period: 'day' } }
	if (BARE_NUMBER.test(trimmed)) return { problem: BARE_NUMBER_PROBLEM }
	const check = parseCheckGoal(trimmed)
	if (check) return { goal: check }

	const colon = trimmed.indexOf(':')
	const valuesAt = colon >= 0 ? colon + 1 : trimmed.search(/[\d/]/)
	const metric = (
		valuesAt < 0 ? trimmed : trimmed.slice(0, colon >= 0 ? colon : valuesAt)
	).trim()
	const rest = valuesAt < 0 ? '' : trimmed.slice(valuesAt).trim()

	if (metric === '') {
		return {
			problem: trimmed.includes('/')
				? 'Add a metric name before the numbers'
				: BARE_NUMBER_PROBLEM,
		}
	}
	if (metric.endsWith('<')) {
		return { problem: 'Put < after the /, as in /<10' }
	}

	const values = VALUES.exec(rest)
	const [, achieved, atMost, target, unit = ''] = values ?? []
	if (!values || (atMost && !target) || /^[\d/<]/.test(unit)) {
		return { problem: 'Write it as: metric achieved/target unit' }
	}
	return {
		goal: {
			kind: 'metric',
			metric,
			achieved: achieved === undefined ? null : parseNumber(achieved),
			...metricTarget(
				target === undefined ? null : parseNumber(target),
				Boolean(atMost)
			),
			unit: unit.trim(),
			decimalComma: [achieved, target].some((n) => n?.includes(',')),
			period: 'day',
		},
	}
}

function parseCheckGoal(text: string): CheckGoal | null {
	const answer = (word: string | undefined) =>
		word === undefined ? null : word.toLowerCase() === 'yes'
	const full = CHECK.exec(text)
	if (full && (full[3] !== undefined || full[4] !== undefined)) {
		return checkGoal(full[1]!, full[2]!, answer(full[3]), answer(full[4]))
	}
	const result = CHECK_RESULT.exec(text)
	return result
		? checkGoal(result[1]!, result[2]!, answer(result[3]), null)
		: null
}

function checkGoal(
	metric: string,
	separator: string,
	achieved: boolean | null,
	target: boolean | null
): CheckGoal | null {
	const name = metric.trim()
	// A name ending in `<` or holding a `/` is a malformed number goal, and
	// one holding a digit without a colon a number goal whose unit is yes or
	// no (`distance 8 yes`).
	if (name === '' || /[</]/.test(name)) return null
	if (/\d/.test(name) && !separator.includes(':')) return null
	return {
		kind: 'check',
		metric: name,
		achieved,
		target,
		period: 'day',
		times: null,
	}
}

/**
 * Whether the goal is a limit: an "at most" target, or a yes/no goal to
 * avoid (`snacks /no`), met unless it slips.
 */
export function isLimit(goal: Goal): boolean {
	return goal.kind === 'check' ? goal.target === false : goal.atMost
}

/** The goal's unit; a yes/no goal has none. */
export function goalUnit(goal: Goal): string {
	return goal.kind === 'metric' ? goal.unit : ''
}

/**
 * A yes/no answer as a number, so it can be judged like a metric: the
 * positive goal is "at least 1", the avoidance "at most 0".
 */
export function answerValue(answer: boolean | null): number | null {
	return answer === null ? null : Number(answer)
}

/** `yes` or `no`, as a yes/no goal writes an answer. */
export function formatAnswer(answer: boolean): string {
	return answer ? 'yes' : 'no'
}

/**
 * A metric's target as the plugin keeps it: an "at least" 0, which any
 * result reaches, is no target; `<0` stays a limit ("no snacks").
 */
export function metricTarget(
	target: number | null,
	atMost: boolean
): Pick<MetricGoal, 'target' | 'atMost'> {
	if (target === null || (target === 0 && !atMost)) {
		return { target: null, atMost: false }
	}
	return { target, atMost }
}

/**
 * A duration with `h` or `m`, `<` in front for a limit; null otherwise.
 * Shared by goal lines and `tag_goals` entries.
 */
export function parseGoalDuration(
	text: string
): Pick<TimeGoal, 'minutes' | 'atMost'> | null {
	const atMost = text.startsWith('<')
	const body = (atMost ? text.slice(1) : text).trim()
	const match = DURATION.exec(body)
	if (!match || (match[1] === undefined && match[2] === undefined)) return null
	const hours = match[1] === undefined ? 0 : parseNumber(match[1])
	const minutes = match[2] === undefined ? 0 : parseNumber(match[2])
	return { minutes: Math.round(hours * 60 + minutes), atMost }
}

function parseNumber(text: string): number {
	return Number(text.replace(',', '.'))
}

/** What goes between `[goal::` and `]`, as the plugin writes it. */
export function formatGoal(goal: Goal): string {
	const count = goal.kind === 'check' && goal.times !== null ? goal.times : null
	return [
		formatDailyGoal(goal),
		count === null ? '' : `${count}x`,
		formatPeriod(goal.period),
	]
		.filter(Boolean)
		.join(' ')
}

/** `@week`, `@month`, `@year`; nothing for a day. */
export function formatPeriod(period: GoalPeriod): string {
	return period === 'day' ? '' : `@${period}`
}

function formatDailyGoal(goal: Goal): string {
	if (goal.kind === 'time') {
		return `${goal.atMost ? '<' : ''}${formatGoalMinutes(goal.minutes)}`
	}
	// A metric containing a digit needs the colon to tell it from the values.
	const name = /\d/.test(goal.metric) ? `${goal.metric}:` : goal.metric
	if (goal.kind === 'check') {
		const achieved = goal.achieved === null ? '' : formatAnswer(goal.achieved)
		const values =
			goal.target === null
				? achieved
				: `${achieved}/${formatAnswer(goal.target)}`
		return `${name} ${values}`
	}
	const number = (value: number) =>
		goal.decimalComma ? String(value).replace('.', ',') : String(value)
	const achieved = goal.achieved === null ? '' : number(goal.achieved)
	const values =
		goal.target !== null
			? `${achieved}/${goal.atMost ? '<' : ''}${number(goal.target)}`
			: achieved || '/'
	return [name, values, goal.unit].filter(Boolean).join(' ')
}

export function formatGoalLine(goal: Goal, indent: string): string {
	return `${indent}[${GOAL_KEY}::${formatGoal(goal)}]`
}

/** `1h30m`, `1h`, `45m`: how the plugin writes a time goal. */
export function formatGoalMinutes(minutes: number): string {
	const hours = Math.floor(minutes / 60)
	const rest = minutes % 60
	if (hours === 0) return `${rest}m`
	return rest === 0 ? `${hours}h` : `${hours}h${rest}m`
}

/** The goal as a new day starts it: targets only, nothing achieved yet. */
export function targetOnly(goal: Goal): Goal {
	return goal.kind === 'time' ? goal : { ...goal, achieved: null }
}

/**
 * The task with its goal lines, in note order, for a list or confirmation:
 * `Run · 1h, distance 8/10 km`. Malformed lines show as written.
 */
export function describeTaskGoals(
	task: Pick<Task, 'name' | 'goals' | 'malformedGoals'>
): string {
	const lines = [
		...task.goals.map((goal) => ({ ...goal, text: formatGoal(goal) })),
		...task.malformedGoals,
	].sort((a, b) => a.lineIndex - b.lineIndex)
	return `${task.name} · ${lines.map((line) => line.text).join(', ')}`
}

/** Units per hour, minute… are rates: they average rather than add up. */
export function defaultAggregation(unit: string): AggregationRule {
	return unit.includes('/') ? 'average' : 'sum'
}

/** The rule of a metric, from its name and unit (settings come later). */
export type AggregationRuleOf = (
	metric: string,
	unit: string
) => AggregationRule

export const defaultAggregationRuleOf: AggregationRuleOf = (_, unit) =>
	defaultAggregation(unit)

/**
 * The values combined by the rule, in the given order (`last` takes the last
 * one); null without values. Rounded to the inputs' decimals, one more for
 * an average, so floating-point noise never reaches a note.
 */
export function aggregate(
	rule: AggregationRule,
	values: number[]
): number | null {
	if (values.length === 0) return null
	const result =
		rule === 'sum'
			? values.reduce((sum, value) => sum + value, 0)
			: rule === 'average'
				? values.reduce((sum, value) => sum + value, 0) / values.length
				: rule === 'last'
					? values[values.length - 1]!
					: rule === 'min'
						? Math.min(...values)
						: Math.max(...values)
	const decimals =
		Math.max(...values.map(decimalCount)) + (rule === 'average' ? 1 : 0)
	return Number(result.toFixed(decimals))
}

function decimalCount(value: number): number {
	return String(value).split('.')[1]?.length ?? 0
}

/**
 * Yes/no goals of one bucket: yes if either says yes (stretched once is
 * stretched, a snack on either line is a slip); the survivor's target and
 * count, else the first one's.
 */
function combineChecks(
	goals: Goal[],
	priority: Goal[],
	first: CheckGoal
): CheckGoal {
	const checks = goals.filter(
		(goal): goal is CheckGoal => goal.kind === 'check'
	)
	const answers = checks.flatMap((goal) =>
		goal.achieved === null ? [] : [goal.achieved]
	)
	const leading = priority.find(
		(goal): goal is CheckGoal => goal.kind === 'check' && goal.target !== null
	)
	return {
		kind: 'check',
		metric: first.metric,
		achieved: answers.length ? answers.some(Boolean) : null,
		target: leading?.target ?? null,
		period: first.period,
		times: leading?.times ?? null,
	}
}

/**
 * One goal line of a merge: kept as it is, standing for several combined,
 * or kept in place with its result changed (see settleDayResults).
 */
export type GoalMergeOutput<T> =
	| { kind: 'keep'; item: T }
	| { kind: 'combined'; goal: Goal; items: T[] }
	| { kind: 'rewritten'; goal: Goal; item: T }

/**
 * The goal lines left when task lines merge into the survivor (`groups` are
 * the lines' goals in note order, `survivor` the index of the surviving
 * line). Goals of different periods stay apart. A metric found on one line
 * only moves over unchanged; the same metric and unit on several lines
 * combines with its rule, achieved and
 * targets alike (targets with different directions: the survivor's, else the
 * first, wins); different units stay apart. Time goals: two minimums add up,
 * otherwise the survivor's wins. Malformed lines (`goalOf` null) are kept.
 * The survivor's lines come first, then the others in note order; a combined
 * goal takes the place of its first line. A day's results left on lines of
 * several periods of a metric then combine onto the shortest's.
 */
export function planGoalMerge<T>(
	groups: T[][],
	survivor: number,
	goalOf: (item: T) => Goal | null,
	ruleOf: AggregationRuleOf = defaultAggregationRuleOf
): GoalMergeOutput<T>[] {
	type Entry = { item: T; group: number; goal: Goal | null }
	const entry = (item: T, group: number): Entry => ({
		item,
		group,
		goal: goalOf(item),
	})
	const ordered = [
		...(groups[survivor] ?? []).map((item) => entry(item, survivor)),
		...groups.flatMap((items, group) =>
			group === survivor ? [] : items.map((item) => entry(item, group))
		),
	]
	const buckets = new Map<string, { group: number; item: T; goal: Goal }[]>()
	for (const { item, group, goal } of ordered) {
		if (!goal) continue
		const key = bucketKey(goal)
		buckets.set(key, [...(buckets.get(key) ?? []), { item, group, goal }])
	}

	const outputs: GoalMergeOutput<T>[] = []
	const done = new Set<string>()
	for (const { item, goal } of ordered) {
		const key = goal ? bucketKey(goal) : null
		const bucket = key === null ? [] : (buckets.get(key) ?? [])
		if (key === null || new Set(bucket.map((b) => b.group)).size < 2) {
			outputs.push({ kind: 'keep', item })
			continue
		}
		if (done.has(key)) continue
		done.add(key)
		// A stable sort: within a line, goals keep their order.
		const inNoteOrder = [...bucket].sort((a, b) => a.group - b.group)
		outputs.push({
			kind: 'combined',
			goal: combineGoals(
				inNoteOrder.map((b) => b.goal),
				bucket.map((b) => b.goal),
				ruleOf
			),
			items: bucket.map((b) => b.item),
		})
	}
	return settleDayResults(outputs, goalOf, ruleOf)
}

/**
 * The outputs with the results of a metric's (same kind and unit) longer
 * periods' lines combined onto its first line of the shortest period: a
 * day has one result per metric, whatever periods judge it. Lines of the
 * same period are left apart, as planGoalMerge leaves them.
 */
function settleDayResults<T>(
	outputs: GoalMergeOutput<T>[],
	goalOf: (item: T) => Goal | null,
	ruleOf: AggregationRuleOf
): GoalMergeOutput<T>[] {
	const goals = outputs.map((output) =>
		output.kind === 'keep' ? goalOf(output.item) : output.goal
	)
	const byMetric = new Map<string, number[]>()
	goals.forEach((goal, index) => {
		if (!goal || goal.kind === 'time') return
		const id = JSON.stringify([goal.kind, goal.metric, goalUnit(goal)])
		byMetric.set(id, [...(byMetric.get(id) ?? []), index])
	})
	const settled = [...goals]
	for (const indexes of byMetric.values()) {
		const lines = indexes.map((index) => ({ index, goal: goals[index]! }))
		const rank = (goal: Goal) => GOAL_PERIODS.indexOf(goal.period)
		const holder = lines.reduce((shortest, line) =>
			rank(line.goal) < rank(shortest.goal) ? line : shortest
		)
		const longer = lines.filter(
			({ goal }) => rank(goal) > rank(holder.goal) && achievedOf(goal) !== null
		)
		if (longer.length === 0) continue
		settled[holder.index] = withResult(
			holder.goal,
			combinedResult(
				[holder.goal, ...longer.map(({ goal }) => goal)].filter(
					(goal) => achievedOf(goal) !== null
				),
				ruleOf
			)
		)
		for (const { index, goal } of longer)
			settled[index] = withResult(goal, null)
	}
	return outputs.map((output, index) => {
		const goal = settled[index]
		if (!goal || goal === goals[index]) return output
		return output.kind === 'combined'
			? { ...output, goal }
			: { kind: 'rewritten', goal, item: output.item }
	})
}

function achievedOf(goal: Goal): number | boolean | null {
	return goal.kind === 'time' ? null : goal.achieved
}

/** Results of one metric's lines: by its rule, or `yes` if one says yes. */
function combinedResult(
	goals: Goal[],
	ruleOf: AggregationRuleOf
): number | boolean | null {
	const first = goals[0]
	if (!first || first.kind === 'time') return null
	if (first.kind === 'check') {
		return goals.some((goal) => goal.kind === 'check' && goal.achieved === true)
	}
	return aggregate(
		ruleOf(first.metric, first.unit),
		goals.flatMap((goal) =>
			goal.kind === 'metric' && goal.achieved !== null ? [goal.achieved] : []
		)
	)
}

function withResult(goal: Goal, result: number | boolean | null): Goal {
	if (goal.kind === 'metric') {
		return { ...goal, achieved: typeof result === 'number' ? result : null }
	}
	if (goal.kind === 'check') {
		return { ...goal, achieved: typeof result === 'boolean' ? result : null }
	}
	return goal
}

function bucketKey(goal: Goal): string {
	if (goal.kind === 'time') return JSON.stringify(['time', goal.period])
	return goal.kind === 'check'
		? JSON.stringify(['check', goal.metric, goal.period])
		: JSON.stringify([goal.metric, goal.unit, goal.period])
}

/** Goals of one bucket: `goals` in note order, `priority` survivor first. */
function combineGoals(
	goals: Goal[],
	priority: Goal[],
	ruleOf: AggregationRuleOf
): Goal {
	const first = priority[0]!
	if (first.kind === 'time') {
		const times = goals.filter((goal): goal is TimeGoal => goal.kind === 'time')
		return times.every((goal) => !goal.atMost)
			? {
					kind: 'time',
					atMost: false,
					minutes: times.reduce((sum, goal) => sum + goal.minutes, 0),
					period: first.period,
				}
			: first
	}
	if (first.kind === 'check') return combineChecks(goals, priority, first)
	const metrics = goals.filter(
		(goal): goal is MetricGoal => goal.kind === 'metric'
	)
	const rule = ruleOf(first.metric, first.unit)
	const withTarget = metrics.filter((goal) => goal.target !== null)
	const sameDirection = withTarget.every(
		(goal) => goal.atMost === withTarget[0]?.atMost
	)
	const leading = priority.find(
		(goal): goal is MetricGoal => goal.kind === 'metric' && goal.target !== null
	)
	return {
		kind: 'metric',
		metric: first.metric,
		unit: first.unit,
		achieved: aggregate(
			rule,
			metrics.flatMap((goal) => (goal.achieved === null ? [] : [goal.achieved]))
		),
		target: sameDirection
			? aggregate(
					rule,
					withTarget.flatMap((goal) => goal.target ?? [])
				)
			: (leading?.target ?? null),
		atMost: sameDirection
			? (withTarget[0]?.atMost ?? false)
			: (leading?.atMost ?? false),
		decimalComma: metrics.some((goal) => goal.decimalComma),
		period: first.period,
	}
}
