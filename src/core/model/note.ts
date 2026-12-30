import type { Goal } from 'core/model/types/goals'
import type { Clock, ClockKey, ClockTimes, Task } from 'core/model/types/tasks'
import { formatGoalLine, targetOnly } from './goals'
import { settleEnd, settleSeconds } from './clockLine'
import { formatEstimateLine } from './estimate'
import { formatNoteLine } from './noteField'
import {
	DEFAULT_INDENT,
	fieldLineIndexes,
	formatClockLine,
	getIndent,
	goalLineIndexes,
	linesWithoutTask,
	parseTasks,
	taskBlockEnd,
} from './parser'

/** The task a quick interruption records its time in until it is assigned. */
export const INTERRUPTION_TASK = 'Interruption'

export function isRunning(task: Task): boolean {
	return task.clocks.some((clock) => clock.end === null)
}

function getRunningClock(task: Task): Clock | undefined {
	return task.clocks.find((clock) => clock.end === null)
}

/** End of the most recently closed clock, or null when nothing was closed yet. */
export function getLastEnd(task: Pick<Task, 'clocks'>): Date | null {
	let last: Date | null = null
	for (const clock of task.clocks) {
		if (clock.end && (!last || clock.end > last)) last = clock.end
	}
	return last
}

/** End of the most recently closed clock of all these tasks, null without any. */
export function getLastEndOf(tasks: readonly Task[]): Date | null {
	return getLastEnd({ clocks: tasks.flatMap((task) => task.clocks) })
}

/** Start of the earliest clock of all these tasks, null without any. */
export function getFirstStartOf(
	tasks: readonly Pick<Task, 'clocks'>[]
): Date | null {
	const starts = tasks.flatMap(({ clocks }) => clocks.map(({ start }) => start))
	return starts.reduce<Date | null>(
		(first, start) => (first && first <= start ? first : start),
		null
	)
}

/**
 * The task's clocks sorted by start. A running clock is placed by its start
 * like any other: it normally started last, so it stays at the bottom, and
 * the last line stays the latest clock, which migrating the last clock
 * relies on. Equal starts keep their order.
 */
function chronological(clocks: readonly Clock[]): Clock[] {
	return [...clocks].sort((a, b) => a.start.valueOf() - b.start.valueOf())
}

/**
 * Editable representation of a note's lines. Every mutation invalidates the
 * parsed tasks, so callers must re-fetch a task (by name) after each change:
 * line indexes shift when lines are inserted or removed. Edits to a task
 * leave its lines in order: goal lines first, as written, then the
 * estimate, then the note lines, then the clocks by start. The user's own
 * lines under the task, and clock lines that cannot be read, stay where
 * they are.
 *
 * `day` is the day of the note, which its clocks do not repeat. Times are
 * written by the minute (see settleSeconds), so read them back from the note
 * rather than keeping those given.
 */
export class TaskNote {
	private lines: string[]
	private parsed: Task[] | null = null

	constructor(
		content: string,
		private readonly day: Date
	) {
		this.lines = content.split('\n')
	}

	get tasks(): Task[] {
		this.parsed ??= parseTasks(this.lines, this.day)
		return this.parsed
	}

	toString(): string {
		return this.lines.join('\n')
	}

	findTask(name: string): Task | undefined {
		return this.tasks.find((task) => task.name === name)
	}

	/** The clock with exactly these timestamps on a line of the named task. */
	findClock(key: ClockKey): Clock | undefined {
		for (const task of this.tasks) {
			if (task.name !== key.taskName) continue
			const clock = task.clocks.find(
				(c) =>
					c.start.valueOf() === key.start.valueOf() &&
					(c.end?.valueOf() ?? null) === (key.end?.valueOf() ?? null)
			)
			if (clock) return clock
		}
		return undefined
	}

	/**
	 * Rewrite a clock line with new timestamps, keeping its indent. Returns
	 * them as written.
	 */
	setClockTimes(clock: Clock, times: ClockTimes): ClockTimes {
		const owner = this.ownerOfLine(clock.lineIndex)
		// An unchanged start keeps its seconds: they identify the clock.
		const settled =
			times.start.valueOf() === clock.start.valueOf()
				? settleEnd(clock.start, times.end)
				: settleSeconds(times, owner ? this.startsOf(owner.name, clock) : [])
		const indent = getIndent(this.lines[clock.lineIndex]!)
		this.lines[clock.lineIndex] = formatClockLine(settled, this.day, indent)
		this.invalidate()
		if (owner) this.normalizeBlock(owner.lineIndex)
		return settled
	}

