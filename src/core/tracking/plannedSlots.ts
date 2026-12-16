import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { isRunning, TaskNote } from 'core/model/note'
import { getMinutesBetween } from 'core/model/time'
import type { ClockKey, Interval, SlotKey, Task } from 'core/model/types/tasks'
import { addDays, isSameDay, startOfDay } from 'core/notes/dailyNotes'
import {
	formatRange,
	formatTimeOfDay,
	sameTimes,
	type ClockTarget,
	type TimelineBlock,
} from './timeline'

/** Apart from the clocks' ids, which the same note's blocks also carry. */
export function slotBlockId(taskName: string, start: Date): string {
	return `plan|${taskName}|${start.valueOf()}`
}

/** Every planned slot of the note as a block, in start order. */
export function slotBlocks(tasks: Task[]): TimelineBlock[] {
	const seen = new Map<string, number>()
	return tasks
		.flatMap((task) =>
			task.slots.map(({ start, end, lineIndex }): TimelineBlock => {
				const base = slotBlockId(task.name, start)
				const count = seen.get(base) ?? 0
				seen.set(base, count + 1)
				return {
					id: count ? `${base}#${count}` : base,
					key: { taskName: task.name, start, end },
					tags: task.tags,
					lineIndex,
					start,
					end,
					running: false,
				}
			})
		)
		.sort((a, b) => a.start.valueOf() - b.start.valueOf())
}

/** A block's key as a slot's, whose end is always known. */
export function isSlotKey(key: ClockKey): key is SlotKey {
	return key.end !== null
}

// ----- editing -----

/** The note with one planned slot moved or resized; null when it is gone. */
export function retimeSlot(
	content: string,
	day: Date,
	key: SlotKey,
	times: Interval
): string | null {
	const note = new TaskNote(content, day)
	const slot = note.findSlot(key)
	if (!slot) return null
	note.setSlotTimes(slot, times)
	return note.toString()
}

/**
 * The note with a planned slot for the task, placed among its slots in time
 * order; the task line is added after the last task when missing.
 */
export function addSlot(
	content: string,
	day: Date,
	target: ClockTarget,
	times: Interval
): string {
	const note = new TaskNote(content, day)
	planOn(note, target, times)
	return note.toString()
}

/** The note without the slot, its task line kept; null when it is gone. */
export function removeSlot(
	content: string,
	day: Date,
	key: SlotKey
): string | null {
	const note = new TaskNote(content, day)
	const slot = note.findSlot(key)
	if (!slot) return null
	note.removeSlot(slot)
	return note.toString()
}

/**
 * The note with the slot moved to another task (added to the note when
 * missing), its times kept. Null when the slot is gone, or already that
 * task's.
 */
export function moveSlot(
	content: string,
	day: Date,
	key: SlotKey,
	target: ClockTarget
): string | null {
	if (target.name === key.taskName) return null
	const note = new TaskNote(content, day)
	const slot = note.findSlot(key)
	if (!slot) return null
	note.removeSlot(slot)
	planOn(note, target, slot)
	return note.toString()
}

/** The note with the slot cut in two at `at`; null when it is gone. */
export function splitSlot(
	content: string,
	day: Date,
	key: SlotKey,
	at: Date
): string | null {
	const note = new TaskNote(content, day)
	const slot = note.findSlot(key)
	if (!slot) return null
	note.setSlotTimes(slot, { start: slot.start, end: at })
	planOn(note, { name: key.taskName, tags: [] }, { start: at, end: slot.end })
	return note.toString()
}

/** Give the task a slot, adding its line to the note when missing. */
export function planOn(
	note: TaskNote,
	target: ClockTarget,
	times: Interval
): void {
	const task =
		note.findTask(target.name) ??
		note.insertTask(target.name, target.tags, target.goals)
	note.addSlot(task, times)
}

/** Where the first slot of a later day starts when nothing says otherwise. */
const DAY_START_HOUR = 9
const FIVE_MINUTES = 5 * 60 * 1000

/**
 * The start the prompt of a slot's time opens on: after the last slot of
 * the day, and never before now, on five minutes. On a later day without a
 * slot, its start of day or 09:00.
 */
export function defaultSlotStart(
	tasks: Task[],
	day: Date,
	dayStart: Date | null,
	now: Date
): Date {
	const earliest = earliestSlotStart(day, dayStart, now)
	const ends = tasks.flatMap((task) => task.slots.map((slot) => slot.end))
	const latest = Math.max(...[earliest, ...ends].map((date) => date.valueOf()))
	const at = onFiveMinutes(new Date(latest))
	// Past midnight, the time of day would mean this day's early hours.
	return isSameDay(at, day) ? at : earliest
}

