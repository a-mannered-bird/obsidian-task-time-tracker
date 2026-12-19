import { formatLocalDate } from 'core/model/time'
import type { DailyLog } from 'core/notes/dailyLogs'
import { buildDayPlan, type DayPlan } from 'core/plan/dayPlan'
import { ignoredOn } from 'core/plan/ignored'
import { periodRules } from 'app/kit/periodNotes'
import type TaskTimeTracker from 'main'

/**
 * Ends of day set in the Plan tab, by note day (`YYYY-MM-DD`), in minutes
 * after its midnight. In memory only: never written, gone on reload.
 */
const endOverrides = new Map<string, number>()

export function endOverrideOf(date: Date): number | null {
	return endOverrides.get(formatLocalDate(date)) ?? null
}

export function setEndOverride(date: Date, minutes: number | null): void {
	const key = formatLocalDate(date)
	if (minutes === null) endOverrides.delete(key)
	else endOverrides.set(key, minutes)
}

/**
 * The plan of the note's day from the vault's notes as the index holds
 * them; null until the index is built (see VaultTaskIndex.ensureBuilt).
 */
export function dayPlanOf(
	plugin: TaskTimeTracker,
	log: DailyLog,
	now: Date,
	review: boolean
): DayPlan | null {
	if (!plugin.vaultTasks.isReady) return null
	const { settings } = plugin
	return buildDayPlan({
		day: log.date,
		now,
		tasks: log.tasks,
		dayStart: log.dayStart,
		dayEnd: log.dayEnd,
		notes: plugin.vaultTasks.notes(),
		rules: periodRules(settings),
		endOverride: endOverrideOf(log.date),
		ignored: ignoredOn(
			settings.ignoredPlanSuggestions,
			formatLocalDate(log.date)
		),
		review,
	})
}
