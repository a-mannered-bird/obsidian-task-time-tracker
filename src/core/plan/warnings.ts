import { moment } from 'obsidian'
import type { Task } from 'core/model/types/tasks'
import { formatHoursMinutes } from 'core/model/time'
import { formatSpeed } from 'core/goals/goalSpeed'
import {
	estimateFloors,
	goalsOf,
	type MetricNeed,
	type PeriodShare,
	type PlanContext,
} from './estimates'
import type { DayCapacity } from './capacity'
import { dayFixes, describeDayFix, type DayFix } from './dayFixes'
import { planFit, type PlanTask } from './planTasks'
import { hasTarget, type Suggestion } from './suggestions'

/**
 * Where the plan and the day or the goals disagree. `fix` is the estimate
 * the warning's action writes; a day over capacity has `fixes` of its own.
 */
export type PlanWarning =
	| {
			kind: 'over'
			over: number
			need: number
			left: number
			fixes: DayFix[]
	  }
	| {
			kind: 'daily-short'
			name: string
			target: number
			estimate: number
			fix: number
	  }
	| { kind: 'no-estimate'; name: string; fix: number }
	| {
			kind: 'metric-short'
			name: string
			need: MetricNeed
			estimate: number
			fix: number
	  }
	| {
			kind: 'over-limit'
			name: string
			cap: number
			estimate: number
			fix: number
	  }
	| {
			kind: 'period-behind'
			name: string
			share: PeriodShare
			estimate: number
			fix: number
	  }

function roundUp(minutes: number): number {
	return Math.ceil(minutes / 5) * 5
}

/**
 * The warnings of the plan, the day's capacity first, then each task's in
 * the note's order. A top-up never goes over the task's "at most" limit: a
 * goal it cannot reach under it says nothing, the limit's own warning
 * telling of an estimate over it. A ticked task has none. A task with a
 * daily goal and no estimate is warned of once its suggestion is ignored,
 * otherwise the warning would repeat the suggestion.
 */
export function planWarnings(
	context: PlanContext,
	tasks: readonly Task[],
	rows: readonly PlanTask[],
	capacity: Pick<DayCapacity, 'start' | 'gone' | 'left'>,
	suggestions: readonly Suggestion[]
): PlanWarning[] {
	const warnings: PlanWarning[] = []
	const fit = planFit(rows, capacity)
	if (fit.over > 0) {
		warnings.push({
			kind: 'over',
			over: fit.over,
			need: fit.need,
			left: capacity.left,
			fixes: dayFixes(rows, capacity),
		})
	}
	for (const row of rows) {
		const goals = goalsOf(tasks.filter((task) => task.name === row.name))
		if (row.done) continue
		if (row.estimate === null) {
			const ignored = suggestions.find(
				(suggestion) =>
					suggestion.name === row.name &&
					suggestion.ignored &&
					suggestion.source.kind === 'note'
			)
			const daily = goals.some(
				(goal) => goal.period === 'day' && hasTarget(goal)
			)
			if (ignored && daily) {
				warnings.push({
					kind: 'no-estimate',
					name: row.name,
					fix: ignored.estimate.minutes,
				})
			}
			continue
		}
		const estimate = row.estimate
		const floors = estimateFloors(context, row.name, goals, row.spent)
		const { cap } = floors
		const topUp = (minutes: number) =>
			cap === null ? minutes : Math.min(minutes, cap)
		if (floors.daily !== null && topUp(floors.daily) > estimate) {
			warnings.push({
				kind: 'daily-short',
				name: row.name,
				target: floors.daily,
				estimate,
				fix: topUp(floors.daily),
			})
		}
		const metric = floors.metric
		if (metric && topUp(roundUp(metric.minutes)) > estimate) {
			warnings.push({
				kind: 'metric-short',
				name: row.name,
				need: metric,
				estimate,
				fix: topUp(roundUp(metric.minutes)),
			})
		}
		if (cap !== null && estimate > cap) {
			warnings.push({
				kind: 'over-limit',
				name: row.name,
				cap,
				estimate,
				fix: cap,
			})
		}
		const period = floors.period
		if (period && topUp(period.minutes) > estimate) {
			warnings.push({
				kind: 'period-behind',
				name: row.name,
				share: period,
				estimate,
				fix: topUp(period.minutes),
			})
		}
	}
	return warnings
}

/** `dayFix` is the one the button does, for the warning on the whole day. */
export type WarningAction = { label: string; dayFix?: DayFix }

/** A warning as the Plan tab shows it, a button per action. */
export type WarningText = {
	text: string
	detail: string
	actions: WarningAction[]
}

const PERIOD_ADJECTIVE = {
	day: 'daily',
	week: 'weekly',
	month: 'monthly',
	year: 'yearly',
}

export function describePlanWarning(
	warning: PlanWarning,
	day: Date
): WarningText {
	const time = formatHoursMinutes
	switch (warning.kind) {
		case 'over':
			return {
				text: `Over capacity by ${time(warning.over)}`,
				detail: `${time(warning.need)} left to do, ${time(warning.left)} left in the day`,
				actions: warning.fixes.map((dayFix) => ({
					label: describeDayFix(dayFix),
					dayFix,
				})),
			}
		case 'daily-short':
			return {
				text: `${warning.name}: daily goal of ${time(warning.target)} won’t be reached`,
				detail: `Estimated ${time(warning.estimate)}`,
				actions: [{ label: `Top up to ${time(warning.fix)}` }],
			}
		case 'no-estimate':
			return {
				text: `${warning.name}: daily goal with no estimate`,
				detail: 'Its suggestion was ignored',
				actions: [{ label: `Add with ${time(warning.fix)}` }],
			}
		case 'metric-short': {
			const { goal, left, speed, minutes } = warning.need
			const unit = goal.unit || goal.metric
			return {
				text: `${warning.name}: ${goal.target} ${unit} needs about ${time(roundUp(minutes))}`,
				detail: `${left} ${unit} to go at your usual ${formatSpeed(speed, goal)} on ${moment(day).format('dddd')}s`,
				actions: [{ label: `Top up to ${time(warning.fix)}` }],
			}
		}
		case 'over-limit':
			return {
				text: `${warning.name}: estimate over its limit of ${time(warning.cap)}`,
				detail: `Estimated ${time(warning.estimate)}`,
				actions: [{ label: `Lower to ${time(warning.fix)}` }],
			}
		case 'period-behind': {
			const { share } = warning
			return {
				text: `${warning.name}: falling behind its ${PERIOD_ADJECTIVE[share.goal.period]} goal`,
				detail: `Today’s share is ${time(share.minutes)}, estimated ${time(warning.estimate)}`,
				actions: [{ label: `Top up to ${time(warning.fix)}` }],
			}
		}
	}
}
