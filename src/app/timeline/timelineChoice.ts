import { Platform, type App } from 'obsidian'
import {
	readTimelineLayout,
	type TimelineLayer,
	type TimelineLayout,
} from 'core/tracking/timelineLayout'

// On the device rather than in the synced settings: the layout that suits a
// phone is not the one that suits a desktop.
const LAYOUT_KEY = 'task-time-tracker-timeline-layout'
const LAYER_KEY = 'task-time-tracker-timeline-layer'

export function loadTimelineLayout(app: App): TimelineLayout {
	return readTimelineLayout(app.loadLocalStorage(LAYOUT_KEY), Platform.isMobile)
}

export function saveTimelineLayout(app: App, layout: TimelineLayout): void {
	app.saveLocalStorage(LAYOUT_KEY, layout)
}

export function loadTimelineLayer(app: App): TimelineLayer {
	return app.loadLocalStorage(LAYER_KEY) === 'plan' ? 'plan' : 'tracked'
}

export function saveTimelineLayer(app: App, layer: TimelineLayer): void {
	app.saveLocalStorage(LAYER_KEY, layer)
}
