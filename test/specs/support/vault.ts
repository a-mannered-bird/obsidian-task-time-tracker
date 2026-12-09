import { browser } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'

/** Put the fixture vault back and clear the previous test's notices. */
export async function resetVault() {
	await obsidianPage.resetVault()
	// The previous test's notices (undo, change…) would cover the view.
	await browser.execute(() => {
		document.querySelectorAll('.notice').forEach((notice) => notice.remove())
	})
}

/**
 * Write a note as the plugin does on this device. `obsidianPage.write` is
 * a write from outside, like a sync, which the goal alerts keep quiet about.
 */
export async function writeOnDevice(path: string, content: string) {
	await browser.executeObsidian(
		async ({ app, plugins }, path, content) => {
			const file = app.vault.getFileByPath(path)
			if (!file) throw new Error(`${path} not found`)
			plugins.obsidianTaskTimeTracker.dailyLogs.expectWrite(path, content)
			await app.vault.modify(file, content)
		},
		path,
		content
	)
}
