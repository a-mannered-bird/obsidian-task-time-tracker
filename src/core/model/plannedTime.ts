import type { PlannedSlot, Task } from 'core/model/types/tasks'
import { taskMinutes } from './aggregate'
import { intervalMinutes } from './intervals'
import { formatHoursMinutes } from './time'

/** The Lucide icon of a planned slot. */
export const PLAN_ICON = 'lucide-calendar-clock'

/** A planned slot and how much of it the task's tracked time fills. */
export type SlotProgress = {
	slot: PlannedSlot
	minutes: number
	filledMinutes: number
	/** Filled, or its task is ticked, however long it took. */
	done: boolean
}

/** What is planned for a task of the day, against what was tracked on it. */
export type TaskPlan = {
	plannedMinutes: number
	trackedMinutes: number
	/** In start order. */
	slots: SlotProgress[]
}

export type DayPlan = {
	/** By task name, the tasks with a planned slot only. */
	tasks: Map<string, TaskPlan>
	plannedMinutes: number
	trackedMinutes: number
	/** Time tracked on the tasks without a slot. */
	unplannedMinutes: number
}

/**
 * The plan of a note's tasks against their clocks, a running one counting up
 * to `now`. They are matched by the task's total of the day, not by when the
 * work happened: its tracked time fills its slots in order, and ticking it
 * completes them all. A name heading several lines is one task.
 */
export function dayPlan(tasks: readonly Task[], now: Date): DayPlan {
	const byName = new Map<string, Task[]>()
	for (const task of tasks) {
		byName.set(task.name, [...(byName.get(task.name) ?? []), task])
	}
	const day: DayPlan = {
		tasks: new Map(),
		plannedMinutes: 0,
		trackedMinutes: 0,
		unplannedMinutes: 0,
	}
	for (const [name, lines] of byName) {
		const tracked = lines.reduce((sum, task) => sum + taskMinutes(task, now), 0)
		day.trackedMinutes += tracked
		const slots = lines.flatMap((task) => task.slots)
		if (slots.length === 0) {
			day.unplannedMinutes += tracked
			continue
		}
		const plan = taskPlan(
			slots,
			tracked,
			lines.some((task) => task.ticked)
		)
		day.tasks.set(name, plan)
		day.plannedMinutes += plan.plannedMinutes
	}
	return day
}

function taskPlan(
	slots: PlannedSlot[],
	trackedMinutes: number,
	ticked: boolean
): TaskPlan {
	let plannedMinutes = 0
	let left = trackedMinutes
	const ordered = [...slots].sort(
		(a, b) => a.start.valueOf() - b.start.valueOf()
	)
	const progress = ordered.map((slot): SlotProgress => {
		const minutes = intervalMinutes(slot)
		const filledMinutes = Math.min(left, minutes)
		plannedMinutes += minutes
		left -= filledMinutes
		return {
			slot,
			minutes,
			filledMinutes,
			done: ticked || filledMinutes === minutes,
		}
	})
	return { plannedMinutes, trackedMinutes, slots: progress }
}

/** `1h 10m of 2h 00m planned`: how the task is going, judging nothing. */
export function describeTaskPlan(plan: TaskPlan): string {
	return `${formatHoursMinutes(plan.trackedMinutes)} of ${formatHoursMinutes(plan.plannedMinutes)} planned`
}

/** `4h 00m planned`, the total of the day's slots; null without any. */
export function describePlannedTotal(day: DayPlan): string | null {
	return day.plannedMinutes > 0
		? `${formatHoursMinutes(day.plannedMinutes)} planned`
		: null
}

/** `3h 10m tracked, 40m of it unplanned`; null before any time is tracked. */
export function describeTrackedTotal(day: DayPlan): string | null {
	if (day.trackedMinutes === 0) return null
	const tracked = `${formatHoursMinutes(day.trackedMinutes)} tracked`
	return day.plannedMinutes > 0 && day.unplannedMinutes > 0
		? `${tracked}, ${formatHoursMinutes(day.unplannedMinutes)} of it unplanned`
		: tracked
}
