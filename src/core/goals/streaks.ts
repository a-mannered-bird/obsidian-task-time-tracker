import type { GoalPeriod } from 'core/model/types/goals'

/** A streak, and the longest one before it: the record it has to beat. */
export type Streak = { count: number; previousBest: number }

/**
 * Under it, beating the best says little: a goal's second streak would be a
 * record as soon as it outlasts its first, a 2 after a 1.
 */
const RECORD_FLOOR = 3

/**
 * The streak of verdicts given newest first (met or not), the current one
 * leading; each one not met ends a streak.
 */
export function streakOf(metNewestFirst: Iterable<boolean>): Streak {
	let count: number | null = null
	let run = 0
	let best = 0
	for (const met of metNewestFirst) {
		if (met) {
			run++
			continue
		}
		if (count === null) count = run
		else best = Math.max(best, run)
		run = 0
	}
	if (count === null) return { count: run, previousBest: 0 }
	return { count, previousBest: Math.max(best, run) }
}

/** Longer than every streak before it, once there is a best worth beating. */
export function isRecord({ count, previousBest }: Streak): boolean {
	return previousBest >= RECORD_FLOOR && count > previousBest
}

/** The record was beaten by the last day (or period) counted. */
export function isNewRecord(streak: Streak): boolean {
	return isRecord(streak) && streak.count === streak.previousBest + 1
}

/** `Met 15 days in a row, your longest streak (was 12)`. */
export function describeGoalStreak(streak: Streak, period: GoalPeriod): string {
	const { count, previousBest } = streak
	const text = `Met ${count} ${period}${count === 1 ? '' : 's'} in a row`
	return isRecord(streak)
		? `${text}, your longest streak (was ${previousBest})`
		: text
}
