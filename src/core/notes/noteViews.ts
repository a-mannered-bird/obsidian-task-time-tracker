/**
 * How a tab last showed a note: the zoom chosen for it, if one was, and the
 * place at the top of the view, if it was scrolled. Each tab gives both
 * their unit, one that survives a change of zoom or of window.
 */
export type NoteView = { zoom?: number; top?: number }

/** Views by note path, the most recently changed last. */
export type NoteViews = Record<string, NoteView>

/** Notes whose view is remembered; the oldest are forgotten first. */
export const REMEMBERED_VIEWS = 100

export function rememberView(
	views: NoteViews,
	path: string,
	change: NoteView
): NoteViews {
	const view = { ...views[path], ...change }
	const others = Object.entries(views).filter(([key]) => key !== path)
	return Object.fromEntries(
		[...others, [path, view] as const].slice(-REMEMBERED_VIEWS)
	)
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value)
}

export function readNoteViews(saved: unknown): NoteViews {
	if (typeof saved !== 'object' || saved === null) return {}
	const views: NoteViews = {}
	const entries: [string, unknown][] = Object.entries(saved)
	for (const [path, value] of entries) {
		if (typeof value !== 'object' || value === null) continue
		const view: NoteView = {}
		if ('zoom' in value && isFiniteNumber(value.zoom)) view.zoom = value.zoom
		if ('top' in value && isFiniteNumber(value.top)) view.top = value.top
		views[path] = view
	}
	return views
}
