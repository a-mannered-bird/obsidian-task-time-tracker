import type { Interval, Task } from 'core/model/types/tasks'
import {
	intervalMinutes,
	mergeIntervals,
	tasksToIntervals,
} from 'core/model/intervals'
import { addMinutes, toEpochMinute } from 'core/model/time'
import type { GoalCard } from './goalCards'
import { noticedCrossings, type GoalCrossing } from './goalCrossings'

/** A crossing that happened while no alert could tell it, and when. */
export type MissedCrossing = GoalCrossing & { at: Date }

/**
 * The time goals that crossed between `since` and `now`, as the notes now
 * say: those a notice would have told (see `noticedCrossings`), each with
 * the moment its clocks' total passed the target.
 */
export function missedCrossings(
	cards: GoalCard[],
	tasks: Task[],
	since: Date,
	now: Date
): MissedCrossing[] {
	const crossings = noticedCrossings(
		cards.flatMap((card): GoalCrossing[] => {
			if (card.goal.kind !== 'time' || card.target === null) return []
			if (card.state === 'over') return [{ card, sound: 'over' }]
			if (card.state === 'done') return [{ card, sound: 'reached' }]
			return []
		})
	)
	return crossings.flatMap((crossing) => {
		const target = crossing.card.target ?? 0
		// Minutes are whole: over a limit is one minute past it.
		const minutes =
			crossing.sound === 'over' ? Math.floor(target) + 1 : Math.ceil(target)
		const at = crossedAt(goalIntervals(crossing.card, tasks, now), minutes)
		return at && at > since && at <= now ? [{ ...crossing, at }] : []
	})
}

/** The clocks counting toward a time goal, in time order. */
function goalIntervals(card: GoalCard, tasks: Task[], now: Date): Interval[] {
	const { tag } = card
	if (tag !== null) {
		const tagged = tasks.filter((task) => task.tags.includes(tag))
		return mergeIntervals(tasksToIntervals(tagged, now))
	}
	const own = tasks.filter((task) => task.name === card.key.taskName)
	return tasksToIntervals(own, now).sort(
		(a, b) => a.start.valueOf() - b.start.valueOf()
	)
}

/**
 * The moment the intervals' total reaches `minutes`, counted as the stats
 * count them (whole minutes between truncated ends); null if it never does.
 */
export function crossedAt(intervals: Interval[], minutes: number): Date | null {
	let total = 0
	for (const interval of intervals) {
		const length = intervalMinutes(interval)
		if (total + length >= minutes) {
			const start = new Date(toEpochMinute(interval.start) * 60_000)
			return addMinutes(start, minutes - total)
		}
		total += length
	}
	return null
}
