import { formatLocalDate } from 'core/model/time'
import type { DailyLog } from 'core/notes/dailyLogs'
import { buildDayPlan, type DayPlan } from 'core/plan/dayPlan'
import { dayRoom, type DayRoom } from 'core/plan/dayShort'
import { ignoredOn } from 'core/plan/ignored'
import { plannedEndOf, withPlannedEnd } from 'core/plan/plannedEnds'
import { periodRules } from 'app/kit/periodNotes'
import type TaskTimeTracker from 'main'

const endListeners = new Set<(date: Date) => void>()

/** Told when the tab sets or resets a day's end. Returns the unsubscribe. */
export function onPlannedEnd(listener: (date: Date) => void): () => void {
	endListeners.add(listener)
	return () => endListeners.delete(listener)
}

/** Set the end of the note's day in the tab, or take it back (null). */
export async function setPlannedEnd(
	plugin: TaskTimeTracker,
	note: Pick<DailyLog, 'date' | 'dayEnd'>,
	minutes: number | null
): Promise<void> {
	const { settings } = plugin
	settings.plannedDayEnds = withPlannedEnd(
		settings.plannedDayEnds,
		note,
		minutes,
		new Date()
	)
	for (const listener of endListeners) listener(note.date)
	await plugin.saveSettings()
}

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
		endOverride: plannedEndOf(settings.plannedDayEnds, note),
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
		dayStart: log.dayStart,
		dayEnd: log.dayEnd,
		notes: plugin.vaultTasks.notes(),
		rules: periodRules(settings),
		// A day done is reviewed with the end it had, not the one expected.
		endOverride: review ? null : plannedEndOf(settings.plannedDayEnds, log),
		ignored: ignoredOn(
			settings.ignoredPlanSuggestions,
			formatLocalDate(log.date)
		),
		ignoredWarnings: settings.ignoredPlanWarnings,
		review,
	})
}
