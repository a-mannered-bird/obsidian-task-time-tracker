import type { App, WorkspaceLeaf } from 'obsidian'
import { sidebarOf } from 'app/kit/sidebar'

type ShownTracker = { app: App; leaf: WorkspaceLeaf; path: string }

const trackers = new Set<ShownTracker>()

/** Told by a daily view while its Tracker tab shows a note. Returns the end. */
export function showsTracker(tracker: ShownTracker): () => void {
	trackers.add(tracker)
	return () => trackers.delete(tracker)
}

/**
 * Whether the user sees the Tracker tab, showing this note when one is
 * given. Not behind another tab nor in a collapsed sidebar, where mobile
 * keeps it most of the time.
 */
export function isTrackerInView(path?: string): boolean {
	return [...trackers].some(
		({ app, leaf, path: shown }) =>
			(path === undefined || path === shown) &&
			!sidebarOf(app, leaf)?.collapsed &&
			leaf.view.containerEl.isShown()
	)
}
