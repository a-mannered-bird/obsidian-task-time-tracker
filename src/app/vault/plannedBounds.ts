import type { PlannedBound } from 'core/plan/plannedBounds'
import type TaskTimeTracker from 'main'

const listeners = new Set<(path: string) => void>()

/**
 * Told the note whose day got another start or end from the Plan tab, by an undo or
 * a redo too. Returns the unsubscribe.
 */
export function onPlannedBound(listener: (path: string) => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** `paths` are the notes of the days whose start or end changes. */
export async function savePlannedBounds(
	plugin: TaskTimeTracker,
	bounds: PlannedBound[],
	paths: readonly string[]
): Promise<void> {
	plugin.settings.plannedDayBounds = bounds
	for (const path of paths) {
		for (const listener of listeners) listener(path)
	}
	await plugin.saveSettings()
}
