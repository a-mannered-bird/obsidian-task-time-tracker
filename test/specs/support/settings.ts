import { browser } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { hideObsidian, prepareWindow } from './window'

/**
 * The launcher copies the plugin folder's data.json (the developer's own
 * settings) into the sandbox, and again on every relaunch: start from the
 * defaults each time.
 */
export async function resetPluginSettings() {
	await browser.executeObsidian(async ({ app, plugins }) => {
		const plugin = plugins.obsidianTaskTimeTracker
		const dataPath = `${app.vault.configDir}/plugins/${plugin.manifest.id}/data.json`
		if (await app.vault.adapter.exists(dataPath)) {
			await app.vault.adapter.remove(dataPath)
		}
		await plugin.loadSettings()
		// The fixture's notes are daily notes; only the location spec unsets it.
		plugin.settings.noteLocation = 'daily'
		// Goals crossed by the specs would chime through the hidden windows.
		plugin.settings.playSounds = false
		// The hidden windows have no focus: every notice would reach the system.
		plugin.settings.systemNotifications = false
		// Its notice stays until dismissed, over the view the specs click in; the
		// specs about it turn it on.
		plugin.settings.celebrateAllGoals = false
		// Today's note is missing in the fixture: the hint at setting a template
		// would push every view down. The templates spec turns it on.
		plugin.settings.templateHintDismissed = true
		// The specs' pickers and tracker slots show the fixture's #project icon.
		plugin.settings.tagMappings = [{ tag: '#project', icon: 'lucide-star' }]
		await plugin.saveSettings()
		// After a relaunch, views restored with the copied settings are open.
		await plugin.refreshViews()
	})
}

/**
 * Relaunches Obsidian on the same vault, with the test settings back: the
 * relaunch installs the plugin again, with the developer's data.json, in a
 * new window that needs preparing like the first one.
 * (`afterCommand` never sees the service's `reloadObsidian`.)
 */
export async function relaunchObsidian() {
	await browser.reloadObsidian()
	await prepareWindow()
	await resetPluginSettings()
}

/** The settings row whose name or description is exactly `text`. */
export function settingItem(text: string): ChainablePromiseElement {
	return browser.$(
		`//div[text()="${text}"]/ancestor::div[contains(concat(" ", @class, " "), " setting-item ")][1]`
	)
}

/** Opens the plugin's settings tab and switches to its window. */
export async function openSettings() {
	await browser.executeObsidian(({ app, plugins }) => {
		const setting = Reflect.get(app, 'setting') as {
			open(): void
			openTabById(id: string): void
		}
		setting.open()
		setting.openTabById(plugins.obsidianTaskTimeTracker.manifest.id)
	})
	// Obsidian 1.15 opens Settings in a window of its own.
	await browser.switchWindow(/^Settings/)
	await hideObsidian()
}

/** Back to the main window, closing the Settings window left open. */
export async function closeSettings(mainWindow: string) {
	await browser.switchToWindow(mainWindow)
	await browser.executeObsidian(({ app }) => {
		const setting = Reflect.get(app, 'setting') as { close(): void }
		setting.close()
	})
	// Opened again too soon, the window found would be the one closing.
	await browser.waitUntil(
		async () => (await browser.getWindowHandles()).length === 1,
		{ timeoutMsg: 'The Settings window did not close' }
	)
}
