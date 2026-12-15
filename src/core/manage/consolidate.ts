import type { Goal } from 'core/model/types/goals'
import type {
	Clock,
	ClockTimes,
	Interval,
	PlannedSlot,
	Task,
} from 'core/model/types/tasks'
import {
	defaultAggregationRuleOf,
	formatGoalLine,
	planGoalMerge,
	type AggregationRuleOf,
	type GoalMergeOutput,
} from 'core/model/goals'
import { mergeIntervals } from 'core/model/intervals'
import { settleSeconds } from 'core/model/clockLine'
import {
	formatNoteLine,
	joinNoteTexts,
	noteFieldText,
	noteTextLines,
} from 'core/model/noteField'
import {
	fieldLineIndexes,
	formatClockLine,
	formatPlanLine,
	getIndent,
	goalLineIndexes,
	linesWithoutTask,
	parseTaskBlocks,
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
	/** Plan lines removed by the union: overlaps and touches. */
	removedPlanLines: number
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
 * the note, the merged lines' notes joined (see mergedNoteLines); planned
 * slots (see unionSlots) and clocks (see unionClocks) are unioned and
 * rewritten below them, oldest first. Clock and plan lines that cannot be
 * read are kept as written. The user's own lines stay
 * where they are under the survivor, and those of the other task lines
 * follow, so merging loses none. `day` is the note's (see parseTasks).
 */
export function consolidateTasks(
	content: string,
	day: Date,
	sourceNames: string[],
	targetName: string,
	ruleOf: AggregationRuleOf = defaultAggregationRuleOf
): ConsolidateResult {
	const lines = content.split('\n')
	const tasks = parseTasks(lines, day)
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
	const slots = affected.flatMap((task) => task.slots)
	const mergedSlots = unionSlots(affected, targetName)
	const ticked = affected.some((task) => task.ticked)

	const clockIndent = survivor.clocks[0]
		? getIndent(lines[survivor.clocks[0].lineIndex]!)
		: undefined
	const slotIndent = survivor.slots[0]
		? getIndent(lines[survivor.slots[0].lineIndex]!)
		: undefined
	const others = affected.filter((task) => task !== survivor)
	const fieldLines = [
		...goalLines,
		...mergedNoteLines(lines, affected, survivor),
		...mergedSlots.map((slot) => formatPlanLine(slot, day, slotIndent)),
		...settleUnion(merged).map((clock) =>
			formatClockLine(clock, day, clockIndent)
		),
		...others.flatMap((task) =>
			unreadTimes(task).map(({ lineIndex }) => lines[lineIndex]!)
		),
	]
	const survivorBlock = [
		survivorLine(lines[survivor.lineIndex]!, survivor, targetName, ticked),
		...withFieldLines(lines, survivor, fieldLines),
		...others.flatMap((task) => movedUserLines(lines, task, survivor)),
	]

	const result: string[] = []
	let from = 0
	for (const task of affected) {
		result.push(...lines.slice(from, task.lineIndex))
		if (task === survivor) result.push(...survivorBlock)
		from = taskBlockEnd(task)
	}
	result.push(...lines.slice(from))

	const output = result.join('\n')
	if (output === content) return unchanged(content)
	return {
		content: output,
		changed: true,
		removedTaskLines: affected.length - 1,
		removedClockLines: clocks.length - merged.length,
		removedPlanLines: slots.length - mergedSlots.length,
		combinedGoalLines: countCombinedGoalLines(goalPlan),
	}
}

/**
 * The lines under the survivor with the plugin's replaced by `fieldLines`,
 * in the places they held, so the user's lines and the clock and plan lines
 * that cannot be read do not move. Lines in excess follow the last place.
 */
function withFieldLines(
	lines: readonly string[],
	survivor: Task,
	fieldLines: readonly string[]
): string[] {
	const pinned = new Set(
		unreadTimes(survivor).map(({ lineIndex }) => lineIndex)
	)
	const places = fieldLineIndexes(survivor).filter(
		(index) => !pinned.has(index)
	)
	const last = places[places.length - 1]
	const result: string[] = last === undefined ? [...fieldLines] : []
	for (
		let index = survivor.lineIndex + 1;
		index < taskBlockEnd(survivor);
		index++
	) {
		const place = places.indexOf(index)
		if (place < 0) result.push(lines[index]!)
		else if (index === last) result.push(...fieldLines.slice(place))
		else result.push(...fieldLines.slice(place, place + 1))
	}
	return result
}

function unreadTimes({ malformedPlans, malformedClocks }: Task) {
	return [...malformedPlans, ...malformedClocks]
}

/** The user's lines under a task merged away, indented as the survivor's. */
function movedUserLines(
	lines: readonly string[],
	task: Task,
	survivor: Task
): string[] {
	const [first] = task.userLines
	const last = task.userLines[task.userLines.length - 1]
	if (first === undefined || last === undefined) return []
	const from = getIndent(lines[task.lineIndex]!)
	const to = getIndent(lines[survivor.lineIndex]!)
	const fields = new Set(fieldLineIndexes(task))
	return lines
		.slice(first, last + 1)
		.filter((_, offset) => !fields.has(first + offset))
		.map((line) =>
			line.startsWith(from) ? to + line.slice(from.length) : line
		)
}

/** The clocks of a union as the note holds them (see settleSeconds). */
function settleUnion(clocks: readonly ClockTimes[]): ClockTimes[] {
	return clocks.map((clock, index) =>
		settleSeconds(
			clock,
			clocks.slice(0, index).map(({ start }) => start)
		)
	)
}

/**
 * The note lines of the survivor: one task's note stays as written; several
 * are joined, the survivor's first, each distinct note once.
 */
function mergedNoteLines(
	lines: readonly string[],
	affected: readonly Task[],
	survivor: Task
): string[] {
	const noted = affected.filter((task) => task.noteFields.length > 0)
	const [first, ...more] = noted
	if (!first) return []
	if (more.length === 0) {
		return first.noteFields.map(({ lineIndex }) => lines[lineIndex]!)
	}
	const ordered = [survivor, ...affected.filter((task) => task !== survivor)]
	const joined = joinNoteTexts(ordered.map((task) => noteFieldText(task)))
	const { lineIndex } = (survivor.noteFields[0] ?? first.noteFields[0])!
	const indent = getIndent(lines[lineIndex]!)
	return (noteTextLines(joined ?? '') ?? []).map((text) =>
		formatNoteLine(text, indent)
	)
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

/**
 * The planned slots left when a note's lines merge into `targetName`:
 * overlapping or touching ones become one, as clocks do. A line neither
 * renamed nor merged (its clocks alone are joined) keeps its plan as written.
 */
export function unionSlots(
	affected: readonly Task[],
	targetName: string
): Interval[] {
	const slots: PlannedSlot[] = affected.flatMap((task) => task.slots)
	const [only, ...more] = affected
	return more.length === 0 && only?.name === targetName
		? slots
		: mergeIntervals(slots.map(({ start, end }) => ({ start, end })))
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
 * The task's lines in the note — each task line with every line under it, in
 * note order — e.g. to show what a rewrite does before and after.
 */
export function extractTaskBlocks(content: string, name: string): string[] {
	const lines = content.split('\n')
	return parseTaskBlocks(lines)
		.filter((task) => task.name === name)
		.flatMap((task) => lines.slice(task.lineIndex, taskBlockEnd(task)))
}

/** What deleting the task leaves of those lines (see linesWithoutTask). */
export function extractLinesLeft(content: string, name: string): string[] {
	const lines = content.split('\n')
	return parseTaskBlocks(lines)
		.filter((task) => task.name === name)
		.flatMap((task) => linesWithoutTask(lines, task))
}

function unchanged(content: string): ConsolidateResult {
	return {
		content,
		changed: false,
		removedTaskLines: 0,
		removedClockLines: 0,
		removedPlanLines: 0,
		combinedGoalLines: 0,
	}
}
