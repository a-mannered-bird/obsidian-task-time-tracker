import type { TagGoal } from 'core/model/types/goals'
import type { Task } from 'core/model/types/tasks'
import { getFirstStartOf, getLastEndOf, isRunning } from 'core/model/note'
import { addMinutes, formatLocalDate } from 'core/model/time'
import { addDays, isSameDay } from 'core/notes/dailyNotes'
import type { PeriodRules } from 'core/goals/goalCards'
import {
	dayCapacity,
	hasDayEnded,
	daysBefore,
	weekdayHistory,
	type DayCapacity,
} from './capacity'
import { daysBetween } from './daysBetween'
import { endToExtend } from './extendedEnd'
import {
	warningIgnoredFor,
	warningKey,
	type IgnoredFor,
	type IgnoredWarning,
} from './ignored'
import type { PlanContext } from './planContext'
import type { BoundOverrides } from './plannedBounds'
import { planFit, planTasks, type PlanFit, type PlanTask } from './planTasks'
import { daySpent, type DaySpent } from './spent'
import { planSuggestions, type Suggestion } from './suggestions'
import { planWarnings, type PlanWarning } from './warnings'

/** An earlier note as the plan reads it. */
export type PlanNote = {
	date: Date
	tasks: Task[]
	tagGoals: TagGoal[]
	dayStart: Date | null
	dayEnd: Date | null
}

/** With the start and end of day set in the tab (see plannedBoundsOf). */
export type DayPlanInput = BoundOverrides & {
	/** The note's day, at midnight. */
	day: Date
	now: Date
	tasks: Task[]
	tagGoals: TagGoal[]
	dayStart: Date | null
	dayEnd: Date | null
	/** The vault's daily notes; the note's own is left out. */
	notes: PlanNote[]
	rules: PeriodRules
	/** The end kept for a day past the default one (see extendedEndOf). */
	extendedEnd: number | null
	/** The suggestions ignored on the day, by name (see ignoredOn). */
	ignored: ReadonlyMap<string, IgnoredFor>
	ignoredWarnings: readonly IgnoredWarning[]
	/** The note is of an earlier day, over whatever its end of day. */
	review: boolean
}

/** A warning of the plan, ignored or not. */
export type FoundWarning = {
	warning: PlanWarning
	ignored: IgnoredFor | null
}

export type DayPlan = {
	/** The day is over: a review, without suggestions or warnings. */
	ended: boolean
	capacity: DayCapacity
	/** The end to keep from now on for the day (see endToExtend). */
	endToExtend: number | null
	spent: DaySpent
	tasks: PlanTask[]
	fit: PlanFit
	suggestions: Suggestion[]
	/** Those not ignored on the day. */
	warnings: PlanWarning[]
	/** All of them, in the same order. */
	foundWarnings: FoundWarning[]
}

/**
 * The end of a day under review: its note's, else its last clock's. Null,
 * for the usual one, without clocks or with one never stopped, whose end
 * nobody knows.
 */
function reviewedEnd({
	dayEnd,
	tasks,
}: Pick<DayPlanInput, 'dayEnd' | 'tasks'>): Date | null {
	return dayEnd ?? (tasks.some(isRunning) ? null : getLastEndOf(tasks))
}

/**
 * Everything the Plan tab shows of a day: its capacity, the time spent in
 * it, its tasks and what is left of them, what is suggested and what is
 * warned of. The history is the same weekday's for capacity and usual
 * times, the periods' notes for period goals.
 */
export function buildDayPlan(input: DayPlanInput): DayPlan {
	const { day, tasks } = input
	const notes = input.notes.filter(
		(note) => note.date.valueOf() !== day.valueOf()
	)
	const history = weekdayHistory(notes, day, input.now)
	// Under review, the time since the day must not count as spent in it: its
	// capacity is taken from its midnight, then shown as gone.
	const capacity = dayCapacity({
		...input,
		history,
		firstClock: getFirstStartOf(tasks),
		...(input.review ? { now: day, dayEnd: reviewedEnd(input) } : {}),
	})
	const ended = input.review || hasDayEnded(capacity, day, input.now)
	const now = input.review ? addMinutes(day, capacity.end.minutes) : input.now
	const shown = ended
		? { ...capacity, gone: capacity.capacity, left: 0 }
		: capacity
	const spent = daySpent(
		tasks,
		addMinutes(day, capacity.start.minutes),
		addMinutes(day, capacity.start.minutes + shown.gone)
	)
	const rows = planTasks(tasks, now)
	const fit = planFit(rows, shown)
	if (ended) {
		return {
			ended,
			capacity: shown,
			endToExtend: null,
			spent,
			tasks: rows,
			fit,
			suggestions: [],
			warnings: [],
			foundWarnings: [],
		}
	}
	const context: PlanContext = {
		day,
		now,
		notes: daysBefore(notes, input.now),
		periods: { ...input.rules, date: day, notes },
		between: daysBetween([...notes, { ...input, date: day }], day, now),
	}
	const hasBegun = now >= addMinutes(day, capacity.start.minutes)
	const before = notes.find((note) => isSameDay(note.date, addDays(day, -1)))
	const suggestions = planSuggestions(
		context,
		tasks,
		rows,
		input.ignored,
		hasBegun ? null : before
	)
	const date = formatLocalDate(day)
	const foundWarnings = planWarnings(
		context,
		input,
		rows,
		shown,
		suggestions
	).map((warning) => ({
		warning,
		ignored: warningIgnoredFor(
			input.ignoredWarnings,
			date,
			warningKey(warning)
		),
	}))
	return {
		ended,
		capacity: shown,
		endToExtend: endToExtend({ ...input, history, capacity }),
		spent,
		tasks: rows,
		fit,
		suggestions,
		warnings: foundWarnings
			.filter(({ ignored }) => !ignored)
			.map(({ warning }) => warning),
		foundWarnings,
	}
}
