import type { Task } from 'core/model/types/tasks'
import { clockToInterval } from 'core/model/intervals'
import { toEpochMinute } from 'core/model/time'

/** Minutes during which exactly these tasks ran, and nothing else. */
export type SpentGroup = { names: string[]; minutes: number }

export type DaySpent = {
	/** One entry per set of tasks running together, in the note's order. */
	groups: SpentGroup[]
	/** Minutes with at least one clock running. */
	covered: number
	/** Minutes of the span with no clock running. */
	untracked: number
}

/**
 * The time spent between `from` and `to` as wall-clock time: each minute
 * counts once, credited to the exact set of tasks running then, so a minute
 * shared by two tasks is split between them and the total never exceeds the
 * span. A task's own overlapping clocks count once; a running clock counts
 * up to `to`. Sets are listed in the note's order of their first task, a
 * task alone before the sets it shares.
 */
export function daySpent(
	tasks: readonly Task[],
	from: Date,
	to: Date
): DaySpent {
	const lower = toEpochMinute(from)
	const upper = toEpochMinute(to)
	const order = [...new Set(tasks.map((task) => task.name))]
	type Boundary = { at: number; delta: 1 | -1; name: string }
	const boundaries: Boundary[] = []
	for (const task of tasks) {
		for (const clock of task.clocks) {
			const interval = clockToInterval(clock, to)
			const start = Math.max(lower, toEpochMinute(interval.start))
			const end = Math.min(upper, toEpochMinute(interval.end))
			if (end <= start) continue
			boundaries.push(
				{ at: start, delta: 1, name: task.name },
				{ at: end, delta: -1, name: task.name }
			)
		}
	}
	boundaries.sort((a, b) => a.at - b.at)

	const running = new Map<string, number>()
	const byGroup = new Map<string, SpentGroup>()
	let covered = 0
	for (let i = 0; i < boundaries.length; i++) {
		const boundary = boundaries[i]!
		const count = (running.get(boundary.name) ?? 0) + boundary.delta
		if (count > 0) running.set(boundary.name, count)
		else running.delete(boundary.name)
		const next = boundaries[i + 1]
		if (!next || next.at === boundary.at || running.size === 0) continue
		const names = order.filter((name) => running.has(name))
		const id = JSON.stringify(names)
		const group = byGroup.get(id) ?? { names, minutes: 0 }
		group.minutes += next.at - boundary.at
		byGroup.set(id, group)
		covered += next.at - boundary.at
	}
	const groups = [...byGroup.values()].sort(
		(a, b) =>
			order.indexOf(a.names[0]!) - order.indexOf(b.names[0]!) ||
			a.names.length - b.names.length
	)
	return { groups, covered, untracked: Math.max(0, upper - lower - covered) }
}