/**
 * From when a day can still be planned: now, past midnight too while the day
 * goes on, or a later day's opening.
 */
export function earliestSlotStart(
	day: Date,
	dayStart: Date | null,
	now: Date
): Date {
	return now >= startOfDay(day) ? now : dayOpening(day, dayStart)
}

/**
 * What a typed time of a slot has to come after, one before it being the
 * night after: past midnight in a day that goes on, its opening. Null while
 * any time of the day can be meant.
 */
export function typedSlotFloor(
	day: Date,
	dayStart: Date | null,
	now: Date
): Date | null {
	return now >= addDays(startOfDay(day), 1) ? dayOpening(day, dayStart) : null
}

/** The day's start, else 09:00. */
export function dayOpening(day: Date, dayStart: Date | null): Date {
	if (dayStart) return dayStart
	const opening = new Date(day)
	opening.setHours(DAY_START_HOUR, 0, 0, 0)
	return opening
}

/** The time itself when on five minutes, else the next one that is. */
export function onFiveMinutes(date: Date): Date {
	return new Date(Math.ceil(date.valueOf() / FIVE_MINUTES) * FIVE_MINUTES)
}

/** From this length on, a slot is cut on a multiple of five minutes. */
const ROUND_SPLIT_MINUTES = 20

/** Where Split slot cuts: the middle; null when there is no room to cut. */
export function splitTime({ start, end }: Interval): Date | null {
	const minutes = getMinutesBetween(start, end)
	if (minutes < 2) return null
	const step = minutes < ROUND_SPLIT_MINUTES ? 1 : 5
	const at = new Date(start)
	const middle = start.getMinutes() + minutes / 2
	at.setMinutes(Math.floor(middle / step) * step, 0, 0)
	return at
}

// ----- menu -----

/** What the menu of a planned slot offers for its line. */
export type SlotAction =
	| 'start'
	| 'split'
	| 'duplicate'
	| 'move'
	| 'delete'
	| 'open'

/**
 * Start now is offered on the day being tracked (`live`), while the task
 * does not run already.
 */
export function slotActions(
	block: TimelineBlock,
	tasks: Task[],
	live: boolean
): SlotAction[] {
	const running = tasks.some(
		(task) => task.name === block.key.taskName && isRunning(task)
	)
	const actions: SlotAction[] = []
	if (live && !running) actions.push('start')
	if (splitTime(block)) actions.push('split')
	actions.push('duplicate', 'move', 'delete', 'open')
	return actions
}

// ----- notices -----

/** `➕ Planned "Report" 09:00–10:30`, shown with the undo button. */
export function describeSlotAdded(name: string, times: Interval): string {
	return `${NOTICE_ICON.add} Planned ${noticeTask(name)} ${formatRange(times)}`
}

/** `✏️ Planned "Report" 09:00–10:30 → 09:15–10:45`. */
export function describeSlotEdit(key: SlotKey, times: Interval): string {
	return `${NOTICE_ICON.edit} Planned ${noticeTask(key.taskName)} ${formatRange(key)} → ${formatRange(times)}`
}

/** `🗑️ Deleted the planned slot of "Report" 09:00–10:30`. */
export function describeSlotDeleted(key: SlotKey): string {
	return `${NOTICE_ICON.remove} Deleted the planned slot of ${noticeTask(key.taskName)} ${formatRange(key)}`
}

/** `✏️ Split the planned slot of "Report" 09:00–10:30 at 09:45`. */
export function describeSlotSplit(key: SlotKey, at: Date): string {
	return `${NOTICE_ICON.edit} Split the planned slot of ${noticeTask(key.taskName)} ${formatRange(key)} at ${formatTimeOfDay(at)}`
}

/** `⤴️ Moved the planned slot of "Report" 09:00–10:30 to "Email"`. */
export function describeSlotMoved(key: SlotKey, target: string): string {
	return `${NOTICE_ICON.move} Moved the planned slot of ${noticeTask(key.taskName)} ${formatRange(key)} to ${noticeTask(target)}`
}

/**
 * `➕ Duplicated the planned slot of "Report" 09:00–10:30 as "Email"`,
 * followed by the copy's times when they differ.
 */
export function describeSlotDuplicated(
	source: SlotKey,
	target: string,
	times: Interval
): string {
	const copy = sameTimes(source, times)
		? noticeTask(target)
		: `${noticeTask(target)} ${formatRange(times)}`
	return `${NOTICE_ICON.add} Duplicated the planned slot of ${noticeTask(source.taskName)} ${formatRange(source)} as ${copy}`
}
