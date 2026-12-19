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

/** A `clock:` line that does not read as a clock, its text as written. */
export type MalformedClockLine = {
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
 * An `estimate:` line under a task, `minutes` null when it does not read as
 * one (it is then kept as written).
 */
export type EstimateLine = {
	lineIndex: number
	text: string
	minutes: number | null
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
	/** Estimate lines, normally right below the goal lines. */
	estimates: EstimateLine[]
	/** Note lines, normally between the estimate and the clocks. */
	noteFields: NoteFieldLine[]
	/** `clock:` lines, unread. */
	clockLines: { lineIndex: number; text: string }[]
	/** The other lines indented under the task, which are the user's. */
	userLines: number[]
}

export type Task = Omit<TaskBlock, 'clockLines'> & {
	clocks: Clock[]
	malformedClocks: MalformedClockLine[]
}

/** A closed time span, used for all interval arithmetic. */
export type Interval = {
	start: Date
	end: Date
}
export type MinutesByKey = Record<string, number>
