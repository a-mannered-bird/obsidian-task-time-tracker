import type { Goal, GoalLine, NamedGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import {
	runBulkEdit,
	type BulkEditReport,
	type BulkEditVault,
} from './bulkEdit'
import { countCombinedGoalLines } from './consolidate'
import { TIME_GOAL_LABEL } from 'core/goals/goalCards'
import {
	formatGoal,
	formatGoalLine,
	parseGoal,
	planGoalMerge,
	type AggregationRuleOf,
} from 'core/model/goals'
import { getIndent, parseTasks } from 'core/model/parser'
import { NOTICE_ICON } from 'core/model/noticeText'
import type { VaultTaskIndex } from 'core/index/vaultTaskIndex'

/** A vault-wide edit of the metric goal lines, as the Metrics tab runs it. */
export type MetricOperation =
	| {
			/** Rename (one source) or merge: the sources become the target. */
			kind: 'consolidate'
			sources: string[]
			target: string
			ruleOf: AggregationRuleOf
	  }
	| { kind: 'delete'; metrics: string[] }
	| {
			/** The unit text replaced, the values kept as written. */
			kind: 'changeUnit'
			metric: string
			fromUnits: string[]
			toUnit: string
			/** Combines the lines the change leaves in the same unit. */
			ruleOf: AggregationRuleOf
	  }

/** A goal line with a metric: a number or a yes/no goal. */
type NamedGoalLine = Exclude<GoalLine, { kind: 'time' }>

/** One goal line rewritten, or removed (`goal` null). */
type GoalLineEdit = { lineIndex: number; goal: Goal | null }

type TaskPlan = {
	edits: GoalLineEdit[]
	/** Goal lines folded into one line with another's (see planGoalMerge). */
	combinedGoalLines: number
}

export type MetricEditResult = {
	content: string
	changed: boolean
	/** Goal lines rewritten or removed. */
	changedGoalLines: number
	combinedGoalLines: number
}

/**
 * Why the text cannot name a metric, or null when it can: it must read back
 * as the same metric once written in a goal line, and `time` is the time
 * goals' own name.
 */
export function metricNameProblem(name: string): string | null {
	const trimmed = name.trim()
	if (!trimmed) return 'Write a goal name'
	if (trimmed === TIME_GOAL_LABEL)
		return `"${TIME_GOAL_LABEL}" names the time goals`
	const problem = 'A goal name cannot contain a colon, a slash or brackets'
	// Brackets would end the `[goal::…]` field early; the parser never sees them.
	if (/[[\]]/.test(trimmed)) return problem
	// A yes/no goal's answer would be read from the name: `say no /yes`.
	if (/(^|\s)(yes|no)$/i.test(trimmed))
		return 'A goal name cannot end with yes or no'
	const sample: Goal = {
		kind: 'metric',
		metric: trimmed,
		achieved: 1,
		target: 2,
		atMost: false,
		unit: 'u',
		decimalComma: false,
		period: 'day',
	}
	const parsed = parseGoal(formatGoal(sample))
	return 'goal' in parsed &&
		parsed.goal.kind === 'metric' &&
		parsed.goal.metric === trimmed
		? null
		: problem
}

/**
 * Why the text cannot be a goal line's unit, or null when it can (empty
 * included: no unit): it must read back as the same unit.
 */
export function unitProblem(unit: string): string | null {
	const trimmed = unit.trim()
	const problem =
		'A unit cannot start with a digit, a slash or <, end with a period like @week, nor hold brackets'
	if (/[[\]]/.test(trimmed)) return problem
	const sample: Goal = {
		kind: 'metric',
		metric: 'm',
		achieved: 1,
		target: 2,
		atMost: false,
		unit: trimmed,
		decimalComma: false,
		period: 'day',
	}
	const parsed = parseGoal(formatGoal(sample))
	return 'goal' in parsed &&
		parsed.goal.kind === 'metric' &&
		parsed.goal.unit === trimmed
		? null
		: problem
}

/** The note with the operation applied to every task's goal lines. */
export function editMetricsInNote(
	content: string,
	operation: MetricOperation
): MetricEditResult {
	const lines = content.split('\n')
	const edits: GoalLineEdit[] = []
	let combinedGoalLines = 0
	for (const task of parseTasks(lines)) {
		const plan = planTask(task, operation)
		edits.push(...plan.edits)
		combinedGoalLines += plan.combinedGoalLines
	}
	if (edits.length === 0) {
		return {
			content,
			changed: false,
			changedGoalLines: 0,
			combinedGoalLines: 0,
		}
	}
	// From the bottom up, so a removed line does not shift the ones above.
	for (const { lineIndex, goal } of [...edits].sort(
		(a, b) => b.lineIndex - a.lineIndex
	)) {
		if (goal === null) {
			lines.splice(lineIndex, 1)
		} else {
			lines[lineIndex] = formatGoalLine(goal, getIndent(lines[lineIndex]!))
		}
	}
	return {
		content: lines.join('\n'),
		changed: true,
		changedGoalLines: edits.length,
		combinedGoalLines,
	}
}

function planTask(task: Task, operation: MetricOperation): TaskPlan {
	switch (operation.kind) {
		case 'consolidate': {
			const { sources, target, ruleOf } = operation
			return planFold(
				task.goals,
				(goal) =>
					goal.metric === target || sources.includes(goal.metric)
						? goal.metric
						: null,
				target,
				(goal) => ({ ...goal, metric: target }),
				ruleOf
			)
		}
		case 'delete': {
			const metrics = new Set(operation.metrics)
			return {
				edits: task.goals
					.filter((goal) => goal.kind !== 'time' && metrics.has(goal.metric))
					.map((goal) => ({ lineIndex: goal.lineIndex, goal: null })),
				combinedGoalLines: 0,
			}
		}
		case 'changeUnit': {
			const { metric, fromUnits, toUnit, ruleOf } = operation
			return planFold(
				task.goals,
				(goal) =>
					goal.kind === 'metric' &&
					goal.metric === metric &&
					(goal.unit === toUnit || fromUnits.includes(goal.unit))
						? goal.unit
						: null,
				toUnit,
				(goal) => (goal.kind === 'metric' ? { ...goal, unit: toUnit } : goal),
				ruleOf
			)
		}
	}
}

/**
 * The task's metric goal lines in a group other than `survivor` (a metric
 * for a rename or merge, a unit for a unit change) rewritten by `transform`.
 * Lines that end up with the same metric and unit combine as a task merge
 * combines them, with `ruleOf`: the survivor group's line stays in place,
 * else the first in the note, and the others are removed. Two lines of the
 * same group were left apart until now, so they stay apart.
 */
function planFold(
	goals: GoalLine[],
	groupOf: (goal: NamedGoalLine) => string | null,
	survivor: string,
	transform: (goal: NamedGoalLine) => NamedGoal,
	ruleOf: AggregationRuleOf
): TaskPlan {
	const byGroup = new Map<string, NamedGoalLine[]>()
	for (const goal of goals) {
		if (goal.kind === 'time') continue
		const group = groupOf(goal)
		if (group === null) continue
		byGroup.set(group, [...(byGroup.get(group) ?? []), goal])
	}
	if (![...byGroup.keys()].some((group) => group !== survivor)) {
		return { edits: [], combinedGoalLines: 0 }
	}
	const groups = [
		byGroup.get(survivor) ?? [],
		...[...byGroup]
			.filter(([group]) => group !== survivor)
			.map(([, lines]) => lines),
	]
	const plan = planGoalMerge<NamedGoalLine>(groups, 0, transform, ruleOf)
	const edits = plan.flatMap((output): GoalLineEdit[] => {
		if (output.kind === 'keep') {
			const { item } = output
			return groupOf(item) === survivor
				? []
				: [{ lineIndex: item.lineIndex, goal: transform(item) }]
		}
		if (output.kind === 'rewritten') {
			return [{ lineIndex: output.item.lineIndex, goal: output.goal }]
		}
		const [first, ...rest] = output.items
		return [
			{ lineIndex: first!.lineIndex, goal: output.goal },
			...rest.map((item) => ({ lineIndex: item.lineIndex, goal: null })),
		]
	})
	return { edits, combinedGoalLines: countCombinedGoalLines(plan) }
}

/**
 * Why the metrics cannot be merged into `target`, as a notice: one has
 * yes/no goal lines and another number lines, which never combine. Null
 * when they can; a rename of a metric already holding both changes nothing
 * to it.
 */
export function mergeKindsProblem(
	index: VaultTaskIndex,
	sources: string[],
	target: string
): string | null {
	const names = new Set([...sources, target])
	const yesNo = new Set<string>()
	const numbers = new Set<string>()
	for (const note of index.notes()) {
		for (const task of note.tasks) {
			for (const goal of task.goals) {
				if (goal.kind === 'time' || !names.has(goal.metric)) continue
				;(goal.kind === 'check' ? yesNo : numbers).add(goal.metric)
			}
		}
	}
	const clash = [...yesNo].some((a) => [...numbers].some((b) => a !== b))
	if (!clash) return null
	const quote = (set: Set<string>) =>
		[...set].map((metric) => `"${metric}"`).join(', ')
	return `${NOTICE_ICON.warning} ${quote(yesNo)} ${yesNo.size === 1 ? 'is a yes/no goal' : 'are yes/no goals'} and ${quote(numbers)} ${numbers.size === 1 ? 'a number goal' : 'number goals'}: they cannot be merged.`
}

/** What an operation touches, from the index alone. */
export type MetricEditPreview = {
	notes: number
	goalLines: number
	/** Goal lines combined with another line's, and the notes holding them. */
	combinedGoalLines: number
	notesCombiningGoals: number
}

export function previewMetricEdit(
	index: VaultTaskIndex,
	operation: MetricOperation
): MetricEditPreview {
	const preview: MetricEditPreview = {
		notes: 0,
		goalLines: 0,
		combinedGoalLines: 0,
		notesCombiningGoals: 0,
	}
	for (const note of index.notes()) {
		const plans = note.tasks.map((task) => planTask(task, operation))
		const goalLines = plans.reduce((sum, plan) => sum + plan.edits.length, 0)
		if (goalLines === 0) continue
		const combined = plans.reduce(
			(sum, plan) => sum + plan.combinedGoalLines,
			0
		)
		preview.notes++
		preview.goalLines += goalLines
		preview.combinedGoalLines += combined
		if (combined > 0) preview.notesCombiningGoals++
	}
	return preview
}

/** Apply the operation to every daily note it touches, oldest first. */
export function editMetricsInVault(
	vault: BulkEditVault,
	index: VaultTaskIndex,
	operation: MetricOperation,
	onProgress?: (done: number, total: number) => void
): Promise<BulkEditReport<MetricEditResult>> {
	const paths = index
		.notes()
		.filter((note) =>
			note.tasks.some((task) => planTask(task, operation).edits.length > 0)
		)
		.sort((a, b) => a.date.valueOf() - b.date.valueOf())
		.map((note) => note.path)
	return runBulkEdit(
		vault,
		paths,
		(content) => editMetricsInNote(content, operation),
		onProgress
	)
}
