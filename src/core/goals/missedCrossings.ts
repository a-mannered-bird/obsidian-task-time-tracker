import type { Interval } from 'core/model/types/tasks'
import {
	intervalMinutes,
	mergeIntervals,
	tasksToIntervals,
} from 'core/model/intervals'
import { isLimit } from 'core/model/goals'
import { addMinutes, formatClockMinutes, toEpochMinute } from 'core/model/time'
import { isSameDay } from 'core/notes/dailyNotes'
import { onDay } from 'core/notes/dayNames'
import type { DayTasks } from 'core/notes/periodGoals'
import { allGoalsState } from './allGoals'
import { periodDaysSoFar, type GoalCard, type PeriodNotes } from './goalCards'
import type { GoalCrossing } from './goalCrossings'

/** A crossing no alert could tell when it happened. */
export type MissedCrossing = GoalCrossing & {
	/** `at 14:20`, `yesterday at 14:20`. */
	when: string
}

/**
 * The time goals crossed between `since` and `now`: the limits gone over, and
 * the targets reached by a clock still running. One stopped since may have
 * been stopped on another device, which told the goal already.
 * `cards` are the goals as they are now, `note` holds the clocks as they were
 * found.
 */
export function missedCrossings(
	cards: GoalCard[],
	note: DayTasks,
	since: Date,
	now: Date,
	periods: PeriodNotes
): MissedCrossing[] {
	return cards.flatMap((card): MissedCrossing[] => {
		const { goal, target, state } = card
		if (goal.kind !== 'time' || target === null) return []
		const reached = state === 'done' && !isLimit(goal)
		if (state !== 'over' && !reached) return []
		const days = periodDaysSoFar(
			{ ...periods, date: note.date },
			goal.period,
			note.tasks
		)
		// Minutes are whole: over a limit is one minute past it.
		const minutes = reached ? target : Math.floor(target) + 1
		const crossed = crossingOf(card, days, minutes, now)
		if (!crossed || crossed.at <= since || crossed.at > now) return []
		if (reached && !crossed.stillRuns) return []
		return [
			{
				card,
				sound: reached ? 'reached' : 'over',
				when: describeWhen(crossed.at, goal.period !== 'day', now),
			},
		]
	})
}

/** A period goal may have crossed days ago: its day is named then. */
function describeWhen(at: Date, ofPeriod: boolean, now: Date): string {
	const time = `at ${formatClockMinutes(at.getHours() * 60 + at.getMinutes())}`
	return ofPeriod && !isSameDay(at, now) ? `${onDay(at, now)} ${time}` : time
}

/**
 * Whether a clock still running completed the day between `since` and `now`:
 * the last time target reached was, by that clock. One stopped since may
 * have been stopped on another device, which celebrated the day already.
 * `cards` are those taking part in "All goals reached".
 */
export function missedPerfectDay(
	cards: GoalCard[],
	note: DayTasks,
	since: Date,
	now: Date
): boolean {
	if (allGoalsState(cards) === 'open') return false
	const reached = cards.flatMap((card) => {
		if (card.goal.kind !== 'time' || isLimit(card.goal)) return []
		if (card.target === null) return []
		return crossingOf(card, [note], card.target, now) ?? []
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

/**
 * When the goal's clocks over the days passed `minutes`, and whether it took
 * a clock still running; null if they never did.
 */
function crossingOf(
	card: GoalCard,
	days: DayTasks[],
	minutes: number,
	now: Date
): { at: Date; stillRuns: boolean } | null {
	const at = crossedAt(goalIntervals(card, days, now), minutes)
	if (!at) return null
	const stopped = days.map((day) => ({
		...day,
		tasks: day.tasks.map((task) => ({
			...task,
			clocks: task.clocks.filter((clock) => clock.end !== null),
		})),
	}))
	const stillRuns =
		crossedAt(goalIntervals(card, stopped, now), minutes) === null
	return { at, stillRuns }
}

/**
 * The clocks counting toward a time goal, in time order; a tag's overlaps
 * count once within a day, as in its total.
 */
function goalIntervals(
	card: GoalCard,
	days: DayTasks[],
	now: Date
): Interval[] {
	const { tag, key } = card
	return days
		.flatMap(({ tasks }) =>
			tag !== null
				? mergeIntervals(
						tasksToIntervals(
							tasks.filter((task) => task.tags.includes(tag)),
							now
						)
					)
				: tasksToIntervals(
						tasks.filter((task) => task.name === key.taskName),
						now
					)
		)
		.sort((a, b) => a.start.valueOf() - b.start.valueOf())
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
