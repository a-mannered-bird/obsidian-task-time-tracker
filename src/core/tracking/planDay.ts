import { median } from 'core/model/aggregate'
import {
	intervalMinutes,
	uncoveredIntervals,
	uncoveredMinutes,
} from 'core/model/intervals'
import { NOTICE_ICON } from 'core/model/noticeText'
import { isRunning, TaskNote } from 'core/model/note'
import { dayPlan } from 'core/model/plannedTime'
import { addMinutes, formatHoursMinutes } from 'core/model/time'
import type { Interval, Task } from 'core/model/types/tasks'
import { isDayGoingOn, type DailyLog } from 'core/notes/dailyLogs'
import { addDays, startOfDay } from 'core/notes/dailyNotes'
import {
	earliestSlotStart,
	onFiveMinutes,
	planOn,
	slotBlocks,
} from './plannedSlots'
import {
	describeSuggestedLength,
	type SuggestedLength,
} from './suggestedLength'
import {
	formatRange,
	formatTimeOfDay,
	sameTimes,
	type TimelineBlock,
} from './timeline'

/**
 * Planning the tasks not scheduled, or moving the slots not started too once
 * one has slipped.
 */
export type PlanningMode = 'plan' | 'replan'

/** The button that opens it, and the title of what opens. */
export const PLANNING_TITLES: Record<PlanningMode, string> = {
	plan: 'Plan my day',
	replan: 'Replan',
}

// ----- what can be planned -----

/**
 * Whether there is still time to plan in the note's day: today, a later one,
 * or yesterday while it stays the current day past midnight. `past` is
 * isPastDay's answer for it.
 */
export function isDayToPlan(log: DailyLog, past: boolean, now: Date): boolean {
	return log.date >= startOfDay(now) || (!past && isDayGoingOn(log))
}

/** A slot to move or a task to give one, as Plan my day and Replan list it. */
export type PlanCandidate = {
	/** The id of its block on the plan, the same wherever it is moved. */
	id: string
	task: Task
	minutes: number
} & (
	| { kind: 'slot'; planned: Interval; slipped: boolean }
	| { kind: 'task'; length: SuggestedLength }
)

/**
 * The slots no tracked time fills yet, in start order. Those whose start has
 * passed slipped. The slot a running task fills next is under way, even
 * before its first minute counts.
 */
export function slotCandidates(tasks: Task[], now: Date): PlanCandidate[] {
	const waiting = new Set<number>()
	const running = new Set(tasks.filter(isRunning).map((task) => task.name))
	for (const [name, plan] of dayPlan(tasks, now).tasks) {
		const open = plan.slots.filter(({ done }) => !done)
		for (const { slot, filledMinutes } of running.has(name)
			? open.slice(1)
			: open) {
			if (filledMinutes === 0) waiting.add(slot.lineIndex)
		}
	}
	return slotBlocks(tasks).flatMap((block): PlanCandidate[] => {
		const task = tasks.find(({ name }) => name === block.key.taskName)
		if (!task || !waiting.has(block.lineIndex)) return []
		const planned = { start: block.start, end: block.end }
		return [
			{
				kind: 'slot',
				id: block.id,
				task,
				minutes: intervalMinutes(planned),
				planned,
				// Not in its very first minute, while the user may be starting it.
				slipped: intervalMinutes({ start: block.start, end: now }) > 0,
			},
		]
	})
}

/** A task not scheduled, to plan for its suggested length. */
export function taskCandidate(
	task: Task,
	length: SuggestedLength
): PlanCandidate {
	return {
		kind: 'task',
		id: `unscheduled|${task.name}`,
		task,
		minutes: length.minutes,
		length,
	}
}

// ----- until when -----

/** How many of the latest days with an end tell the usual one. */
const DAY_END_DAYS = 10
const DEFAULT_UNTIL_MINUTES = 22 * 60
const DAY_MINUTES = 24 * 60

/**
 * When days usually end, in minutes from their midnight: the median of the
 * last ten before `day` with an end of day, else 22:00.
 */
