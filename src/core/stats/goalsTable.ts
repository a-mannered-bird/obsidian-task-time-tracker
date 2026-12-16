import type { Goal, GoalPeriod } from 'core/model/types/goals'
import {
	describeAchieved,
	describeJudgedPeriods,
	describeWithoutTarget,
	formatGoalValue,
	goalDirection,
	goalShare,
	streakDots,
	type GoalStatsRow,
} from './goalStats'
import type { WeekStart } from 'core/notes/periods'
import {
	deltaTone,
	formatDelta,
	trendBaseline,
	type ReadyComparison,
} from './progression'
import { strong, type RichLine } from 'core/model/richText'
import { describeSpeedSplit, formatSpeed } from 'core/goals/goalSpeed'
import type { RangeStats } from './stats'
import {
	plural,
	type StatsRow,
	type TableCell,
	type TableColumn,
} from './statsTable'

const STREAK_HELP: RichLine[] = [
	[
		{
			text: 'One dot per day, or per week on long ranges; one per period for a weekly, monthly or yearly goal.',
		},
	],
	[
		{
			text: 'Filled: met. Hollow: missed. Faint: no goal that day, or not over yet.',
		},
	],
]

const ALL_GOALS_HELP: RichLine[] = [
	[{ text: 'How many of the goals in this table were reached.' }],
	[{ text: 'A day is met when all of its goals here were.' }],
]

const PERFECT_DAYS_HELP: RichLine[] = [
	[
		{
			text: 'The days with all of their goals reached, out of the days with goals.',
		},
	],
]

const SPEED_HELP: RichLine[] = [
	[
		{
			text: "Results per hour of the task's tracked time, over the days with both.",
		},
	],
	[{ text: 'Only for goals whose "Total shows" is the sum of results.' }],
]

/**
 * The Goals table of a `task-stats` block: per goal, achieved and target
 * over the days with a target (combined with the metric's rule), the share
 * reached, the speed once a goal has one, the days met, the streak, and a
 * Trend column once compared, in the success color when the goal's direction calls the change good. Above
 * them, all goals together and the perfect days, which would only repeat a
 * single goal.
 */
export function buildGoalsTable(
	{
		goals,
		allGoals,
		perfectDays,
	}: Pick<RangeStats, 'goals' | 'allGoals' | 'perfectDays'>,
	weekStart: WeekStart,
	comparison: ReadyComparison | null = null
): { columns: TableColumn[]; rows: StatsRow[] } {
	const hasSpeeds = goals.some((row) => row.speed !== null)
	const columns: TableColumn[] = [
		{ label: 'Goal' },
		{
			label: 'Achieved',
			centered: true,
			tooltip: [
				[
					{
						text: 'Over the days with a target, combined as "Total shows" says in Manage goals: the sum, the average, the latest, the lowest or the highest.',
					},
				],
				[
					{
						text: 'Results of days without a target add a total of every day, "in all".',
					},
				],
				[
					{
						text: 'A weekly, monthly or yearly goal adds up its periods, each judged whole even where the range cuts it.',
					},
				],
			],
		},
		{ label: '%', centered: true },
		...(hasSpeeds
			? [{ label: 'Speed', centered: true, tooltip: SPEED_HELP }]
			: []),
		{
			label: 'Met',
			centered: true,
			tooltip: [
				[
					{
						text: 'Days met, or weeks, months or years for a goal over one, out of those with a target.',
					},
				],
			],
		},
		{ label: 'Streak', centered: true, tooltip: STREAK_HELP },
	]
	if (comparison) {
		columns.push({
			label: 'Trend',
			centered: true,
			tooltip: [
				[{ text: 'Change of the achieved value against the earlier periods.' }],
			],
		})
	}
	const together = new Map<GoalStatsRow, RichLine[]>()
	if (goals.length > 1) {
		if (allGoals) together.set(allGoals, ALL_GOALS_HELP)
		if (perfectDays) together.set(perfectDays, PERFECT_DAYS_HELP)
	}
	const rows = [...together.keys(), ...goals].map((row) => {
		const share = goalShare(row)
		const dots = streakDots(row, weekStart)
		const help = together.get(row)
		const cells: TableCell[] = [
			help ? { text: row.title, tooltip: help } : { text: row.title },
			achievedCell(row),
			{ text: share ?? '–' },
			...(hasSpeeds ? [speedCell(row)] : []),
			metCell(row),
			{
				text: `${dots.filter((dot) => dot.status === 'met').length} of ${dots.length} met`,
				dots,
			},
		]
		if (comparison) cells.push(goalTrendCell(row, comparison))
		return { key: row.id, cells, ...(help ? { emphasis: true } : {}) }
	})
	return { columns, rows }
}

/**
 * The speed, its tooltip splitting it by what ran alongside; none when the
 * split holds a single figure, the cell's own.
 */
