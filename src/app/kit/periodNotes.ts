import type { PeriodNotes, PeriodRules } from 'core/goals/goalCards'
import { metricRuleOf, type MetricSettings } from 'core/goals/goalStyle'
import type { WeekStart } from 'core/notes/periods'
import type TaskTimeTracker from 'main'

/** How weeks start and metrics combine, as the settings say. */
export function periodRules(settings: {
	firstDayOfWeek: WeekStart
	metricSettings: MetricSettings
}): PeriodRules {
	return {
		weekStart: settings.firstDayOfWeek,
		ruleOf: metricRuleOf(settings.metricSettings),
	}
}

/**
 * What any note's period goals are judged on: the vault's notes as the
 * index holds them. Until it is built there are none, so callers judging
 * period goals build it first (see hasPeriodGoals).
 */
export function periodNotes(plugin: TaskTimeTracker): PeriodNotes {
	return {
		...periodRules(plugin.settings),
		notes: plugin.vaultTasks.isReady ? plugin.vaultTasks.notes() : [],
	}
}
