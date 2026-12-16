import {
	currentTarget,
	createTrackingNote,
	dayAfterCurrent,
} from 'app/vault/target'
import { getDailyNoteFile } from 'core/notes/dailyNotes'
import type TaskTimeTracker from 'main'

/**
 * Opens the plan of the day after the current one, its note created from the
 * template when there is none yet; an existing note is opened as it is.
 */
export async function planTomorrow(plugin: TaskTimeTracker): Promise<void> {
	// Asks where tracking goes first when nobody chose, as any command does.
	if (!(await currentTarget(plugin))) return
	const config = plugin.getDailyNotesConfig()
	if (!config) return
	const tomorrow = await dayAfterCurrent(plugin, config)
	const file =
		getDailyNoteFile(plugin.app, config, tomorrow) ??
		(await createTrackingNote(plugin, tomorrow))
	await plugin.openPlan(file)
}

export function registerPlanTomorrowCommand(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'plan-tomorrow',
		name: 'Plan tomorrow',
		icon: 'calendar-plus',
		callback: () => void planTomorrow(plugin),
	})
}
