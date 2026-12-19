import type { Task } from 'core/model/types/tasks'
import { sumEstimates } from 'core/model/estimate'
import { isRunning } from 'core/model/note'
import { taskContexts } from 'core/goals/goalSpeed'
import { WEEKDAY_HISTORY, type DayCapacity } from './capacity'

/**
 * The part of a task's time with no other clock running, over the latest
 * days it was tracked (the same weekday's, latest first), with the number
 * of days it stands on. Without any, 1: a task with no history is assumed
 * to take the day's time for itself, so a warning errs on the safe side.
 */
export type AloneShare = { share: number; days: number }

export function aloneShare(
	history: readonly { tasks: readonly Task[] }[],
	name: string,
	now: Date
): AloneShare {
	let alone = 0
	let total = 0
	let days = 0
	for (const day of history) {
		if (days === WEEKDAY_HISTORY) break
		const contexts = taskContexts(day.tasks, name, now)
		const minutes = contexts.reduce((sum, entry) => sum + entry.minutes, 0)
		if (minutes === 0) continue
		days++
		total += minutes
		alone += contexts
			.filter((entry) => entry.context.length === 0)
			.reduce((sum, entry) => sum + entry.minutes, 0)
	}
	return total === 0 ? { share: 1, days: 0 } : { share: alone / total, days }
}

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
	/** What the remaining takes of the day: remaining × alone share. */
	cost: number
	/** Time spent past the estimate. */
	overBy: number
	alone: AloneShare
}

/**
 * The day's tasks, one per name in the note's order. `shareOf` gives a
 * task's alone share (see aloneShare); a running clock counts up to `now`.
 */
export function planTasks(
	tasks: readonly Task[],
	now: Date,
	shareOf: (name: string) => AloneShare
): PlanTask[] {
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
		const alone = shareOf(name)
		return {
			name,
			done,
			running: lines.some(isRunning),
			estimate,
			spent,
			remaining,
			cost: Math.round(remaining * alone.share),
			overBy: estimate === null ? 0 : Math.max(0, spent - estimate),
			alone,
		}
	})
}

/** Whether the estimates left fit in the time left. */
export type PlanFit = {
	/** The costs of what is left to do, added up. */
	need: number
	/** Minutes over the time left; zero or less when it fits. */
	over: number
}

export function planFit(
	tasks: readonly PlanTask[],
	capacity: Pick<DayCapacity, 'left'>
): PlanFit {
	const need = tasks.reduce((sum, task) => sum + task.cost, 0)
	return { need, over: need - capacity.left }
}
