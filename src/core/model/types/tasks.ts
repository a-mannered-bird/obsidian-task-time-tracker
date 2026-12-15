import type { GoalLine, MalformedGoalLine } from './goals'

/** A work session on a task. `end` is null while the clock is running. */
export type Clock = {
	start: Date
	end: Date | null
	lineIndex: number
}

/** The two timestamps of a clock line; `end` is null while it runs. */
export type ClockTimes = {
	start: Date
	end: Date | null
}

export type FinishedClockTimes = ClockTimes & { end: Date }

/**
 * A clock line found again by content rather than by line index, which
 * shifts whenever lines are inserted above it.
 */
export type ClockKey = ClockTimes & { taskName: string }

/** A stretch of the day a task is planned for, from a `plan:` line. */
export type PlannedSlot = Interval & { lineIndex: number }

/** A `plan:` line found again by content, as ClockKey. */
export type SlotKey = Interval & { taskName: string }

/** A `clock:` or `plan:` line that cannot be read, its text as written. */
export type MalformedTimesLine = {
	lineIndex: number
	text: string
	problem: string
}

/** A `note:` line under a task: one line of the task's note. */
export type NoteFieldLine = {
	lineIndex: number
	text: string
}

/**
 * A task line and what is under it, all that can be read without knowing
 * the day of the note.
 */
export type TaskBlock = {
	/** Task label without checkbox and tags. */
	name: string
	tags: string[]
	ticked: boolean
	lineIndex: number
	/** Goal lines under the task, in note order; normally above the clocks. */
	goals: GoalLine[]
	malformedGoals: MalformedGoalLine[]
	/** Note lines, normally between the goal lines and the planned slots. */
	noteFields: NoteFieldLine[]
	/** `plan:` lines, unread. */
	planLines: UnreadLine[]
	/** `clock:` lines, unread. */
	clockLines: UnreadLine[]
	/** The other lines indented under the task, which are the user's. */
	userLines: number[]
}

/** The text after the word of a line, read once the note's day is known. */
type UnreadLine = { lineIndex: number; text: string }

export type Task = Omit<TaskBlock, 'planLines' | 'clockLines'> & {
	/** Planned slots, in note order; normally between the notes and the clocks. */
	slots: PlannedSlot[]
	malformedPlans: MalformedTimesLine[]
	clocks: Clock[]
	malformedClocks: MalformedTimesLine[]
}

/** A closed time span, used for all interval arithmetic. */
export type Interval = {
	start: Date
	end: Date
}
export type MinutesByKey = Record<string, number>
