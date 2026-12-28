import type { Goal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import type { CompletionPlan } from './complete'
import { startOfDay } from 'core/notes/dailyNotes'
import {
	getLastEnd,
	INTERRUPTION_TASK,
	isRunning,
	TaskNote,
} from 'core/model/note'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import {
	fieldLineIndexes,
	linesWithoutTask,
	parseTaskBlocks,
	taskBlockEnd,
} from 'core/model/parser'
import {
	addMinutes,
	formatHoursMinutes,
	getMinutesBetween,
} from 'core/model/time'
import { formatTimeOfDay } from './timeline'
import { getLastEndedTasks } from './toggle'

/** The tracker tab's sections, each in the note's order. */
export type TrackerLayout = {
	running: Task[]
	/** Clocks left running from a day that is over (`isLeftRunning`). */
	ongoing: Task[]
	open: Task[]
	done: Task[]
}

/**
 * The interruption task is listed only while it runs: it is not something
 * the user plans or finishes, and the interruption button stands for it.
 * A clock left running from a day that is over is listed apart as ongoing,
 * to be stopped at a time of day: "now" means nothing for it.
 */
export function trackerLayout(
	tasks: Task[],
	past = false,
	noteDay: Date | null = null
): TrackerLayout {
	const live = tasks.filter(isRunning)
	const ongoing = live.filter((task) => {
		const since = task.clocks.find((clock) => clock.end === null)?.start
		return since !== undefined && isLeftRunning(since, noteDay, past)
	})
	const running = live.filter((task) => !ongoing.includes(task))
	const idle = tasks.filter(
		(task) => !live.includes(task) && task.name !== INTERRUPTION_TASK
	)
	return {
		running,
		ongoing,
		open: idle.filter((task) => !task.ticked),
		done: idle.filter((task) => task.ticked),
	}
}

/**
 * Whether a running clock belongs to a day that is over: every clock of a
 * past note, or one that started before its note's day. A clock of the
 * latest note started on that note's day keeps running past midnight.
 */
export function isLeftRunning(
	clockStart: Date,
	noteDay: Date | null,
	past: boolean
): boolean {
	if (past) return true
	return noteDay !== null && clockStart < startOfDay(noteDay)
}

/**
 * The first task line repeating the name of a line above it, or null.
 * Names identify tasks, so the tracker cannot list a note holding one
 * twice: every action on that name would hit the first line only.
 */
export function findDuplicateTask(tasks: Task[]): Task | null {
	const seen = new Set<string>()
	for (const task of tasks) {
		if (seen.has(task.name)) return task
		seen.add(task.name)
	}
	return null
}

export function describeDuplicateTask(name: string): string {
	return `${NOTICE_ICON.warning} ${noticeTask(name)} is listed twice in this note, so the tracker cannot show it. Merge the two lines or rename one.`
}

/** What a move of the task in the tracker did, as the history names it. */
export function describeTaskMove(name: string, move: TaskMove): string {
	const where =
		typeof move === 'object'
			? `${move.side} ${noticeTask(move.next)}`
			: move === 'top' || move === 'bottom'
				? `to the ${move}`
				: move
	return `${NOTICE_ICON.move} Moved ${noticeTask(name)} ${where}.`
}

export function describeTicked(name: string, ticked: boolean): string {
	return ticked
		? `${NOTICE_ICON.done} Ticked ${noticeTask(name)}.`
		: `${NOTICE_ICON.edit} Unticked ${noticeTask(name)}.`
}

export function describeTagsChanged(name: string): string {
	return `${NOTICE_ICON.edit} Changed the tags of ${noticeTask(name)}.`
}

export function describeTaskPlanned(name: string): string {
	return `${NOTICE_ICON.add} Planned ${noticeTask(name)}.`
}

/** The way of starting the bar offers next to Start or Switch. */
export type SecondaryStart = 'alongside' | 'fromLastEnd'

/**
 * How a task is started from the bar or a row: starting stops what runs, so
 * the button reads Switch then. The other way of starting needs something
 * to lean on: running alongside needs a running task, starting from the
 * last task end (`lastEnd`) needs a clock that ended and nothing running,
 * since a running clock has not ended.
 */
export type StartActions = {
	primary: 'start' | 'switch'
	secondary: SecondaryStart | null
}

export function startActions(
	running: Task[],
	lastEnd: Date | null
): StartActions {
	if (running.length > 0) return { primary: 'switch', secondary: 'alongside' }
	return {
		primary: 'start',
		secondary: lastEnd === null ? null : 'fromLastEnd',
	}
}

/**
 * Why the day buttons cannot be used yet, or null when they can: an
 * interruption needs something running to interrupt, and ending the day
 * needs a day that started, even without a task. A past day can always
 * end: its end defaults without a start.
 */
export type DayButtons = { interruption: string | null; endDay: string | null }

export function dayButtons(
	tasks: Task[],
	dayStart: Date | null,
	past = false
): DayButtons {
	return {
		interruption: tasks.some(isRunning)
			? null
			: 'Nothing to interrupt: start a task first',
		endDay:
			dayStart || past ? null : 'The day has not started: set its start first',
	}
}

/**
 * What the bar's pressed buttons set: tasks picked from the bar then start
 * with the primary action or the secondary one, or are only added to the
 * plan. The way of starting outlives planning and the moments it is not
 * offered (alongside while nothing runs, from the last end while something
 * does), so it comes back once it is offered again.
 *
 * Holding Alt swaps the primary and the secondary way of starting
 * (`held`); clicking the field meanwhile keeps the swap until the field
 * loses the focus (`kept`).
 */
export type BarFlip = 'off' | 'held' | 'kept'

export type BarMode = {
	start: 'primary' | SecondaryStart
	planning: boolean
	flip: BarFlip
}

/** What the settings remember of the mode: a swap ends with its key. */
export type BarChoice = Omit<BarMode, 'flip'>

export const DEFAULT_BAR_CHOICE: BarChoice = {
	start: 'primary',
	planning: false,
}

export const INITIAL_BAR_MODE: BarMode = { ...DEFAULT_BAR_CHOICE, flip: 'off' }

function isBarStart(value: unknown): value is BarChoice['start'] {
	return value === 'primary' || value === 'alongside' || value === 'fromLastEnd'
}

/** The choice saved in the settings, each bad part back to its default. */
export function readBarChoice(saved: unknown): BarChoice {
	if (typeof saved !== 'object' || saved === null) return DEFAULT_BAR_CHOICE
	return {
		start:
			'start' in saved && isBarStart(saved.start)
				? saved.start
				: DEFAULT_BAR_CHOICE.start,
		planning: 'planning' in saved && saved.planning === true,
	}
}

export type BarButton = 'primary' | SecondaryStart | 'plan'

/**
 * The mode after pressing a bar button. Start or Switch, pressed while the
 * way of starting chosen before is not offered, is all there is to choose
 * from: it keeps that choice for later. A pressed button says the way of
 * starting outright, so it ends any swap.
 */
export function pressBarButton(
	mode: BarMode,
	button: BarButton,
	actions: StartActions
): BarMode {
	switch (button) {
		case 'plan':
			return { ...mode, planning: true, flip: 'off' }
		case 'primary':
			return {
				start: mode.start === actions.secondary ? 'primary' : mode.start,
				planning: false,
				flip: 'off',
			}
		default:
			return { start: button, planning: false, flip: 'off' }
	}
}

/**
 * The mode once Alt goes down or up. The swap needs a secondary way of
 * starting and no planning; a kept swap outlives the key.
 */
export function holdAlt(
	mode: BarMode,
	down: boolean,
	actions: StartActions
): BarMode {
	if (
		down &&
		mode.flip === 'off' &&
		!mode.planning &&
		actions.secondary !== null
	) {
		return { ...mode, flip: 'held' }
	}
	if (!down && mode.flip === 'held') return { ...mode, flip: 'off' }
	return mode
}

/** The mode once the field is clicked: a held swap is kept. */
export function keepFlip(mode: BarMode): BarMode {
	return mode.flip === 'held' ? { ...mode, flip: 'kept' } : mode
}

/** The mode once the field loses the focus: a kept swap ends. */
export function releaseFlip(mode: BarMode): BarMode {
	return mode.flip === 'kept' ? { ...mode, flip: 'off' } : mode
}

/** What picking a task from the bar does. */
export type BarAction = 'start' | 'switch' | SecondaryStart | 'plan'

/**
 * How a planned or done row's buttons start it: as the bar's way of
 * starting says, so one pressed button there sets both, planning included
 * (the rows' tasks are planned already).
 */
export type RowStart = Exclude<BarAction, 'plan'>

export function rowStart(mode: BarMode, actions: StartActions): RowStart {
	const { secondary } = actions
	if (secondary === null) return actions.primary
	const chosen = mode.start === secondary
	const swapped = mode.flip !== 'off'
	return chosen !== swapped ? secondary : actions.primary
}

/** The bar's mode in effect: a secondary way of starting only while offered. */
export function barAction(mode: BarMode, actions: StartActions): BarAction {
	return mode.planning ? 'plan' : rowStart(mode, actions)
}

/** Lucide icon of a start button, in the bar and on the rows. */
export function startIcon(start: RowStart): string {
	switch (start) {
		case 'switch':
			return 'fast-forward'
		case 'alongside':
			return 'plus'
		case 'fromLastEnd':
			return 'step-forward'
		default:
			return 'play'
	}
}

/**
 * The tasks a running interruption paused, which ending it restarts: the
 * ones stopped last, as the engine resumes them. Empty when no interruption
 * runs.
 */
export function pausedByInterruption(tasks: Task[]): Task[] {
	const interruption = tasks.find(
		(task) => task.name === INTERRUPTION_TASK && isRunning(task)
	)
	return interruption ? getLastEndedTasks(tasks) : []
}

/** What the ⋯ menu of a row offers, in menu order. */
export type RowAction =
	| 'switch-to'
	| 'start-alongside'
	| 'start-now'
	| 'stop-from-last-end'
	| 'change-start'
	| 'migrate-clock'
	| 'start-from-last-end'
	| 'move-up'
	| 'move-down'
	| 'move-to-bottom'
	| 'move-to-top'
	| 'add-note'
	| 'edit-note'
	| 'show-task'
	| 'show-in-manager'
	| 'delete-clock'
	| 'delete-task'

/**
 * The menu of a row of the note's `tasks`, whose buttons start it with
 * `start`, or null on a past day, where clocks are only set afterwards:
 * nothing starts, stops or migrates there. The menu offers the ways of
 * starting the row buttons do not. Stopping at the last task end is
 * offered only when that end is after the running clock started; moves
 * only within the row's section (plan or Done), where they can be seen.
 */
export function rowActions(
	task: Task,
	tasks: Task[],
	start: RowStart | null
): RowAction[] {
	const lastEnd = lastTaskEnd(tasks)
	const running = task.clocks.find((clock) => clock.end === null)
	if (running && start !== null) {
		return [
			...when(
				lastEnd !== null && lastEnd > running.start,
				'stop-from-last-end'
			),
			'change-start',
			'migrate-clock',
			noteAction(task),
			'show-task',
			'show-in-manager',
			'delete-clock',
			'delete-task',
		]
	}
	const section = sectionOf(trackerLayout(tasks), task.name)
	const index = section.findIndex((other) => other.name === task.name)
	const notFirst = index > 0
	const notLast = index >= 0 && index < section.length - 1
	const live = start !== null
	return [
		...when(start === 'alongside', 'switch-to'),
		...when(start === 'switch', 'start-alongside'),
		...when(start === 'fromLastEnd', 'start-now'),
		...when(
			live && start !== 'fromLastEnd' && lastEnd !== null,
			'start-from-last-end'
		),
		...when(notFirst, 'move-up'),
		...when(notLast, 'move-down'),
		...when(notLast, 'move-to-bottom'),
		...when(notFirst, 'move-to-top'),
		noteAction(task),
		'show-task',
		'show-in-manager',
		'delete-task',
	]
}

function noteAction(task: Task): RowAction {
	return task.noteFields.length > 0 ? 'edit-note' : 'add-note'
}

function when(condition: boolean, action: RowAction): RowAction[] {
	return condition ? [action] : []
}

/**
 * When the last stopped task ended, where "from last task end" starts or
 * stops a clock (the engine's `fromLastTask`); null when none ended yet.
 */
export function lastTaskEnd(tasks: Task[]): Date | null {
	const last = getLastEndedTasks(tasks)[0]
	return last ? getLastEnd(last) : null
}

/** How long a running clock has run; `-15m` while it waits for a start set later. */
export function describeElapsed(start: Date, now: Date): string {
	const minutes = getMinutesBetween(start, now)
	return minutes < 0
		? `-${formatHoursMinutes(-minutes)}`
		: formatHoursMinutes(minutes)
}

/** `Started 09:30`, or `Will start at 14:00` for a clock set later. */
export function describeClockStart(start: Date, now: Date): string {
	const time = formatTimeOfDay(start)
	return start > now ? `Will start at ${time}` : `Started ${time}`
}

export type TaskMove =
	| 'up'
	| 'down'
	| 'top'
	| 'bottom'
	/** Next to another task of the same section, where a drag dropped it. */
	| { next: string; side: 'before' | 'after' }

/**
 * The note with the task's block moved among the tasks of its section in
 * the tracker (plan or Done), so a move is always visible there; null when
 * the task is gone, unchanged when it cannot move that way.
 */
export function moveTaskLine(
	content: string,
	day: Date,
	name: string,
	move: TaskMove
): string | null {
	const note = new TaskNote(content, day)
	const task = note.findTask(name)
	if (!task) return null
	const section = sectionOf(trackerLayout(note.tasks), name)
	const index = section.findIndex((other) => other.name === name)
	if (index < 0) return content
	const { target, side } = moveTarget(section, index, move)
	if (!target) return content
	note.moveTask(task, target, side)
	return note.toString()
}

function moveTarget(
	section: Task[],
	index: number,
	move: TaskMove
): { target: Task | undefined; side: 'before' | 'after' } {
	switch (move) {
		case 'up':
			return { target: section[index - 1], side: 'before' }
		case 'down':
			return { target: section[index + 1], side: 'after' }
		case 'top':
			return { target: section[0], side: 'before' }
		case 'bottom':
			return { target: section[section.length - 1], side: 'after' }
		default:
			return {
				target: section.find((other) => other.name === move.next),
				side: move.side,
			}
	}
}

/**
 * Where a row dragged over a list lands: the number of rows whose middle is
 * above the pointer, from 0 (above the first row) to the row count.
 */
export function dropSlot(rowMiddles: number[], pointerY: number): number {
	return rowMiddles.filter((middle) => middle < pointerY).length
}

/**
 * The move that drops `dragged` into `slot` of the list of `names` (as given
 * by `dropSlot`); null when it would land where it already is.
 */
export function dropMove(
	names: string[],
	dragged: string,
	slot: number
): TaskMove | null {
	const index = names.indexOf(dragged)
	if (index < 0 || slot === index || slot === index + 1) return null
	const before = names[slot]
	if (before !== undefined) return { next: before, side: 'before' }
	const last = names[names.length - 1]
	return last === undefined ? null : { next: last, side: 'after' }
}

function sectionOf(layout: TrackerLayout, name: string): Task[] {
	return (
		[layout.open, layout.done].find((section) =>
			section.some((task) => task.name === name)
		) ?? []
	)
}

/**
 * What to confirm before `removeTaskLine`: the task's lines, and those left
 * of them. Null when no clock, goal, estimate or note would be lost.
 */
export function taskRemovalToConfirm(
	content: string,
	name: string
): { message: string; before: string[]; after: string[] } | null {
	const lines = content.split('\n')
	const task = parseTaskBlocks(lines).find((block) => block.name === name)
	if (!task || fieldLineIndexes(task).length === 0) return null
	return {
		message: `"${name}" and what you recorded under it are removed from this note. Other notes keep theirs.`,
		before: lines.slice(task.lineIndex, taskBlockEnd(task)),
		after: linesWithoutTask(lines, task),
	}
}

/** The note without the task (see TaskNote.removeTask); null when gone. */
export function removeTaskLine(
	content: string,
	day: Date,
	name: string
): string | null {
	const note = new TaskNote(content, day)
	const task = note.findTask(name)
	if (!task) return null
	note.removeTask(task)
	return note.toString()
}

/**
 * The note with a new unticked task line, with the targets of `goals`, or
 * unchanged when it has one.
 */
export function addTaskLine(
	content: string,
	day: Date,
	name: string,
	tags: string[],
	goals: Goal[] = []
): string {
	const note = new TaskNote(content, day)
	if (note.findTask(name)) return content
	note.insertTask(name, tags, goals)
	return note.toString()
}

/** What End day is about to do, for its confirmation. */
export function describeCompletion(plan: CompletionPlan): string[] {
	const lines: string[] = []
	if (plan.toClose.length > 0) {
		lines.push(`${count(plan.toClose.length, 'running clock')} will be closed.`)
	}
	if (plan.toTick.length > 0) {
		lines.push(`${count(plan.toTick.length, 'task')} will be ticked.`)
	}
	if (plan.toRemove.length > 0) {
		lines.push('These tasks were never clocked and will be deleted:')
	}
	return lines
}

function count(n: number, noun: string): string {
	return `${n} ${noun}${n === 1 ? '' : 's'}`
}

/**
 * Where "Stop at…" opens for a clock left running (`isLeftRunning`), where
 * only a time of day means anything: the note's end of day when it falls
 * after the clock's start, else 30 minutes after it.
 */
export function staleStopDefault(clockStart: Date, dayEnd: Date | null): Date {
	return dayEnd && dayEnd > clockStart ? dayEnd : addMinutes(clockStart, 30)
}
