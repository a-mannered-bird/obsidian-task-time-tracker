import type { NoteView } from 'core/notes/noteViews'

const VIEW_SAVE_MS = 500

/**
 * Saves the zoom and scroll of a note once they settle: `soon` gathers the
 * changes, `flush` saves them at once, when the note changes or the view
 * closes.
 */
export function viewSaver(save: (path: string, view: NoteView) => void) {
	let unsaved: { path: string; view: NoteView; timer: number } | null = null

	function flush() {
		if (!unsaved) return
		const { path, view, timer } = unsaved
		unsaved = null
		window.clearTimeout(timer)
		save(path, view)
	}

	function soon(path: string, change: NoteView) {
		if (unsaved && unsaved.path !== path) flush()
		if (unsaved) window.clearTimeout(unsaved.timer)
		unsaved = {
			path,
			view: { ...unsaved?.view, ...change },
			timer: window.setTimeout(flush, VIEW_SAVE_MS),
		}
	}

	return { soon, flush }
}
