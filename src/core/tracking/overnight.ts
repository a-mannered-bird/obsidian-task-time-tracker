import type { Task } from 'core/model/types/tasks'
import type { DailyLog } from 'core/notes/dailyLogs'

/** A clock left running in a note earlier than the one tracked today. */
export type OvernightClock = {
	taskName: string
	start: Date
	/** That note's end of day, when it can end the clock (after its start, past). */
	dayEnd: Date | null
}

export function findOvernightClocks(
	tasks: Task[],
	dayEnd: Date | null,
	now: Date
): OvernightClock[] {
	return tasks.flatMap((task) =>
		task.clocks
			.filter((clock) => clock.end === null)
			.map((clock) => ({
				taskName: task.name,
				start: clock.start,
				dayEnd: dayEnd && dayEnd > clock.start && dayEnd <= now ? dayEnd : null,
			}))
	)
}

/** The latest earlier note, holding clocks left running. */
export type OvernightNote = {
	log: DailyLog
	clocks: OvernightClock[]
}