export function usualDayEnd(
	notes: readonly { date: Date; dayEnd: Date | null }[],
	day: Date
): number {
	const ends = notes
		.filter(({ date }) => startOfDay(date) < startOfDay(day))
		.sort((a, b) => b.date.valueOf() - a.date.valueOf())
		.flatMap(({ date, dayEnd }) => {
			if (!dayEnd) return []
			const minutes = minutesFromMidnight(date, dayEnd)
			// Beyond the night after, the date was mistyped.
			return minutes > 0 && minutes < 2 * DAY_MINUTES ? [minutes] : []
		})
		.slice(0, DAY_END_DAYS)
	return ends.length > 0 ? Math.round(median(ends)) : DEFAULT_UNTIL_MINUTES
}

/** By the clock on the wall, whatever the day's change of hour. */
export function minutesFromMidnight(day: Date, at: Date): number {
	const midnight = startOfDay(day)
	const days = Math.round(
		(startOfDay(at).valueOf() - midnight.valueOf()) / (DAY_MINUTES * 60_000)
	)
	return days * DAY_MINUTES + at.getHours() * 60 + at.getMinutes()
}

export function atMinutesFromMidnight(day: Date, minutes: number): Date {
	const at = addDays(startOfDay(day), Math.floor(minutes / DAY_MINUTES))
	at.setHours(0, minutes % DAY_MINUTES, 0, 0)
	return at
}

// ----- placing -----

export type Proposal = {
	/** Where each selected candidate would go, by id. */
	times: Map<string, Interval>
	/** The selected ones no gap is long enough for: they stay as they are. */
	unfit: string[]
}

/**
 * Where the selected candidates go: each, in the order given, into the first
 * free gap long enough until `until`, from now on (a later day's opening),
 * around the slots that stay. Those in `pinned` were given their times by
 * hand, and the others go around them too.
 */
export function proposePlan({
	tasks,
	candidates,
	selected,
	pinned,
	from,
	until,
}: {
	tasks: Task[]
	candidates: PlanCandidate[]
	selected: ReadonlySet<string>
	pinned: ReadonlyMap<string, Interval>
	from: Date
	until: Date
}): Proposal {
	const chosen = candidates.filter(({ id }) => selected.has(id))
	const moving = new Set(chosen.map(({ id }) => id))
	const byHand = new Map(
		chosen.flatMap(({ id }) => {
			const times = pinned.get(id)
			return times ? [[id, times] as const] : []
		})
	)
	const taken: Interval[] = [
		...slotBlocks(tasks).filter(({ id }) => !moving.has(id)),
		...byHand.values(),
	]
	const room = { start: onFiveMinutes(from), end: until }
	let waiting = chosen.filter(({ id }) => !byHand.has(id))
	const staying: string[] = []
	for (;;) {
		const { times, unfit } = fillGaps(waiting, taken, room)
		const slots = unfit.filter((candidate) => candidate.kind === 'slot')
		if (slots.length === 0) {
			return {
				times: new Map([...byHand, ...times]),
				unfit: [...staying, ...unfit.map(({ id }) => id)],
			}
		}
		// Staying where they are, they take room given to others: start over.
		taken.push(...slots.map(({ planned }) => planned))
		staying.push(...slots.map(({ id }) => id))
		waiting = waiting.filter(({ id }) => !staying.includes(id))
	}
}

function fillGaps(
	candidates: PlanCandidate[],
	taken: Interval[],
	room: Interval
): { times: Map<string, Interval>; unfit: PlanCandidate[] } {
	const busy = [...taken]
	const times = new Map<string, Interval>()
	const unfit: PlanCandidate[] = []
	for (const candidate of candidates) {
		const { id, minutes } = candidate
		const gap = uncoveredIntervals(busy, room).find(
			(gap) => intervalMinutes(gap) >= minutes
		)
		if (!gap) {
			unfit.push(candidate)
			continue
		}
		const placed = { start: gap.start, end: addMinutes(gap.start, minutes) }
		busy.push(placed)
		times.set(id, placed)
	}
	return { times, unfit }
}

/** The plan as it would be: the slots that stay, and those proposed. */
export function proposedBlocks(
	tasks: Task[],
	candidates: PlanCandidate[],
	times: ReadonlyMap<string, Interval>
): TimelineBlock[] {
	const added = candidates.flatMap(({ kind, id, task }): TimelineBlock[] => {
		const placed = times.get(id)
		if (kind !== 'task' || !placed) return []
		return [
			{
				id,
				key: { taskName: task.name, ...placed },
				tags: task.tags,
				lineIndex: task.lineIndex,
				...placed,
				running: false,
			},
		]
	})
	const slots = slotBlocks(tasks).map((block): TimelineBlock => {
		const moved = times.get(block.id)
		return moved
			? { ...block, ...moved, key: { ...block.key, ...moved } }
			: block
	})
	return [...slots, ...added].sort(
		(a, b) => a.start.valueOf() - b.start.valueOf()
	)
}

