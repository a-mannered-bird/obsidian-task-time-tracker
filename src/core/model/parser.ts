import type {
	ClockTimes,
	Interval,
	Task,
	TaskBlock,
} from 'core/model/types/tasks'
import {
	CLOCK_KEY,
	formatClock,
	parseClock,
	parsePlan,
	PLAN_KEY,
} from './clockLine'
import { GOAL_KEY, parseGoal } from './goals'
import { NOTE_KEY } from './noteField'

const TASK_LINE = /^(\s*)- \[([ xX])\] (.*)$/
/** One of the plugin's lines: indented, without a bullet, its word first. */
const FIELD_LINE = new RegExp(
	String.raw`^\s+(${CLOCK_KEY}|${PLAN_KEY}|${GOAL_KEY}|${NOTE_KEY}):(.*)$`,
	'i'
)
/** A tag token anywhere in a line (global: reset lastIndex or use match). */
export const TAG = /#[\p{L}\p{N}_/-]+/gu

export const DEFAULT_INDENT = '      '

/** Label of a task line: no checkbox, no tags, collapsed whitespace. */
export function getTaskLabel(line: string): string {
	const match = TASK_LINE.exec(line)
	const text = match ? match[3]! : line
	return text.replace(TAG, '').replace(/\s+/g, ' ').trim()
}

function getTaskTags(line: string): string[] {
	return line.match(TAG) ?? []
}

/**
 * Free text typed by the user, split like a task line would parse: the label
 * without tags, and the tags found anywhere in the text.
 */
export function parseTaskInput(text: string): { name: string; tags: string[] } {
	return { name: getTaskLabel(text), tags: getTaskTags(text) }
}

/**
 * Every task of a note with the lines under it, up to the next task or the
 * first line not indented. The plugin's lines (`clock:`, `plan:`, `goal:`,
 * `note:`) belong to the task above them, in any order; one that cannot be
 * read is kept as such. Any other line, blank ones included, is the user's and is
 * skipped; those deeper than the task line are recorded as under it. Line
 * indexes are kept so the model can be written back by the note editor.
 */
export function parseTaskBlocks(lines: readonly string[]): TaskBlock[] {
	const blocks: TaskBlock[] = []
	let current: TaskBlock | null = null
	let taskIndent = 0

	lines.forEach((line, lineIndex) => {
		const taskMatch = TASK_LINE.exec(line)
		if (taskMatch) {
			current = {
				name: getTaskLabel(line),
				tags: getTaskTags(line),
				ticked: taskMatch[2] !== ' ',
				lineIndex,
				goals: [],
				malformedGoals: [],
				noteFields: [],
				planLines: [],
				clockLines: [],
				userLines: [],
			}
			taskIndent = indentWidth(line)
			blocks.push(current)
			return
		}
		if (!current || line.trim() === '') return
		if (indentWidth(line) === 0) {
			current = null
			return
		}
		const field = FIELD_LINE.exec(line)
		if (field) addField(current, lineIndex, field[1]!, field[2]!)
		else if (indentWidth(line) > taskIndent) current.userLines.push(lineIndex)
	})

	return blocks
}

function addField(
	block: TaskBlock,
	lineIndex: number,
	key: string,
	written: string
): void {
	const text = written.trim()
	switch (key.toLowerCase()) {
		case CLOCK_KEY:
			block.clockLines.push({ lineIndex, text })
			return
		case PLAN_KEY:
			block.planLines.push({ lineIndex, text })
			return
		case NOTE_KEY:
			// Only the space after the colon is the syntax's: a note may hold
			// indented text.
			block.noteFields.push({
				lineIndex,
				text: written.replace(/^\s/, '').trimEnd(),
			})
			return
		default: {
			const parsed = parseGoal(text)
			if ('goal' in parsed) block.goals.push({ ...parsed.goal, lineIndex })
			else {
				block.malformedGoals.push({ lineIndex, text, problem: parsed.problem })
			}
		}
	}
}

/**
 * Parse every task of the note of `noteDay`, the day of the clocks and
 * planned slots that name none (see parseTaskBlocks and parseClock).
 */
export function parseTasks(lines: readonly string[], noteDay: Date): Task[] {
	return parseTaskBlocks(lines).map(({ planLines, clockLines, ...block }) => {
		const task: Task = {
			...block,
			slots: [],
			malformedPlans: [],
			clocks: [],
			malformedClocks: [],
		}
		for (const { lineIndex, text } of planLines) {
			const slot = parsePlan(text, noteDay)
			if ('problem' in slot) {
				task.malformedPlans.push({ lineIndex, text, ...slot })
			} else {
				task.slots.push({ ...slot, lineIndex })
			}
		}
		for (const { lineIndex, text } of clockLines) {
			const clock = parseClock(text, noteDay)
			if ('problem' in clock) {
				task.malformedClocks.push({ lineIndex, text, ...clock })
			} else {
				task.clocks.push({ ...clock, lineIndex })
			}
		}
		return task
	})
}

/** What tells the lines under a task apart, clocks and slots read or not. */
type AnyTask = TaskBlock | Task

/** Line indexes of the plugin's lines under the task, in order. */
export function fieldLineIndexes(task: AnyTask): number[] {
	const times =
		'clockLines' in task
			? [...task.planLines, ...task.clockLines]
			: [
					...task.slots,
					...task.malformedPlans,
					...task.clocks,
					...task.malformedClocks,
				]
	return [...task.goals, ...task.malformedGoals, ...task.noteFields, ...times]
		.map(({ lineIndex }) => lineIndex)
		.sort((a, b) => a - b)
}

/** Index of the first line after the task line and every line under it. */
export function taskBlockEnd(task: AnyTask): number {
	return (
		Math.max(task.lineIndex, ...fieldLineIndexes(task), ...task.userLines) + 1
	)
}

/** Line indexes of the task's goal lines, malformed ones included, in order. */
export function goalLineIndexes(
	task: Pick<TaskBlock, 'goals' | 'malformedGoals'>
): number[] {
	return [...task.goals, ...task.malformedGoals]
		.map((goal) => goal.lineIndex)
		.sort((a, b) => a - b)
}

/**
 * What is left of a task's lines once the task is deleted: nothing, unless
 * the user wrote under it. Their lines then stay, under the task line turned
 * into a plain bullet.
 */
export function linesWithoutTask(
	lines: readonly string[],
	task: AnyTask
): string[] {
	if (task.userLines.length === 0) return []
	const fields = new Set(fieldLineIndexes(task))
	const kept = lines.filter(
		(_, index) =>
			index > task.lineIndex && index < taskBlockEnd(task) && !fields.has(index)
	)
	return [lines[task.lineIndex]!.replace(/- \[[ xX]\] /, '- '), ...kept]
}

export function formatClockLine(
	clock: ClockTimes,
	noteDay: Date,
	indent = DEFAULT_INDENT
): string {
	return `${indent}${CLOCK_KEY}: ${formatClock(clock, noteDay)}`
}

export function formatPlanLine(
	slot: Interval,
	noteDay: Date,
	indent = DEFAULT_INDENT
): string {
	return `${indent}${PLAN_KEY}: ${formatClock(slot, noteDay)}`
}

export function getIndent(line: string): string {
	return /^\s*/.exec(line)?.[0] ?? ''
}

/** Columns before the line's text, a tab counting as four as in Obsidian. */
function indentWidth(line: string): number {
	return getIndent(line).replace(/\t/g, '    ').length
}
