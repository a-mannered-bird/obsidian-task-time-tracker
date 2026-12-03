type Span = { top: number; bottom: number }

export type PopoverPlace = {
	side: 'below' | 'above'
	/** Height left on that side; a taller popover has to scroll. */
	room: number
}

/**
 * Where a popover `height` tall opens around its anchor: below it, unless it
 * only fits above, or fits neither way and has more room there.
 */
export function popoverPlace(
	anchor: Span,
	height: number,
	bounds: Span
): PopoverPlace {
	const below = Math.max(bounds.bottom - anchor.bottom, 0)
	const above = Math.max(anchor.top - bounds.top, 0)
	return height <= below || below >= above
		? { side: 'below', room: below }
		: { side: 'above', room: above }
}
