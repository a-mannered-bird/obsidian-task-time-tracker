import type { App } from 'obsidian'

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

/**
 * Opens Settings on a tab and returns it. `app.setting` is private
 * (verified on 1.15.1: `open()`, then `openTabById(id)` returns the tab);
 * without it, opens nothing.
 */
export function openSettingsTab(app: App, id: string): unknown {
	const { setting } = app as App & { setting?: unknown }
	if (!isRecord(setting)) return null
	const { open, openTabById } = setting
	if (typeof open !== 'function' || typeof openTabById !== 'function')
		return null
	open.call(setting)
	return openTabById.call(setting, id)
}

/** Closes Settings, which would cover what is opened from it. */
export function closeSettings(app: App): void {
	const { setting } = app as App & { setting?: unknown }
	if (!isRecord(setting)) return
	const { close } = setting
	if (typeof close === 'function') close.call(setting)
}

/**
 * Opens Settings on the core plugins list, at Daily notes: the Core
 * plugins tab is `plugins` and has `revealPlugin(id)` (1.15.1).
 */
export function openCorePluginsSettings(app: App): void {
	const tab = openSettingsTab(app, 'plugins')
	if (!isRecord(tab) || !(tab.containerEl instanceof HTMLElement)) return
	const { revealPlugin } = tab
	if (typeof revealPlugin !== 'function') return
	whenSized(tab.containerEl, () => {
		revealPlugin.call(tab, 'daily-notes')
	})
}

/**
 * Opens Settings on a plugin's tab, its entry scrolled into view in the
 * sidebar: Obsidian marks it active but leaves the list at the top, far
 * above the community plugins. The entry is the tab's `navEl` (1.15.1);
 * a scroll in the same frame as the opening does not stick (verified in
 * the E2E run), hence the frame's wait.
 */
export function openPluginSettings(app: App, id: string): void {
	const tab = openSettingsTab(app, id)
	if (!isRecord(tab) || !(tab.navEl instanceof HTMLElement)) return
	const { navEl } = tab
	whenSized(navEl, () =>
		navEl.win.requestAnimationFrame(() =>
			navEl.scrollIntoView({ block: 'center' })
		)
	)
}

/**
 * Obsidian 1.15 opens Settings in a window of its own, sized only after it
 * shows: a scroll before then moves a list squeezed to a few pixels, and
 * ends up wrong once the list grows.
 */
function whenSized(el: HTMLElement, scroll: () => void): void {
	const { win } = el
	if (win.innerHeight > 0) scroll()
	else win.addEventListener('resize', scroll, { once: true })
}
