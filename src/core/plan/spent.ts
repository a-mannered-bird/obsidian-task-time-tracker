import type { Task } from 'core/model/types/tasks'
import { clockToInterval } from 'core/model/intervals'
import { toEpochMinute } from 'core/model/time'

/** Another task that ran at the same time, and for how long. */
export type Partner = { name: string; minutes: number }

/** The room a task takes in the span. */
export type TaskSpent = {
	name: string
	/** Its part of the span: a minute shared with other tasks is split evenly. */
	room: number
	/** The tasks it shared minutes with, the most minutes first. */
	partners: Partner[]
}

export type DaySpent = {
	/** The tasks with time in the span, in the note's order. */
	tasks: TaskSpent[]
	/** Minutes with at least one clock running. */
	covered: number
	/** Minutes of the span with no clock running. */
	untracked: number
}

/**
 * The time spent between `from` and `to`, per task. The rooms add up to the
 * time covered, so they never exceed the span even when clocks overlap; a
 * running clock counts up to `to`.
 */
export function daySpent(
	tasks: readonly Task[],
	from: Date,
	to: Date
): DaySpent {
	const lower = toEpochMinute(from)
	const upper = toEpochMinute(to)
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
	const rooms = new Map<string, number>()
	const shared = new Map<string, Map<string, number>>()
	let covered = 0
	for (let i = 0; i < boundaries.length; i++) {
		const boundary = boundaries[i]!
		const count = (running.get(boundary.name) ?? 0) + boundary.delta
		if (count > 0) running.set(boundary.name, count)
		else running.delete(boundary.name)
		const next = boundaries[i + 1]
		if (!next || next.at === boundary.at || running.size === 0) continue
		const minutes = next.at - boundary.at
		covered += minutes
		for (const name of running.keys()) {
			rooms.set(name, (rooms.get(name) ?? 0) + minutes / running.size)
			const partners = shared.get(name) ?? new Map<string, number>()
			shared.set(name, partners)
			for (const partner of running.keys()) {
				if (partner === name) continue
				partners.set(partner, (partners.get(partner) ?? 0) + minutes)
			}
		}
	}
	const names = new Set(tasks.map((task) => task.name))
	return {
		tasks: [...names].flatMap((name) => {
			const room = rooms.get(name)
			if (room === undefined) return []
			const partners = [...(shared.get(name) ?? [])]
				.map(([partner, minutes]) => ({ name: partner, minutes }))
				.sort((a, b) => b.minutes - a.minutes)
			return { name, room, partners }
		}),
		covered,
		untracked: Math.max(0, upper - lower - covered),
	}
}
