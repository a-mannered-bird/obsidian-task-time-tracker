import type { Task } from 'core/model/types/tasks'
import { sumEstimates } from 'core/model/estimate'
import { isRunning } from 'core/model/note'
import { taskContexts } from 'core/goals/goalSpeed'
import type { DayCapacity } from './capacity'

/** A task of the day as the plan sees it, all its lines in the note together. */
export type PlanTask = {
	name: string
	/** Every line of the task is ticked. */
	done: boolean
	running: boolean
	/** The sum of its estimate lines; null when it has none. */
	estimate: number | null
	/** Its own time that day, its overlapping clocks counting once. */
	spent: number
	/** What is left of the estimate: none once done or used up. */
	remaining: number
	/** Time spent past the estimate. */
	overBy: number
}

/**
 * The day's tasks, one per name in the note's order; a running clock counts
 * up to `now`.
 */
export function planTasks(tasks: readonly Task[], now: Date): PlanTask[] {
	const names = [...new Set(tasks.map((task) => task.name))]
	return names.map((name) => {
		const lines = tasks.filter((task) => task.name === name)
		const estimate = sumEstimates(lines.flatMap((task) => task.estimates))
		const spent = taskContexts(tasks, name, now).reduce(
			(sum, entry) => sum + entry.minutes,
			0
		)
		const done = lines.every((task) => task.ticked)
		const remaining =
			done || estimate === null ? 0 : Math.max(0, estimate - spent)
		return {
			name,
			done,
			running: lines.some(isRunning),
			estimate,
			spent,
			remaining,
			overBy: estimate === null ? 0 : Math.max(0, spent - estimate),
		}
	})
}

/** How far the time spent is from the estimate: above zero when over it. */
export function missedPercent(spent: number, estimate: number): number {
	return Math.round(((spent - estimate) / estimate) * 100)
}

/** Whether the estimates left fit in the time left. */
export type PlanFit = {
	/** What is left of the estimates, added up. */
	need: number
	/** Minutes over the time left; zero or less when it fits. */
	over: number
}

export function planFit(
	tasks: readonly PlanTask[],
	capacity: Pick<DayCapacity, 'left'>
): PlanFit {
	const need = tasks.reduce((sum, task) => sum + task.remaining, 0)
	return { need, over: need - capacity.left }
}
