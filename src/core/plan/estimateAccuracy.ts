import { ESTIMATE_ICON } from 'core/model/estimate'
import { formatGoalMinutes } from 'core/model/goals'
import { noticeIconOf, noticeTask } from 'core/model/noticeText'
import type { Task } from 'core/model/types/tasks'
import { missedPercent, planTasks } from './planTasks'

/**
 * How the estimates of the tasks completed between `before` and `after`
 * turned out, one line each; null for none. A task without any time tracked
 * has nothing to compare, and one that was not in the note before was
 * renamed or pasted, not completed.
 */
export function describeAccuracy(
	before: readonly Task[],
	after: readonly Task[],
	now: Date
): string | null {
	const open = new Set(
		planTasks(before, now)
			.filter((task) => !task.done)
			.map((task) => task.name)
	)
	const lines = planTasks(after, now).flatMap(
		({ name, done, estimate, spent }) =>
			done && estimate && spent > 0 && open.has(name)
				? [accuracyLine(name, spent, estimate)]
				: []
	)
	return lines.length > 0 ? lines.join('\n') : null
}

function accuracyLine(name: string, spent: number, estimate: number): string {
	const missed = missedPercent(spent, estimate)
	const verdict =
		missed === 0
			? 'as long as estimated'
			: `${Math.abs(missed)}% ${missed > 0 ? 'longer' : 'less'} than estimated`
	const icon = noticeIconOf('info', { id: ESTIMATE_ICON, color: undefined })
	return `${icon} ${noticeTask(name)} took ${verdict}: ${formatGoalMinutes(spent)} of ${formatGoalMinutes(estimate)}.`
}
