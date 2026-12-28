import type { Interval, Task } from 'core/model/types/tasks'
import {
	intervalMinutes,
	mergeIntervals,
	tasksToIntervals,
} from 'core/model/intervals'
import { isLimit } from 'core/model/goals'
import { addMinutes, toEpochMinute } from 'core/model/time'
import { allGoalsState } from './allGoals'
import type { GoalCard } from './goalCards'
import type { GoalCrossing } from './goalCrossings'

/** A limit gone over while no alert could tell it, and when. */
export type MissedCrossing = GoalCrossing & { at: Date }

/**
 * The time limits gone over between `since` and `now`, as the notes now say,
 * each with the moment its clocks' total passed it. Goals reached are left
 * out: another device has often told them already (dropped 2026-12-15).
 */
export function missedCrossings(
	cards: GoalCard[],
	tasks: Task[],
	since: Date,
	now: Date
): MissedCrossing[] {
	return cards.flatMap((card): MissedCrossing[] => {
		if (card.goal.kind !== 'time' || card.target === null) return []
		if (card.state !== 'over') return []
		// Minutes are whole: over a limit is one minute past it.
		const minutes = Math.floor(card.target) + 1
		const at = crossedAt(goalIntervals(card, tasks, now), minutes)
		return at && at > since && at <= now ? [{ card, sound: 'over', at }] : []
	})
}

/**
 * Whether a clock still running completed the day between `since` and `now`:
 * the last time target reached was, by that clock. One stopped since may
 * have been stopped on another device, which celebrated the day already.
 * `cards` are those taking part in "All goals reached".
 */
export function missedPerfectDay(
	cards: GoalCard[],
	tasks: Task[],
	since: Date,
	now: Date
): boolean {
	if (allGoalsState(cards) === 'open') return false
	const stopped = tasks.map((task) => ({
		...task,
		clocks: task.clocks.filter((clock) => clock.end !== null),
	}))
	const reached = cards.flatMap((card) => {
		if (card.goal.kind !== 'time' || isLimit(card.goal)) return []
		if (card.target === null) return []
		const at = crossedAt(goalIntervals(card, tasks, now), card.target)
		if (!at) return []
		const stillRuns =
			crossedAt(goalIntervals(card, stopped, now), card.target) === null
		return [{ at, stillRuns }]
	})
	if (reached.length === 0) return false
	const completedAt = Math.max(...reached.map(({ at }) => at.valueOf()))
	return (
		completedAt > since.valueOf() &&
		completedAt <= now.valueOf() &&
		reached.some(
			({ at, stillRuns }) => stillRuns && at.valueOf() === completedAt
		)
	)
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
