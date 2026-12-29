import type { PlannedEnd } from 'core/plan/plannedEnds'
import type TaskTimeTracker from 'main'

const listeners = new Set<(path: string) => void>()

/**
 * Told the note whose day got another end from the Plan tab, by an undo or
 * a redo too. Returns the unsubscribe.
 */
export function onPlannedEnd(listener: (path: string) => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** `paths` are the notes of the days whose end changes. */
export async function savePlannedEnds(
	plugin: TaskTimeTracker,
	ends: PlannedEnd[],
	paths: readonly string[]
): Promise<void> {
	plugin.settings.plannedDayEnds = ends
	for (const path of paths) {
		for (const listener of listeners) listener(path)
	}
	await plugin.saveSettings()
}
