import type { Goal } from 'core/model/types/goals'
import {
	describeAchieved,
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
import type { RangeStats } from './stats'
import {
	plural,
	type StatsRow,
	type TableCell,
	type TableColumn,
} from './statsTable'

const STREAK_HELP: RichLine[] = [
	[{ text: 'One dot per day, or per week on long ranges.' }],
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

/**
 * The Goals table of a `task-stats` block: per goal, achieved and target
 * over the days with a target (combined with the metric's rule), the share
 * reached, the days met, the streak, and a Trend column once compared, in
 * the success color when the goal's direction calls the change good. Above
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
			],
		},
		{ label: '%', centered: true },
		{ label: 'Days met', centered: true },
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
			{ text: `${row.daysMet} / ${row.daysWithTarget}` },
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

function achievedCell(row: GoalStatsRow): TableCell {
	const without = describeWithoutTarget(row)
	return without
		? { text: describeAchieved(row), tooltip: [[{ text: without }]] }
		: { text: describeAchieved(row) }
}

/**
 * The achieved value's change against the trend baseline, the tooltip
 * giving each baseline's achieved value and days met.
 */
export function goalTrendCell(
	row: GoalStatsRow,
	comparison: ReadyComparison
): TableCell {
	const { goal } = row
	const tooltip: RichLine[] = [
		[strong(row.title)],
		[
			{
				text: `This period · ${formatGoalValue(goal, row.achieved)} · met on ${plural(row.daysMet, 'day')}`,
			},
		],
	]
	const line = (label: string, values: ReadyComparison['previous']) => {
		const before = values?.goals[row.id]
		if (!values) return
		tooltip.push([
			{
				text: before
					? `${label} · ${formatGoalValue(goal, roundedAverage(before.achieved))} · met on ${plural(Math.round(before.daysMet), 'day')}`
					: `${label} · no such goal`,
			},
		])
	}
	line('Previous', comparison.previous)
	line(
		comparison.usual ? `Usual (${comparison.usual.label})` : 'Usual',
		comparison.usual?.values ?? null
	)

	const baseline = trendBaseline(comparison)
	const before = baseline?.values.goals[row.id]?.achieved ?? null
	if (row.achieved === null || before === null) return { text: '–', tooltip }
	const delta = goalDelta(goal, row.achieved, before)
	return {
		text: delta.text,
		tooltip,
		...(deltaTone(
			{ minutes: delta.change, percent: null },
			goalDirection(goal)
		) === 'good'
			? { tone: 'good' as const }
			: {}),
	}
}

/** A usual value is an average, with more decimals than worth reading. */
function roundedAverage(value: number | null): number | null {
	return value === null ? null : Number(value.toFixed(2))
}

/** `▲ 2h 00m · +12%` for a time goal, `▲ 2 km · +20%` for a metric. */
function goalDelta(
	goal: Goal,
	current: number,
	before: number
): { text: string; change: number } {
	const change = current - before
	const percent =
		before > 0 ? Math.round(((current - before) / before) * 100) : null
	if (goal.kind === 'time') {
		const minutes = Math.round(change)
		return { text: formatDelta({ minutes, percent }), change: minutes }
	}
	const decimals = Math.max(
		...[current, before].map((v) => String(v).split('.')[1]?.length ?? 0)
	)
	const rounded = Number(change.toFixed(Math.min(decimals, 2)))
	if (rounded === 0) return { text: 'No change', change: 0 }
	const amount = formatGoalValue(goal, Math.abs(rounded))
	const unit =
		goal.kind === 'check'
			? ` ${Math.abs(rounded) === 1 ? 'day' : 'days'} met`
			: goal.unit
				? ` ${goal.unit}`
				: ''
	const share =
		percent === null ? '' : ` · ${rounded > 0 ? '+' : '−'}${Math.abs(percent)}%`
	return {
		text: `${rounded > 0 ? '▲' : '▼'} ${amount}${unit}${share}`,
		change: rounded,
	}
}
