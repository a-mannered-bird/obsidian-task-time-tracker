import { browser } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'

export type NoteMode = 'preview' | 'live' | 'source'

/** Opens a note in Reading view, Live Preview or Source mode. */
export async function openNoteIn(mode: NoteMode, path: string) {
	await obsidianPage.openFile(path)
	await browser.executeObsidian(async ({ app, obsidian }, mode) => {
		const view = app.workspace.getActiveViewOfType(obsidian.MarkdownView)!
		await view.setState(
			{
				...view.getState(),
				mode: mode === 'preview' ? 'preview' : 'source',
				source: mode === 'source',
			},
			{ history: false }
		)
	}, mode)
}

/** Runs `check` with Obsidian's strict line breaks on, then turns them off. */
export async function withStrictLineBreaks(check: () => Promise<void>) {
	const setStrict = (strict: boolean) =>
		browser.executeObsidian(({ app }, strict) => {
			// Not in the typed API: the switch of Settings → Editor.
			const vault = app.vault as unknown as {
				setConfig(key: string, value: boolean): void
			}
			vault.setConfig('strictLineBreaks', strict)
		}, strict)
	await setStrict(true)
	try {
		await check()
	} finally {
		await setStrict(false)
	}
}
