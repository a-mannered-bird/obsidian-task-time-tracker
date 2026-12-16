/** How the timeline shows the plan beside the clocks. */
export const TIMELINE_LAYOUTS = [
	'side-by-side',
	'one-at-a-time',
	'tracked-only',
] as const

export type TimelineLayout = (typeof TIMELINE_LAYOUTS)[number]

/** What a timeline shown one at a time has in front. */
export type TimelineLayer = 'plan' | 'tracked'

export const TIMELINE_LAYOUT_LABELS: Record<TimelineLayout, string> = {
	'side-by-side': 'Side by side',
	'one-at-a-time': 'One at a time',
	'tracked-only': 'Tracked only',
}

/**
 * The layout while the plan was asked for: one that hides it gives way to the
 * switch, which fits any width.
 */
export function layoutWithPlan(layout: TimelineLayout): TimelineLayout {
	return layout === 'tracked-only' ? 'one-at-a-time' : layout
}

/** The layout saved on the device, else the one that suits its screen. */
export function readTimelineLayout(
	saved: unknown,
	mobile: boolean
): TimelineLayout {
	return (
		TIMELINE_LAYOUTS.find((layout) => layout === saved) ??
		(mobile ? 'one-at-a-time' : 'side-by-side')
	)
}
