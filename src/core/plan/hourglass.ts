import { formatGoalMinutes } from 'core/model/goals'
import { formatHoursMinutes } from 'core/model/time'
import type { DayPlan } from './dayPlan'
import type { PlanTask } from './planTasks'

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

/** A slice of the bottom bulb: the time spent on a task, or on none. */
export type BottomSlice = {
	/** Null for untracked time. */
	task: PlanTask | null
	/** The room it takes in the time gone (see TaskSpent). */
	minutes: number
	label: string
	/** The time spent, against the estimate if any (see describeSpent). */
	amount: string
	/** The task takes no more time: ticked, or its day over. */
	settled: boolean
}

/** What untracked time is called, in the pile and as it flows. */
const UNTRACKED = 'Untracked'

/** The sand falling: a task's, or that of untracked time. */
export type Flow = {
	/** Null for untracked time, flowing while no clock runs. */
	task: string | null
	/**
	 * What the sand in the neck is labelled when no slice above names it:
	 * untracked time, or a task without an estimate or past it.
	 */
	neckLabel: string | null
}

export type HourglassLayout = {
	/** Bottom to top: the running task's at the bottom, by the neck. */
	top: TopSlice[]
	/** Bottom to top: untracked time first, but what flows always on top. */
	bottom: BottomSlice[]
	/** Null once the day is over, or while untracked time takes none of it. */
	flow: Flow | null
}

/**
 * How the hourglass stacks the plan, in minutes; no chronology, only
 * amounts. The running task's sand lies by the neck in both bulbs, so the
 * grains falling between them keep one color. Without a running task, time
 * goes by untracked: its sand falls instead.
 */
export function hourglassLayout(plan: DayPlan): HourglassLayout {
	const running = plan.tasks.find((task) => task.running && !task.done)
	const top = plan.tasks
		.filter((task) => task.remaining > 0)
		.sort((a, b) => Number(b === running) - Number(a === running))
		.map((task) => topSlice(task, task.estimate ?? 0))
	const rooms = new Map(plan.spent.tasks.map(({ name, room }) => [name, room]))
	const bottom = plan.tasks
		.filter((task) => rooms.has(task.name))
		.reverse()
		.sort((a, b) => Number(a === running) - Number(b === running))
		.map((task) =>
			bottomSlice(task, rooms.get(task.name) ?? 0, plan.ended || task.done)
		)
	const flow = flowOf(plan, running, top)
	if (plan.spent.untracked > 0) {
		const untracked: BottomSlice = {
			task: null,
			minutes: plan.spent.untracked,
			label: UNTRACKED,
			amount: formatHoursMinutes(plan.spent.untracked),
			settled: true,
		}
		if (flow?.task === null) bottom.push(untracked)
		else bottom.unshift(untracked)
	}
	return { top, bottom, flow }
}

function flowOf(
	{ ended, capacity }: DayPlan,
	running: PlanTask | undefined,
	top: readonly TopSlice[]
): Flow | null {
	if (ended) return null
	if (running) {
		const hasSlice = top.some((slice) => slice.task === running)
		return { task: running.name, neckLabel: hasSlice ? null : running.name }
	}
	const goesBy = capacity.gone > 0 && capacity.left > 0
	return goesBy ? { task: null, neckLabel: UNTRACKED } : null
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
	minutes: number,
	settled: boolean
): BottomSlice {
	return {
		task,
		minutes,
		label: task.name,
		amount: describeSpent(task, settled),
		settled,
	}
}

/**
 * The time spent on a task against its estimate, and how far it missed it:
 * `2h 00m of 1h30m (+33%)`. Time still missing is a miss only once the
 * task is settled.
 */
export function describeSpent(
	{ spent, estimate }: Pick<PlanTask, 'spent' | 'estimate'>,
	settled: boolean
): string {
	const time = formatHoursMinutes(spent)
	if (!estimate) return time
	const text = `${time} of ${formatGoalMinutes(estimate)}`
	const missed = Math.round((Math.abs(spent - estimate) / estimate) * 100)
	if (missed === 0 || (spent < estimate && !settled)) return text
	return `${text} (${spent > estimate ? '+' : '−'}${missed}%)`
}

/** The layout with a task's estimate changed, before it is written. */
export function withEstimate(
	layout: HourglassLayout,
	name: string,
	estimate: number
): HourglassLayout {
	return {
		...layout,
		top: layout.top.map((slice) =>
			slice.task.name === name ? topSlice(slice.task, estimate) : slice
		),
		bottom: layout.bottom.map((slice) =>
			slice.task?.name === name
				? bottomSlice({ ...slice.task, estimate }, slice.minutes, slice.settled)
				: slice
		),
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
