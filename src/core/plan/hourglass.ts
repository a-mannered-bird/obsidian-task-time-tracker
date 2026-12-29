import { formatGoalMinutes } from 'core/model/goals'
import { formatClockMinutes, formatHoursMinutes } from 'core/model/time'
import type { DayCapacity } from './capacity'
import type { DayPlan } from './dayPlan'
import { missedPercent, type PlanTask } from './planTasks'
import type { Partner, TaskSpent } from './spent'

/** A slice of the top bulb: what is left of a task's estimate. */
export type TopSlice = {
	task: PlanTask
	/** Minutes left of its estimate. */
	minutes: number
	/** What is left, as the slice tells it: `1h 05m`. */
	left: string
	/** The estimate as its field shows it: `2h30m`. */
	estimate: string
}

/** What the tags of the bottom bulb are told in. */
export type MissUnit = 'minutes' | 'percent'

export function isMissUnit(value: unknown): value is MissUnit {
	return value === 'minutes' || value === 'percent'
}

/** How far the time spent is from the estimate: `+30m`, or `+50%` of it. */
export type Miss = Record<MissUnit, string>

/** How an estimate turned out: missed, or met to the minute. */
export type Verdict = Miss | 'exact'

/** A slice of the bottom bulb: the time spent on a task, or on none. */
export type BottomSlice = {
	/** Null for untracked time. */
	task: PlanTask | null
	/** The room it takes in the time gone (see TaskSpent). */
	minutes: number
	label: string
	/** The time spent, against the estimate if any: `1h 30m of 2h`. */
	amount: string
	/** How its estimate turned out, for its tag (see estimateVerdict). */
	verdict: Verdict | null
	/** The task takes no more time: ticked, or its day over. */
	settled: boolean
	/** The time spent as a part of the estimate, 1 when equal; null without one. */
	used: number | null
	/** Null when no other task ran at the same time. */
	shared: SharedTime | null
}

/** What a slice says of the tasks run alongside its own. */
export type SharedTime = {
	/** The time its height stands for, beside the time spent: `drawn as 1h 30m`. */
	drawn: string
	/** The rest is for its tooltip: `Ran with 10 other tasks`. */
	title: string
	why: string
	/** `Cooking 30m`, the most minutes first. */
	partners: string[]
}

/**
 * As far as the estimate line moves in, for a task at twice its estimate:
 * one far over would otherwise leave the others no width to compare.
 */
const INNERMOST_LINE = 0.5

/** What untracked time is called, in the pile and as it flows. */
const UNTRACKED = 'Untracked'

/** A strand of the sand falling: a running task's, or that of untracked time. */
export type Strand = {
	/** Null for untracked time, flowing while no clock runs. */
	task: string | null
	/**
	 * What its sand in the neck is labelled when no slice above names it:
	 * untracked time, or a task without an estimate or past it.
	 */
	neckLabel: string | null
}

export type HourglassLayout = {
	/** Bottom to top: the running tasks' at the bottom, by the neck. */
	top: TopSlice[]
	/**
	 * Bottom to top: untracked time, the tasks without an estimate, then those
	 * with one, but what flows always on top. Of the running tasks, those with
	 * an estimate come first, next to the others with one.
	 */
	bottom: BottomSlice[]
	/**
	 * Where the line of every estimate stands in the bottom bulb, as a part of
	 * its width: its edge (1), or further in to make room for the time over the
	 * most exceeded one. Null when no slice has an estimate.
	 */
	estimateLine: number | null
	/**
	 * Side by side in the neck, one per running task in the note's order. Empty
	 * once the day is over, or before it starts without a clock.
	 */
	flow: Strand[]
}

/**
 * How the hourglass stacks the plan, in minutes; no chronology, only
 * amounts. The running tasks' sand lies by the neck in both bulbs, each
 * falling as a strand of its own color. Without a running task, time goes by
 * untracked: its sand falls instead.
 */
export function hourglassLayout(plan: DayPlan): HourglassLayout {
	const top = plan.tasks
		.filter((task) => task.remaining > 0)
		.sort((a, b) => Number(isFlowing(b)) - Number(isFlowing(a)))
		.map((task) => topSlice(task, task.estimate ?? 0))
	const spent = new Map(plan.spent.tasks.map((task) => [task.name, task]))
	const bottom = [...plan.tasks]
		.reverse()
		.sort((a, b) => pileRank(a) - pileRank(b))
		.flatMap((task) => {
			const room = spent.get(task.name)
			return room ? bottomSlice(task, room, plan.ended || task.done) : []
		})
	const flow = flowOf(plan, top)
	if (plan.spent.untracked > 0) {
		const untracked: BottomSlice = {
			task: null,
			minutes: plan.spent.untracked,
			label: UNTRACKED,
			amount: formatHoursMinutes(plan.spent.untracked),
			verdict: null,
			settled: true,
			used: null,
			shared: null,
		}
		if (flow.some(({ task }) => task === null)) bottom.push(untracked)
		else bottom.unshift(untracked)
	}
	return { top, bottom, estimateLine: estimateLineOf(bottom), flow }
}

