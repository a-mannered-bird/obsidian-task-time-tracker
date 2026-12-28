import { browser } from '@wdio/globals'

/**
 * Make the plugin wait for every note but one, as in a vault with years of
 * them or on a slow disk, until `releaseNotes`.
 */
export async function holdNotes(exceptPath: string | null = null) {
	await browser.executeObsidian(({ plugins }, exceptPath) => {
		const { dailyLogs } = plugins.obsidianTaskTimeTracker
		const load = dailyLogs.loadFile.bind(dailyLogs)
		const held = new Promise<void>((release) => {
			Object.assign(window, {
				releaseNotes: () => {
					dailyLogs.loadFile = load
					release()
				},
			})
		})
		dailyLogs.loadFile = async (file) => {
			if (file.path !== exceptPath) await held
			return load(file)
		}
		dailyLogs.clear()
	}, exceptPath)
}

export async function releaseNotes() {
	await browser.execute(() =>
		(window as Window & { releaseNotes?: () => void }).releaseNotes?.()
	)
}