	getRunningTasks(): Task[] {
		return this.tasks.filter(isRunning)
	}

	/** Append an open clock line below the task's existing clocks. */
	startClock(task: Task, at: Date): void {
		if (isRunning(task)) {
			throw new Error(`Task "${task.name}" already has a running clock`)
		}
		this.addClock(task, at, null)
	}

	/** Add a clock line to the task, placed among its clocks by its start. */
	addClock(task: Task, start: Date, end: Date | null): void {
		const times = settleSeconds({ start, end }, this.startsOf(task.name))
		this.insertField(task, (indent) => formatClockLine(times, this.day, indent))
	}

	/** Remove one clock line. */
	removeClock(clock: Clock): void {
		this.removeField(clock.lineIndex)
	}

	/** Close the running clock of the task at the given time. */
	stopClock(task: Task, at: Date): void {
		const running = getRunningClock(task)
		if (!running) {
			throw new Error(`Task "${task.name}" has no running clock`)
		}
		this.setClockTimes(running, { start: running.start, end: at })
	}

	setTicked(task: Task, ticked: boolean): void {
		const line = this.lines[task.lineIndex]!
		this.lines[task.lineIndex] = line.replace(
			/- \[[ xX]\]/,
			ticked ? '- [x]' : '- [ ]'
		)
		this.invalidate()
		this.normalizeBlock(task.lineIndex)
	}

	/** Move the last clock of `from` to `to`, among its clocks. */
	moveLastClock(from: Task, to: Task): void {
		const clock = from.clocks[from.clocks.length - 1]
		if (!clock) {
			throw new Error(`Task "${from.name}" has no clock to move`)
		}
		this.removeClock(clock)
		const target = this.tasks.find(
			(task) =>
				task.lineIndex ===
				(clock.lineIndex < to.lineIndex ? to.lineIndex - 1 : to.lineIndex)
		)!
		this.addClock(target, clock.start, clock.end)
	}

	/**
	 * Add an unticked task line after the last task's block (before any
	 * trailing blank lines when the note has no task yet) and return it. The
	 * name must not contain tags; they are passed separately. `goals` are
	 * carried over from an earlier day: their targets only are written.
	 */
	insertTask(name: string, tags: string[], goals: Goal[] = []): Task {
		const last = this.tasks[this.tasks.length - 1]
		let insertAt = last ? taskBlockEnd(last) : this.lines.length
		while (!last && insertAt > 0 && this.lines[insertAt - 1]!.trim() === '') {
			insertAt--
		}
		const suffix = tags.map((tag) => ` ${tag}`).join('')
		this.lines.splice(
			insertAt,
			0,
			`- [ ] ${name}${suffix}`,
			...goals.map((goal) => formatGoalLine(targetOnly(goal), DEFAULT_INDENT))
		)
		this.invalidate()
		const task = this.findTask(name)
		if (!task) throw new Error(`Inserted task "${name}" did not parse back`)
		return task
	}

	/** Add a goal line below the task's other goal lines, indented like them. */
	addGoal(task: Task, goal: Goal): void {
		this.insertField(task, (indent) => formatGoalLine(goal, indent))
	}

	/** Rewrite the goal line at this index, keeping its indent. */
	setGoal(lineIndex: number, goal: Goal): void {
		const owner = this.ownerOfLine(lineIndex)
		this.lines[lineIndex] = formatGoalLine(
			goal,
			getIndent(this.lines[lineIndex]!)
		)
		this.invalidate()
		if (owner) this.normalizeBlock(owner.lineIndex)
	}

	/** Remove the goal line at this index. */
	removeGoal(lineIndex: number): void {
		this.removeField(lineIndex)
	}

	/** Give the task this note, one `note:` line each, or none with null. */
	setNote(task: Task, text: readonly string[] | null): void {
		const indent = this.fieldIndent(task)
		const old = new Set(task.noteFields.map((field) => field.lineIndex))
		const insertAt = task.noteFields[0]?.lineIndex ?? this.afterLastField(task)
		const written = (text ?? []).map((line) => formatNoteLine(line, indent))
		this.lines = [
			...this.lines.slice(0, insertAt),
			...written,
			...this.lines.filter((_, index) => index >= insertAt && !old.has(index)),
		]
		this.invalidate()
		this.normalizeBlock(task.lineIndex)
	}

