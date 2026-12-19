import { formatHoursMinutes } from 'core/model/time'
import type { DayPlan } from './dayPlan'
import type { PlanTask } from './planTasks'

/** A slice of the top bulb: what is left of a task's estimate. */
export type TopSlice = {
	task: PlanTask
	/** Minutes of capacity it takes: its cost. */
	minutes: number
	/** It usually runs alongside other tasks: its sand is striped. */
	striped: boolean
	/** Its amount, as the slice tells it. */
	amount: string
}

/** A slice of the bottom bulb: time spent by one set of tasks, or none. */
export type BottomSlice = {
	/** The tasks running together; empty for untracked time. */
	names: string[]
	minutes: number
	label: string
	amount: string
}

export type HourglassLayout = {
	/** Bottom to top: the running task's at the bottom, by the neck. */
	top: TopSlice[]
	/** Bottom to top: untracked time first, the running task's on top. */
	bottom: BottomSlice[]
	/** The task whose sand falls, if a clock runs. */
	falling: string | null
}

/**
 * How the hourglass stacks the plan, in minutes; no chronology, only
 * amounts. The running task's sand lies by the neck in both bulbs, so the
 * grains falling between them keep one color.
 */
export function hourglassLayout(plan: DayPlan): HourglassLayout {
	const running = plan.tasks.find((task) => task.running && !task.done)
	const top = plan.tasks
		.filter((task) => task.cost > 0)
		.sort((a, b) => Number(b === running) - Number(a === running))
		.map((task) => ({
			task,
			minutes: task.cost,
			striped: task.alone.share < 1,
			amount:
				task.alone.share < 1
					? `counts ${formatHoursMinutes(task.cost)} of ${formatHoursMinutes(task.remaining)}`
					: `${formatHoursMinutes(task.remaining)} of ${formatHoursMinutes(task.estimate ?? 0)}`,
		}))
	const isRunning = (names: string[]) =>
		running !== undefined && names.includes(running.name)
	const groups = [...plan.spent.groups]
		.reverse()
		.sort((a, b) => Number(isRunning(a.names)) - Number(isRunning(b.names)))
	const bottom: BottomSlice[] = [
		...(plan.spent.untracked > 0
			? [
					{
						names: [],
						minutes: plan.spent.untracked,
						label: 'Untracked',
						amount: formatHoursMinutes(plan.spent.untracked),
					},
				]
			: []),
		...groups.map((group) => ({
			names: group.names,
			minutes: group.minutes,
			label: group.names.join(' + '),
			amount: formatHoursMinutes(group.minutes),
		})),
	]
	return { top, bottom, falling: running?.name ?? null }
}

/** Pixels a slice needs to show its name, amount and − and +. */
export const FULL_SLICE_HEIGHT = 30
/** Pixels a slice needs to show its name and amount. */
export const SMALL_SLICE_HEIGHT = 16

/** What a slice of this height in pixels has room to show. */
export function sliceContent(height: number): 'full' | 'small' | 'none' {
	if (height >= FULL_SLICE_HEIGHT) return 'full'
	return height >= SMALL_SLICE_HEIGHT ? 'small' : 'none'
}

/** How much the hourglass can be zoomed, and by how much a step does. */
export const ZOOM_LIMITS = { min: 0.6, max: 4, step: 1.25 }

export function clampZoom(zoom: number): number {
	return Math.min(ZOOM_LIMITS.max, Math.max(ZOOM_LIMITS.min, zoom))
}

/** The step an estimate's − and + move it by, in minutes. */
export const ESTIMATE_STEP = 15

/** An estimate set by dragging or stepping: whole 5 minutes, at least 5. */
export function snapEstimate(minutes: number): number {
	return Math.max(5, Math.round(minutes / 5) * 5)
}

/**
 * The estimate that leaves a task this cost: its time so far plus the cost
 * over its alone share (see aloneShare), snapped.
 */
export function estimateForCost(task: PlanTask, cost: number): number {
	const share = task.alone.share > 0 ? task.alone.share : 1
	return snapEstimate(task.spent + Math.max(0, cost) / share)
}
