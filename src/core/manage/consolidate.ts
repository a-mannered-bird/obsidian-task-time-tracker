import type { Goal } from 'core/model/types/goals'
import type { Clock, Interval, Task } from 'core/model/types/tasks'
import {
	defaultAggregationRuleOf,
	formatGoalLine,
	planGoalMerge,
	type AggregationRuleOf,
	type GoalMergeOutput,
} from 'core/model/goals'
import { mergeIntervals } from 'core/model/intervals'
import {
	encodeNoteText,
	formatNoteLine,
	joinNoteTexts,
	noteFieldText,
} from 'core/model/noteField'
import {
	formatClockLine,
	getIndent,
	goalLineIndexes,
	parseTasks,
	taskBlockEnd,
} from 'core/model/parser'

export type ConsolidateResult = {
	content: string
	changed: boolean
	/** Task lines merged away into the survivor. */
	removedTaskLines: number
	/** Clock lines removed by the union: overlaps, touches, empty clocks. */
	removedClockLines: number
	/** Goal lines combined with goal lines of another merged task line. */
	combinedGoalLines: number
}

/**
 * Merge every task line named in `sourceNames` or `targetName` into a single
 * line per note, named `targetName` — the shared engine behind rename (one
 * source, target may not exist yet) and merge (several sources).
 *
 * The surviving line is the one already bearing the target name, otherwise
 * the first affected line rewritten in place; it keeps its position and its
 * own tags. Ticked when any merged line was. Goal lines come first below it,
 * combined as planGoalMerge says (`ruleOf` gives each metric's rule); then
 * the note, the merged lines' notes joined (see mergedNoteLines); clocks are
 * unioned (see unionClocks) and rewritten below them, oldest first.
 */
export function consolidateTasks(
	content: string,
	sourceNames: string[],
	targetName: string,
	ruleOf: AggregationRuleOf = defaultAggregationRuleOf
): ConsolidateResult {
	const lines = content.split('\n')
	const tasks = parseTasks(lines)
	const names = new Set([...sourceNames, targetName])
	const affected = tasks.filter((task) => names.has(task.name))

	if (affected.length === 0) {
		return unchanged(content)
	}

	const survivor =
		affected.find((task) => task.name === targetName) ?? affected[0]!
	const goalPlan = planTaskGoalMerge(affected, survivor, ruleOf)
	const goalLines = goalPlan.map((output) => {
		if (output.kind === 'keep') return lines[output.item.lineIndex]!
		const first = output.kind === 'combined' ? output.items[0]! : output.item
		return formatGoalLine(output.goal, getIndent(lines[first.lineIndex]!))
	})
	const clocks = affected.flatMap((task) => task.clocks)
	const merged = unionClocks(clocks)
	const ticked = affected.some((task) => task.ticked)

	const clockIndent = survivor.clocks[0]
		? getIndent(lines[survivor.clocks[0].lineIndex]!)
		: undefined
	const survivorBlock = [
		survivorLine(lines[survivor.lineIndex]!, survivor, targetName, ticked),
		...goalLines,
		...mergedNoteLines(lines, affected, survivor),
		...merged.map((clock) =>
			formatClockLine(clock.start, clock.end, clockIndent)
		),
	]

	// Line ranges of every affected task block (task line + clocks + goals).
	const skip = new Set<number>()
	for (const task of affected) {
		for (let index = task.lineIndex; index < taskBlockEnd(task); index++) {
			skip.add(index)
		}
	}

	const result: string[] = []
	lines.forEach((line, index) => {
		if (index === survivor.lineIndex) result.push(...survivorBlock)
		else if (!skip.has(index)) result.push(line)
	})

	const output = result.join('\n')
	if (output === content) return unchanged(content)
	return {
		content: output,
		changed: true,
		removedTaskLines: affected.length - 1,
		removedClockLines: clocks.length - merged.length,
		combinedGoalLines: countCombinedGoalLines(goalPlan),
	}
}

/**
 * The note lines of the survivor: a single note line among the merged tasks
 * stays as written; several are joined, the survivor's first, each distinct
 * note once, so a re-run finds one line and leaves it.
 */