	/**
	 * Give this task line one `estimate:` line of these minutes, in place of
	 * the ones it has, readable or not; none with null.
	 */
	setEstimate(task: Task, minutes: number | null): void {
		const indent = this.fieldIndent(task)
		const old = new Set(task.estimates.map((line) => line.lineIndex))
		const insertAt = task.estimates[0]?.lineIndex ?? this.afterLastField(task)
		this.lines = [
			...this.lines.slice(0, insertAt),
			...(minutes === null ? [] : [formatEstimateLine(minutes, indent)]),
			...this.lines.filter((_, index) => index >= insertAt && !old.has(index)),
		]
		this.invalidate()
		this.normalizeBlock(task.lineIndex)
	}

	/**
	 * Give the named task this estimate on its first line, taking it off its
	 * other lines, so the note holds it once; none with null.
	 */
	setTaskEstimate(name: string, minutes: number | null): void {
		for (;;) {
			const others = this.tasks
				.filter((task) => task.name === name)
				.slice(1)
				.filter((task) => task.estimates.length > 0)
			const last = others[others.length - 1]
			if (!last) break
			this.setEstimate(last, null)
		}
		const first = this.findTask(name)
		if (first) this.setEstimate(first, minutes)
	}

	/**
	 * Remove the task line and the plugin's lines under it. When the user
	 * wrote under it, their lines stay, under a plain bullet.
	 */
	removeTask(task: Task): void {
		this.lines.splice(
			task.lineIndex,
			taskBlockEnd(task) - task.lineIndex,
			...linesWithoutTask(this.lines, task)
		)
		this.invalidate()
	}

	/**
	 * Move the task line and every line under it right before or after the
	 * block of `other`. Lines between tasks (text, subtasks) stay put.
	 */
	moveTask(task: Task, other: Task, side: 'before' | 'after'): void {
		if (task.name === other.name) return
		const target = side === 'before' ? other.lineIndex : taskBlockEnd(other)
		const block = this.lines.splice(
			task.lineIndex,
			taskBlockEnd(task) - task.lineIndex
		)
		const insertAt = target > task.lineIndex ? target - block.length : target
		this.lines.splice(insertAt, 0, ...block)
		this.invalidate()
	}

	/** Add one of the plugin's lines to the task, then put them in order. */
	private insertField(task: Task, format: (indent: string) => string): void {
		const line = format(this.fieldIndent(task))
		this.lines.splice(this.afterLastField(task), 0, line)
		this.invalidate()
		this.normalizeBlock(task.lineIndex)
	}

	/**
	 * Below the plugin's lines, else right below the task line: after one of
	 * the user's sub-bullets, a line would read as part of it.
	 */
	private afterLastField(task: Task): number {
		return (fieldLineIndexes(task).pop() ?? task.lineIndex) + 1
	}

	private fieldIndent(task: Task): string {
		const [sibling] = fieldLineIndexes(task)
		return sibling === undefined
			? DEFAULT_INDENT
			: getIndent(this.lines[sibling]!)
	}

	private removeField(lineIndex: number): void {
		const owner = this.ownerOfLine(lineIndex)
		this.lines.splice(lineIndex, 1)
		this.invalidate()
		if (owner) this.normalizeBlock(owner.lineIndex)
	}

	/** Starts of the named task's clocks in the note, except one's. */
	private startsOf(name: string, except?: Clock): Date[] {
		return this.tasks
			.filter((task) => task.name === name)
			.flatMap((task) => task.clocks)
			.filter((clock) => clock.lineIndex !== except?.lineIndex)
			.map((clock) => clock.start)
	}

	/**
	 * Put the plugin's lines under the task on this line in order, in the
	 * places they hold: goal lines first, in the order written (a hand-written
	 * one below the clocks moves up), then the estimate, then the note lines,
	 * then the clocks by start.
	 */
	private normalizeBlock(taskLineIndex: number): void {
		const task = this.tasks.find((t) => t.lineIndex === taskLineIndex)
		if (!task) return
		const ordered = [
			...goalLineIndexes(task),
			...task.estimates.map((line) => line.lineIndex),
			...task.noteFields.map((field) => field.lineIndex),
			...chronological(task.clocks).map((clock) => clock.lineIndex),
		]
		const places = [...ordered].sort((a, b) => a - b)
		if (ordered.every((index, place) => index === places[place])) return
		const texts = ordered.map((index) => this.lines[index]!)
		places.forEach((place, index) => {
			this.lines[place] = texts[index]!
		})
		this.invalidate()
	}

	private ownerOfLine(lineIndex: number): Task | undefined {
		return this.tasks.find((task) => fieldLineIndexes(task).includes(lineIndex))
	}

	private invalidate() {
		this.parsed = null
	}
}