// ----- accepting -----

/** A slot to write; `planned` is where it was, null for a new one. */
export type PlanChange = {
	task: Task
	planned: Interval | null
	times: Interval
}

/** What accepting writes: nothing for a slot proposed where it already is. */
export function planChanges(
	candidates: PlanCandidate[],
	times: ReadonlyMap<string, Interval>
): PlanChange[] {
	return candidates.flatMap((candidate): PlanChange[] => {
		const placed = times.get(candidate.id)
		const planned = candidate.kind === 'slot' ? candidate.planned : null
		if (!placed || (planned && sameTimes(planned, placed))) return []
		return [{ task: candidate.task, planned, times: placed }]
	})
}

/** The note with every change; null when a slot to move is gone. */
export function applyPlan(
	content: string,
	day: Date,
	changes: PlanChange[]
): string | null {
	const note = new TaskNote(content, day)
	// All taken out first: a slot moved to where another one was would be
	// found in its place.
	for (const { task, planned } of changes) {
		if (!planned) continue
		const slot = note.findSlot({ taskName: task.name, ...planned })
		if (!slot) return null
		note.removeSlot(slot)
	}
	for (const { task, times } of changes) {
		const { name, tags, goals } = task
		planOn(note, { name, tags, goals }, times)
	}
	return note.toString()
}

// ----- texts -----

export type PlanBudget = { freeMinutes: number; plannedMinutes: number }

/** The time left free of slots from now until `until`, and the day's slots. */
export function planBudget(
	slots: Interval[],
	day: Date,
	dayStart: Date | null,
	now: Date,
	until: Date
): PlanBudget {
	const start = earliestSlotStart(day, dayStart, now)
	return {
		freeMinutes: uncoveredMinutes(slots, { start, end: until }),
		plannedMinutes: slots.reduce((sum, slot) => sum + intervalMinutes(slot), 0),
	}
}

/** `2h 30m free until 22:00 · 4h 00m planned`. */
export function describeBudget(
	{ freeMinutes, plannedMinutes }: PlanBudget,
	until: Date
): string {
	const free = `${formatHoursMinutes(freeMinutes)} free until ${formatTimeOfDay(until)}`
	return plannedMinutes > 0
		? `${free} · ${formatHoursMinutes(plannedMinutes)} planned`
		: free
}

/**
 * What a candidate's row says after its name: `09:00–10:30 → 14:00–15:30`
 * once placed, `09:00–10:30 · does not fit`, or what it is when not selected.
 */
export function describeCandidate(
	candidate: PlanCandidate,
	{ times, unfit }: Proposal
): string {
	const placed = times.get(candidate.id)
	const isSlot = candidate.kind === 'slot'
	const now = isSlot
		? formatRange(candidate.planned)
		: formatHoursMinutes(candidate.minutes)
	if (placed) {
		return isSlot && sameTimes(candidate.planned, placed)
			? now
			: `${now} → ${formatRange(placed)}`
	}
	if (unfit.includes(candidate.id)) return `${now} · does not fit`
	return isSlot ? now : describeSuggestedLength(candidate.length)
}

/** `1 does not fit before 22:00 and stays as it is`; null when all fit. */
export function describeUnfit(count: number, until: Date): string | null {
	if (count === 0) return null
	const before = `before ${formatTimeOfDay(until)}`
	return count === 1
		? `1 does not fit ${before} and stays as it is`
		: `${count} do not fit ${before} and stay as they are`
}

/** `➕ Planned 2 tasks, moved 1 slot`, shown with the undo button. */
export function describePlanAccepted(changes: PlanChange[]): string {
	const moved = changes.filter(({ planned }) => planned !== null).length
	const added = changes.length - moved
	const slots = `${moved} planned ${moved === 1 ? 'slot' : 'slots'}`
	if (added === 0) return `${NOTICE_ICON.edit} Moved ${slots}`
	const tasks = `${NOTICE_ICON.add} Planned ${added} ${added === 1 ? 'task' : 'tasks'}`
	return moved === 0 ? tasks : `${tasks}, moved ${slots}`
}