function mergedNoteLines(
	lines: readonly string[],
	affected: readonly Task[],
	survivor: Task
): string[] {
	const fields = affected.flatMap((task) => task.noteFields)
	const only = fields.length === 1 ? fields[0] : undefined
	if (only) return [lines[only.lineIndex]!]
	const first = fields[0]
	if (!first) return []
	const ordered = [survivor, ...affected.filter((task) => task !== survivor)]
	const joined = encodeNoteText(
		joinNoteTexts(ordered.map((task) => noteFieldText(task))) ?? ''
	)
	if (joined === null) return []
	const indent = getIndent(lines[(survivor.noteFields[0] ?? first).lineIndex]!)
	return [formatNoteLine(joined, indent)]
}

/** A goal line of a task, malformed ones (no goal) included. */
type GoalItem = { lineIndex: number; goal: Goal | null }

/**
 * The goal lines left when the tasks (in note order) merge into the
 * survivor; shared by the rewrite and the preview built from the index.
 */
export function planTaskGoalMerge(
	tasks: Task[],
	survivor: Task,
	ruleOf: AggregationRuleOf = defaultAggregationRuleOf
): GoalMergeOutput<GoalItem>[] {
	const groups = tasks.map((task) =>
		goalLineIndexes(task).map((lineIndex) => ({
			lineIndex,
			goal: task.goals.find((goal) => goal.lineIndex === lineIndex) ?? null,
		}))
	)
	return planGoalMerge(
		groups,
		tasks.indexOf(survivor),
		(item) => item.goal,
		ruleOf
	)
}

/**
 * The goal lines combined with another's: those of a combined line, and
 * those given a result from another line (see planGoalMerge).
 */
export function countCombinedGoalLines(
	plan: GoalMergeOutput<unknown>[]
): number {
	return plan.reduce((sum, output) => {
		if (output.kind === 'combined') return sum + output.items.length
		return sum + (output.kind === 'rewritten' ? 1 : 0)
	}, 0)
}

/**
 * Union of the clocks: overlapping or touching ones merge, zero-length ones
 * are dropped. If any clock is running, the group it belongs to stays
 * running from its earliest start — consolidation may extend tracked time
 * but never silently stops a clock. Returned oldest first.
 */
export function unionClocks(
	clocks: Pick<Clock, 'start' | 'end'>[]
): { start: Date; end: Date | null }[] {
	const closed = mergeIntervals(
		clocks.filter((clock) => clock.end !== null).map(clockInterval)
	)
	const runningStarts = clocks
		.filter((clock) => clock.end === null)
		.map((clock) => clock.start)
	if (runningStarts.length === 0) return closed

	let runStart = new Date(Math.min(...runningStarts.map((d) => d.valueOf())))
	const kept: Interval[] = []
	// Closed intervals are disjoint and sorted; absorbing right to left lets
	// each absorption pull runStart back far enough to reach the next one.
	for (let index = closed.length - 1; index >= 0; index--) {
		const interval = closed[index]!
		if (interval.end >= runStart) {
			if (interval.start < runStart) runStart = interval.start
		} else {
			kept.unshift(interval)
		}
	}
	return [...kept, { start: runStart, end: null }]
}

function clockInterval(clock: Pick<Clock, 'start' | 'end'>): Interval {
	return { start: clock.start, end: clock.end! }
}

/**
 * The survivor's task line: kept verbatim (except the OR-ed checkbox) when
 * it already bears the target name, otherwise rebuilt with the new name and
 * its own tags.
 */
function survivorLine(
	line: string,
	survivor: Task,
	targetName: string,
	ticked: boolean
): string {
	const box = `- [${ticked ? 'x' : ' '}]`
	if (survivor.name === targetName) {
		return line.replace(/- \[[ xX]\]/, box)
	}
	const tags = survivor.tags.map((tag) => ` ${tag}`).join('')
	return `${getIndent(line)}${box} ${targetName}${tags}`
}

/**
 * The task's lines in the note — each task line with its goal, note and clock lines, in
 * note order — e.g. to show what a rewrite does before and after.
 */
export function extractTaskBlocks(content: string, name: string): string[] {
	const lines = content.split('\n')
	return parseTasks(lines)
		.filter((task) => task.name === name)
		.flatMap((task) => lines.slice(task.lineIndex, taskBlockEnd(task)))
}

function unchanged(content: string): ConsolidateResult {
	return {
		content,
		changed: false,
		removedTaskLines: 0,
		removedClockLines: 0,
		combinedGoalLines: 0,
	}
}
