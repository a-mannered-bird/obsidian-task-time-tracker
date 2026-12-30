import type { ToggleOptions } from './toggle'
import type { HandOff } from './handOff'
import type { Task } from 'core/model/types/tasks'

export type RunNoticeInput = {
	/** The Tracker tab is on screen, showing the note written to. */
	inView: boolean
	/** Started with a control of the view rather than with a command. */
	fromTab: boolean
	/** The user typed when it happened. */
	typedTime: boolean
	/** It started a task the note did not have. */
	startedNewTask: boolean
}

/** `unlessAlerted`: only as long as the change raises no other notice. */
export type RunNotice = 'show' | 'unlessAlerted' | 'none'

/**
 * Whether a tracking run needs a notice. Out of sight of the tab, always:
 * nothing else tells it. In view, the rows do, and have the buttons typing
 * a time, except for a task that had no row yet: only the notice's Change
 * can correct its start.
 */
export function runNotice({
	inView,
	fromTab,
	typedTime,
	startedNewTask,
}: RunNoticeInput): RunNotice {
	if (!inView) return 'show'
	if (startedNewTask && !typedTime) return 'show'
	return fromTab ? 'none' : 'unlessAlerted'
}

export function asksTime(steps: readonly ToggleOptions[]): boolean {
	return steps.some((step) => step.timeTravel || step.setDuration)
}

export function startsNewTask(
	{ started }: HandOff,
	before: readonly Task[]
): boolean {
	const known = new Set(before.map((task) => task.name))
	return started.some(({ taskName }) => !known.has(taskName))
}