function speedCell({ goal, speed, title }: GoalStatsRow): TableCell {
	if (!speed || goal.kind !== 'metric') return { text: '–' }
	const text = formatSpeed(speed.perHour, goal)
	const lines = describeSpeedSplit(speed, goal)
	if (lines.length < 2) return { text }
	return {
		text,
		tooltip: [[strong(title)], ...lines.map((line) => [{ text: line }])],
	}
}

/** `3 / 4`, or `3 / 4 weeks` naming the periods judged in its tooltip. */
function metCell(row: GoalStatsRow): TableCell {
	const { period } = row.goal
	const text = `${row.daysMet} / ${row.daysWithTarget}`
	if (period === 'day') return { text }
	const judged = describeJudgedPeriods(row)
	return {
		text: `${text} ${period}s`,
		...(judged ? { tooltip: [[{ text: judged }]] } : {}),
	}
}

function achievedCell(row: GoalStatsRow): TableCell {
	const without = describeWithoutTarget(row)
	return without
		? { text: describeAchieved(row), tooltip: [[{ text: without }]] }
		: { text: describeAchieved(row) }
}

/**
 * The achieved value's change against the trend baseline, or for a period
 * goal the change of its periods met, the tooltip giving each baseline's
 * achieved value and days (or periods) met.
 */
export function goalTrendCell(
	row: GoalStatsRow,
	comparison: ReadyComparison
): TableCell {
	const { goal } = row
	const met = (count: number) =>
		goal.period === 'day'
			? `met on ${plural(count, 'day')}`
			: `${plural(count, goal.period)} met`
	const tooltip: RichLine[] = [
		[strong(row.title)],
		[
			{
				text: `This period · ${formatGoalValue(goal, row.achieved)} · ${met(row.daysMet)}`,
			},
		],
	]
	const line = (label: string, values: ReadyComparison['previous']) => {
		const before = values?.goals[row.id]
		if (!values) return
		tooltip.push([
			{
				text: before
					? `${label} · ${formatGoalValue(goal, roundedAverage(before.achieved))} · ${met(Math.round(before.daysMet))}`
					: `${label} · no such goal`,
			},
		])
	}
	line('Previous', comparison.previous)
	line(
		comparison.usual ? `Usual (${comparison.usual.label})` : 'Usual',
		comparison.usual?.values ?? null
	)

	const baseline = trendBaseline(comparison)?.values.goals[row.id]
	const counted = goal.period === 'day' ? null : goal.period
	const current = counted ? row.daysMet : row.achieved
	const before = (counted ? baseline?.daysMet : baseline?.achieved) ?? null
	if (current === null || before === null) return { text: '–', tooltip }
	const delta = goalDelta(goal, current, before, counted)
	return {
		text: delta.text,
		tooltip,
		...(deltaTone(
			{ minutes: delta.change, percent: null },
			counted ? 'at-least' : goalDirection(goal)
		) === 'good'
			? { tone: 'good' as const }
			: {}),
	}
}

/** A usual value is an average, with more decimals than worth reading. */
function roundedAverage(value: number | null): number | null {
	return value === null ? null : Number(value.toFixed(2))
}

/**
 * `▲ 2h 00m · +12%` for a time goal, `▲ 2 km · +20%` for a metric,
 * `▲ 2 days met` for a yes/no goal, `▲ 1 week met` for the periods met.
 */
function goalDelta(
	goal: Goal,
	current: number,
	before: number,
	counted: GoalPeriod | null
): { text: string; change: number } {
	const change = current - before
	const percent =
		before > 0 ? Math.round(((current - before) / before) * 100) : null
	if (goal.kind === 'time' && !counted) {
		const minutes = Math.round(change)
		return { text: formatDelta({ minutes, percent }), change: minutes }
	}
	const decimals = Math.max(
		...[current, before].map((v) => String(v).split('.')[1]?.length ?? 0)
	)
	const rounded = Number(change.toFixed(Math.min(decimals, 2)))
	if (rounded === 0) return { text: 'No change', change: 0 }
	const metNoun = counted ?? (goal.kind === 'check' ? 'day' : null)
	const amount = metNoun
		? String(Math.abs(rounded))
		: formatGoalValue(goal, Math.abs(rounded))
	const unit = metNoun
		? ` ${metNoun}${Math.abs(rounded) === 1 ? '' : 's'} met`
		: goal.kind === 'metric' && goal.unit
			? ` ${goal.unit}`
			: ''
	const share =
		percent === null ? '' : ` · ${rounded > 0 ? '+' : '−'}${Math.abs(percent)}%`
	return {
		text: `${rounded > 0 ? '▲' : '▼'} ${amount}${unit}${share}`,
		change: rounded,
	}
}