function isFlowing({ running, done }: PlanTask): boolean {
	return running && !done
}

/** Keeps what flows on top, and every task with an estimate together. */
function pileRank(task: PlanTask): number {
	if (isFlowing(task)) return task.estimate ? 2 : 3
	return task.estimate ? 1 : 0
}

function estimateLineOf(bottom: readonly BottomSlice[]): number | null {
	const used = bottom.flatMap((slice) => slice.used ?? [])
	if (used.length === 0) return null
	return Math.max(INNERMOST_LINE, 1 / Math.max(1, ...used))
}

/** How much of a slice's width is lit, from 0 to 1: its time spent. */
export function litPart(
	{ used }: Pick<BottomSlice, 'used'>,
	estimateLine: number | null
): number {
	if (used === null || estimateLine === null) return 1
	return Math.min(1, used * estimateLine)
}

/** The part of a slice's width between its time spent and its estimate. */
export type EstimateGap = {
	/** Both from 0 to 1. */
	from: number
	to: number
	/** Past the estimate, rather than short of it. */
	over: boolean
}

/** Null without an estimate, or when it is just met. */
export function estimateGap(
	slice: Pick<BottomSlice, 'used'>,
	estimateLine: number | null
): EstimateGap | null {
	if (slice.used === null || estimateLine === null) return null
	const lit = litPart(slice, estimateLine)
	if (slice.used > 1) return { from: estimateLine, to: lit, over: true }
	return slice.used < 1 ? { from: lit, to: estimateLine, over: false } : null
}

function flowOf(
	{ ended, capacity, tasks }: DayPlan,
	top: readonly TopSlice[]
): Strand[] {
	if (ended) return []
	const strands = tasks.filter(isFlowing).map((task) => {
		const hasSlice = top.some((slice) => slice.task === task)
		return { task: task.name, neckLabel: hasSlice ? null : task.name }
	})
	if (strands.length > 0) return strands
	return capacity.gone > 0 ? [{ task: null, neckLabel: UNTRACKED }] : []
}

function topSlice(task: PlanTask, estimate: number): TopSlice {
	const minutes = Math.max(0, estimate - task.spent)
	return {
		task,
		minutes,
		left: formatHoursMinutes(minutes),
		estimate: formatGoalMinutes(estimate),
	}
}

function bottomSlice(
	task: PlanTask,
	{ room, partners }: TaskSpent,
	settled: boolean
): BottomSlice {
	return {
		minutes: room,
		label: task.name,
		settled,
		shared: describeShared(room, partners),
		...againstEstimate(task, settled),
	}
}

/** What a slice of the bottom bulb owes to the task's estimate. */
function againstEstimate(
	task: PlanTask,
	settled: boolean
): Pick<BottomSlice, 'task' | 'amount' | 'verdict' | 'used'> {
	return {
		task,
		amount: describeSpent(task),
		verdict: estimateVerdict(task, settled),
		used: task.estimate ? task.spent / task.estimate : null,
	}
}

function describeShared(
	room: number,
	partners: readonly Partner[]
): SharedTime | null {
	const count = partners.length
	if (count === 0) return null
	return {
		drawn: `drawn as ${formatHoursMinutes(Math.round(room))}`,
		title: `Ran with ${count} other ${count === 1 ? 'task' : 'tasks'}`,
		why: 'Time shared with other tasks is split between them',
		partners: partners.map(
			({ name, minutes }) => `${name} ${formatHoursMinutes(minutes)}`
		),
	}
}

function describeSpent({
	spent,
	estimate,
}: Pick<PlanTask, 'spent' | 'estimate'>): string {
	const time = formatHoursMinutes(spent)
	return estimate ? `${time} of ${formatGoalMinutes(estimate)}` : time
}

/**
 * How far the time spent on a task is from its estimate, `+20m` or `−1h 05m`,
 * and as a percentage of the estimate, or that it met it. Null while there is
 * nothing to tell: until the task is settled, time missing is no miss yet, and
 * an estimate just met may still be exceeded.
 */
export function estimateVerdict(
	{ spent, estimate }: Pick<PlanTask, 'spent' | 'estimate'>,
	settled: boolean
): Verdict | null {
	if (!estimate) return null
	// Rounded as the time spent is told, for the figures to add up.
	const shown = Math.round(spent)
	const missed = shown - estimate
	if (missed <= 0 && !settled) return null
	if (missed === 0) return 'exact'
	const sign = missed > 0 ? '+' : '−'
	const percent = Math.abs(missedPercent(shown, estimate))
	return {
		minutes: `${sign}${formatHoursMinutes(Math.abs(missed))}`,
		// Not "+0%": a minute over a long estimate is still a miss.
		percent: `${sign}${percent === 0 ? '<1' : percent}%`,
	}
}

