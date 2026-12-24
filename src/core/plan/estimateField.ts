import type { TimeGoal } from 'core/model/types/goals'
import { formatGoalMinutes } from 'core/model/goals'
import {
	parseTypedTimeTargetEdit,
	stepTypedTimeTarget,
	timeTargetAfter,
} from 'core/goals/goalEdits'
import { NEW_TASK_ESTIMATE } from './estimates'
import type { UsualTime } from './usual'

/** Without the `<` a goal's own message offers: an estimate has no limit. */
const ESTIMATE_PROBLEM = 'Type a time, like 1h30m or 45m'

/** An estimate as the goals' field helpers take it: a minimum of the day. */
function asGoal(minutes: number): TimeGoal {
	return { kind: 'time', minutes, atMost: false, period: 'day' }
}

/**
 * The estimate typed in a field showing `current`, read like a time goal's
 * target: `1h30m`, `1h30`, `90` (minutes), or `+15m` and `-15m` from the
 * current one.
 */
export function typedEstimate(
	text: string,
	current: number
): { minutes: number } | { error: string } {
	const edit = parseTypedTimeTargetEdit(text, ESTIMATE_PROBLEM)
	if ('error' in edit) return edit
	const { minutes, atMost } = timeTargetAfter(asGoal(current), edit)
	return atMost
		? { error: 'An estimate has no limit, type a time like 1h30m' }
		: { minutes }
}

/** The typed estimate one arrow press up or down. */
export function stepTypedEstimate(
	text: string,
	current: number,
	direction: 1 | -1
): string {
	return stepTypedTimeTarget(asGoal(current), text, direction)
}

/**
 * What the prompt for a picked task starts with: the estimate it has, else
 * its usual time on the weekday, else a new task's.
 */
export function offeredEstimate(
	current: number | null,
	usual: UsualTime | null
): string {
	return formatGoalMinutes(current ?? usual?.median ?? NEW_TASK_ESTIMATE)
}
