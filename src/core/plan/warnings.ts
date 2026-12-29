import { moment } from 'obsidian'
import type { Goal, GoalPeriod } from 'core/model/types/goals'
import { GOAL_PERIODS } from 'core/model/goals'
import { plural } from 'core/model/plural'
import { formatHoursMinutes } from 'core/model/time'
import type { PeriodDay } from 'core/notes/periodGoals'
import { formatGoalNumber } from 'core/goals/goalEdits'
import { formatSpeed, hasSpeed } from 'core/goals/goalSpeed'
import { checkNeed, isCheckBehind, type CheckNeed } from './checkNeeds'
import {
	estimateFloors,
	goalsOf,
	metricShare,
	periodShare,
	type MetricNeed,
	type PeriodShare,
	type PlanContext,
} from './estimates'
import type { DayCapacity } from './capacity'
import { dayFixes, describeDayFix, type DayFix } from './dayFixes'
import { planFit, type PlanTask } from './planTasks'
import { hasTarget, type Suggestion } from './suggestions'
import { tagNeeds, type TagNeed } from './tagNeeds'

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
	| { kind: 'tag-short'; need: TagNeed }
	| { kind: 'no-estimate'; name: string; period: GoalPeriod; fix: number }
	| { kind: 'check-behind'; name: string; need: CheckNeed }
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

/**
 * The warnings of the plan, the day's capacity first, then the tag goals,
 * then each task's in the note's order. A top-up never goes over the task's "at most" limit: a
 * goal it cannot reach under it says nothing, the limit's own warning
 * telling of an estimate over it. A ticked task has none. A task without an
 * estimate whose goals ask for time that day is warned of once its
 * suggestion is ignored for the day, otherwise the warning would repeat the
 * suggestion; one always ignored is left alone, or it would come back daily.
 */
export function planWarnings(
	context: PlanContext,
	note: Pick<PeriodDay, 'tasks' | 'tagGoals'>,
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
	for (const need of tagNeeds(context, note, rows)) {
		warnings.push({ kind: 'tag-short', need })
	}
	for (const row of rows) {
		const goals = goalsOf(note.tasks.filter((task) => task.name === row.name))
		if (row.done) continue
		const behind = mostBehind(context, row.name, goals)
		if (behind) {
			warnings.push({ kind: 'check-behind', name: row.name, need: behind })
		}
		if (row.estimate === null) {
			const ignored = suggestions.find(
				(suggestion) =>
					suggestion.name === row.name &&
					suggestion.ignored === 'day' &&
					suggestion.source.kind === 'note'
			)
			const period = ignored && periodAsking(context, row, goals)
			if (ignored && period) {
				warnings.push({
					kind: 'no-estimate',
					name: row.name,
					period,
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
		if (metric && topUp(metric.minutes) > estimate) {
			warnings.push({
				kind: 'metric-short',
				name: row.name,
				need: metric,
				estimate,
				fix: topUp(metric.minutes),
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

/** The yes/no goal of the task furthest behind, if one is. */
function mostBehind(
	context: PlanContext,
	name: string,
	goals: readonly Goal[]
): CheckNeed | null {
	const missing = (need: CheckNeed) => need.left - need.usualDays
	return goals
		.flatMap((goal) =>
			goal.kind === 'check' ? (checkNeed(context, name, goals, goal) ?? []) : []
		)
		.filter(isCheckBehind)
		.reduce<CheckNeed | null>(
			(most, need) => (most && missing(most) >= missing(need) ? most : need),
			null
		)
}

/** The shortest period with a goal asking the task for time that day. */
function periodAsking(
	context: PlanContext,
	row: PlanTask,
	goals: readonly Goal[]
): GoalPeriod | null {
	const asks = (goal: Goal): boolean => {
		if (!hasTarget(goal)) return false
		if (goal.period === 'day') return true
		switch (goal.kind) {
			case 'time':
				return periodShare(context, row.name, goal).minutes > row.spent
			case 'metric':
				return (
					hasSpeed(goal, context.periods.ruleOf) &&
					(metricShare(context, row.name, goals, goal)?.left ?? 0) > 0
				)
			case 'check': {
				// Every usual day left is needed; past that, it is behind.
				const need = checkNeed(context, row.name, goals, goal)
				return need !== null && need.left === need.usualDays
			}
		}
	}
	return (
		GOAL_PERIODS.find((period) =>
			goals.some((goal) => goal.period === period && asks(goal))
		) ?? null
	)
}

/**
 * What a warning's button does: `dayFix` for the whole day, `searchTag` to
 * look for the tag's tasks; without either, it writes the warning's `fix`.
 */
export type WarningAction = {
	label: string
	dayFix?: DayFix
	searchTag?: string
}

/** A warning as the Plan tab shows it, a button per action. */
export type WarningText = {
	text: string
	detail: string
	actions: WarningAction[]
}

export const PERIOD_ADJECTIVE = {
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
				text: `${warning.name}: ${PERIOD_ADJECTIVE[warning.period]} goal with no estimate`,
				detail: 'Its suggestion was ignored',
				actions: [{ label: `Add with ${time(warning.fix)}` }],
			}
		case 'metric-short': {
			const { goal, share, speed, minutes } = warning.need
			const amount = (value: number) =>
				`${formatGoalNumber(value, goal.decimalComma)} ${goal.unit || goal.metric}`
			const asked =
				goal.period === 'day'
					? amount(share.target)
					: `today’s ${amount(share.target)} of its ${PERIOD_ADJECTIVE[goal.period]} goal`
			return {
				text: `${warning.name}: ${asked} needs about ${time(minutes)}`,
				detail: `${amount(share.left)} to go at your usual ${formatSpeed(speed, goal)} on ${moment(day).format('dddd')}s`,
				actions: [{ label: `Top up to ${time(warning.fix)}` }],
			}
		}
		case 'tag-short': {
			const { goal, target, tracked, planned } = warning.need
			const sofar = `${time(tracked)} tracked, ${time(planned)} more estimated`
			return {
				text:
					goal.period === 'day'
						? `${goal.tag}: daily goal of ${time(target)} won’t be reached`
						: `${goal.tag}: falling behind its ${PERIOD_ADJECTIVE[goal.period]} goal`,
				detail:
					goal.period === 'day'
						? sofar
						: `Today’s share is ${time(target)}: ${sofar}`,
				actions: [{ label: 'Edit estimates', searchTag: goal.tag }],
			}
		}
		case 'check-behind': {
			const { goal, left, usualDays, daysLeft } = warning.need
			const adjective = PERIOD_ADJECTIVE[goal.period]
			const lost = left > daysLeft
			const days = lost
				? `${plural(daysLeft, 'day')} left`
				: `${plural(usualDays, 'usual day')} left`
			return {
				text: lost
					? `${warning.name}: ${adjective} goal won’t be reached`
					: `${warning.name}: falling behind its ${adjective} goal`,
				detail: `${goal.metric}: ${plural(left, 'day')} to go, ${days}`,
				actions: [],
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