/** How the hourglass shows a day that is over. */
export type DayEnding = {
	/** `Day ended 21:10`, without the time when the note does not tell it. */
	label: string
	/**
	 * `2h 30m not done`: the sand left above, held by the closed neck. Null
	 * when all of it fell, the neck staying open.
	 */
	notDone: string | null
}

/** `need` is what is left of the estimates, in minutes. */
export function dayEnding(
	{ end }: Pick<DayCapacity, 'end'>,
	need: number
): DayEnding {
	const time =
		end.source === 'note' ? ` ${formatClockMinutes(end.minutes)}` : ''
	return {
		label: `Day ended${time}`,
		notDone: need > 0 ? `${formatHoursMinutes(need)} not done` : null,
	}
}

/** The layout with a task's estimate changed, before it is written. */
export function withEstimate(
	layout: HourglassLayout,
	name: string,
	estimate: number
): HourglassLayout {
	const bottom = layout.bottom.map((slice) =>
		slice.task?.name === name
			? {
					...slice,
					...againstEstimate({ ...slice.task, estimate }, slice.settled),
				}
			: slice
	)
	return {
		...layout,
		top: layout.top.map((slice) =>
			slice.task.name === name ? topSlice(slice.task, estimate) : slice
		),
		bottom,
		estimateLine: estimateLineOf(bottom),
	}
}

/** The height of a line of a slice's text, in pixels. */
export const SLICE_LINE_HEIGHT = 14
/**
 * Pixels a slice needs for two lines, its name over its amount, beside its
 * − and +.
 */
export const FULL_SLICE_HEIGHT = 30
/** Pixels a slice needs to show its name and amount. */
export const SMALL_SLICE_HEIGHT = 16

/**
 * What a slice of this height in pixels has room to show; a taller one gives
 * its name as many lines as fit over the amount.
 */
export function sliceContent(
	height: number
): { kind: 'full'; nameLines: number } | { kind: 'small' | 'none' } {
	if (height >= FULL_SLICE_HEIGHT) {
		const lines = Math.floor((height - 2) / SLICE_LINE_HEIGHT)
		return { kind: 'full', nameLines: lines - 1 }
	}
	return { kind: height >= SMALL_SLICE_HEIGHT ? 'small' : 'none' }
}

/** Pixels of the hourglass that do not grow with the zoom. */
export const NECK_HEIGHT = 52
export const CAP_HEIGHT = 16

/** The height of a bulb at zoom 1, the hourglass filling the room it has. */
export function bulbHeight(room: number): number {
	return Math.max(120, (room - 2 * NECK_HEIGHT - 2 * CAP_HEIGHT - 24) / 2)
}

/**
 * Where a point of the hourglass is once its bulbs are resized, from its
 * top: only the bulbs grow, not the caps and the neck between them.
 */
export function resizedOffset(y: number, from: number, to: number): number {
	const inTop = Math.min(from, Math.max(0, y - CAP_HEIGHT))
	const bottom = CAP_HEIGHT + from + 2 * NECK_HEIGHT
	const inBottom = Math.min(from, Math.max(0, y - bottom))
	return y + (inTop + inBottom) * (to / from - 1)
}

/** The height of the bulbs scroll positions are saved for. */
const SAVED_BULB = 1000

/** A scroll position as saved: whatever the zoom and the view's height. */
export function savedOffset(scrollTop: number, bulb: number): number {
	return resizedOffset(scrollTop, bulb, SAVED_BULB)
}

/** Where a saved scroll position is with bulbs of a height. */
export function restoredOffset(saved: number, bulb: number): number {
	return resizedOffset(saved, SAVED_BULB, bulb)
}

export const MIN_ZOOM = 0.6
/** How much a press of the zoom buttons zooms by. */
export const ZOOM_STEP = 1.25
/** The shortest slice zooming in must be able to name, in minutes. */
const SHORTEST_NAMED_SLICE = 1

/**
 * How far the hourglass zooms in: until a slice of a minute shows its name,
 * however long the day and short the view, and at least 4 times.
 */
export function maxZoom(bulb: number, capacity: number): number {
	// A pixel over, so that rounding never leaves the slice just short.
	const needed = (SMALL_SLICE_HEIGHT + 1) / SHORTEST_NAMED_SLICE
	return Math.max(4, (needed * capacity) / bulb)
}

export function clampZoom(zoom: number, max: number): number {
	return Math.min(max, Math.max(MIN_ZOOM, zoom))
}

/** The step an estimate's − and + move it by, in minutes. */
export const ESTIMATE_STEP = 15

/** An estimate set by dragging or stepping: whole 5 minutes, at least 5. */
export function snapEstimate(minutes: number): number {
	return Math.max(5, Math.round(minutes / 5) * 5)
}

/** The estimate that leaves a task this much to do, snapped. */
export function estimateForRemaining(
	task: Pick<PlanTask, 'spent'>,
	remaining: number
): number {
	return snapEstimate(task.spent + Math.max(0, remaining))
}
