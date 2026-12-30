import type { DayTasks, PeriodDay } from 'core/notes/periodGoals'
import type { PeriodContext } from 'core/goals/goalCards'

/** What the plan learns from besides the note: earlier notes, period notes. */
export type PlanContext = {
	day: Date
	now: Date
	/** Earlier notes of every weekday, enough to hold the latest few of each. */
	notes: DayTasks[]
	/** The notes of the periods holding the day, for period goals. */
	periods: PeriodContext
	/** The notes before the day whose own day is not over (see daysBetween). */
	between: PeriodDay[]
}
