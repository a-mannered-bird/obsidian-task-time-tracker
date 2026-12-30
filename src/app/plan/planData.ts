import { formatLocalDate } from 'core/model/time'
import type { DailyLog } from 'core/notes/dailyLogs'
import { buildDayPlan, type DayPlan } from 'core/plan/dayPlan'
import { dayRoom, type DayRoom } from 'core/plan/dayShort'
import { extendedEndOf } from 'core/plan/extendedEnd'
import { ignoredOn } from 'core/plan/ignored'
import { NO_OVERRIDES, plannedBoundsOf } from 'core/plan/plannedBounds'
import { periodRules } from 'app/kit/periodNotes'
import type TaskTimeTracker from 'main'

/**
 * Whether the note's day fits its estimates. The other notes only count once
 * the index holds them: see needsHistory for when they matter.
 */
export function dayRoomOf(
	{ settings, vaultTasks }: TaskTimeTracker,
	note: DailyLog,
	now: Date
): DayRoom {
	return dayRoom({
		day: note.date,
		now,
		tasks: note.tasks,
		dayStart: note.dayStart,
		dayEnd: note.dayEnd,
		notes: vaultTasks.isReady ? vaultTasks.notes() : [],
		...plannedBoundsOf(settings.plannedDayBounds, note),
		extendedEnd: extendedEndOf(settings.extendedDayEnd, note.date),
	})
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
		tagGoals: log.tagGoals,
		dayStart: log.dayStart,
		dayEnd: log.dayEnd,
		notes: plugin.vaultTasks.notes(),
		rules: periodRules(settings),
		// A day done is reviewed with the bounds it had, not those expected.
		...(review
			? NO_OVERRIDES
			: plannedBoundsOf(settings.plannedDayBounds, log)),
		extendedEnd: review
			? null
			: extendedEndOf(settings.extendedDayEnd, log.date),
		ignored: ignoredOn(
			settings.ignoredPlanSuggestions,
			formatLocalDate(log.date)
		),
		ignoredWarnings: settings.ignoredPlanWarnings,
		review,
	})
}
