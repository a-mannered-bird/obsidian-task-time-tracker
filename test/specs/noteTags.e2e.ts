import { browser } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import assert from 'node:assert'
import {
	openNoteIn,
	withStrictLineBreaks,
	type NoteMode,
} from './support/noteModes'
import { resetVault } from './support/vault'

/**
 * Tags beside a task's name drawn with their icon and color in the note
 * itself, in Reading view and Live Preview. Each tag is read from the page as
 * `<icon> #tag <whether it has a color of its own>`.
 */

const NOTE = '2026-08-03.md'
const LINES = [
	'- [ ] Run #sport #plain',
	'      note: with the #sport club',
	'- [ ] #focus Write',
	'- a bullet #sport',
	'',
	'Some text with #sport.',
]
const STYLED = [
	'lucide-dumbbell #sport colored',
	'- #plain -',
	'- #sport -',
	'- #focus colored',
	'- #sport -',
	'- #sport -',
]
const PLAIN = STYLED.map((tag) => `- ${tag.split(' ')[1]} -`)

async function setMappings(
	mappings: { tag: string; icon?: string; color?: string }[]
) {
	await browser.executeObsidian(async ({ plugins }, mappings) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.tagMappings = mappings
		await plugin.saveSettings()
	}, mappings)
}

/** The tags shown, in order; a color counts once it changes the text's. */
function shownTags(mode: NoteMode): Promise<string[]> {
	return browser.execute((mode) => {
		const leaf = document.querySelector('.workspace-leaf.mod-active')
		if (!leaf) return []
		const tags =
			mode === 'preview'
				? leaf.querySelectorAll('.markdown-reading-view a.tag')
				: leaf.querySelectorAll('.cm-content .cm-hashtag-end')
		const all = Array.from(tags)
		// The last tag is in plain text, never styled.
		const last = all[all.length - 1]
		const theme = last && getComputedStyle(last).color
		return all.map((tag) => {
			const drawn =
				mode === 'preview' ? tag : tag.closest('.task-time-tracker-note-tag')
			const svg = drawn?.querySelector('svg')
			const icon = Array.from(svg?.classList ?? []).find((name) =>
				name.startsWith('lucide-')
			)
			const name = (tag.textContent ?? '').replace('#', '')
			const colored = getComputedStyle(tag).color !== theme
			return `${icon ?? '-'} #${name} ${colored ? 'colored' : '-'}`
		})
	}, mode)
}

async function expectTags(mode: NoteMode, expected: string[]) {
	let shown: string[] = []
	await browser
		.waitUntil(async () => {
			shown = await shownTags(mode)
			return JSON.stringify(shown) === JSON.stringify(expected)
		})
		.catch(() => undefined)
	assert.deepStrictEqual(shown, expected)
}

describe('tags beside the tasks of a note', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(NOTE, `${LINES.join('\n')}\n`)
		await setMappings([
			{ tag: '#sport', icon: 'lucide-dumbbell', color: 'rgb(0, 128, 0)' },
			{ tag: '#focus', color: 'rgb(200, 80, 0)' },
		])
	})

	after(async function () {
		// The fixture's, as `resetPluginSettings` leaves them.
		await setMappings([{ tag: '#project', icon: 'lucide-star' }])
	})

	const views = [
		['Reading view', 'preview'],
		['Live Preview', 'live'],
	] as const
	for (const [name, mode] of views) {
		it(`shows their icon and color in ${name}, and follows a change`, async function () {
			await openNoteIn(mode, NOTE)
			await expectTags(mode, STYLED)

			await setMappings([{ tag: '#plain', icon: 'lucide-star' }])
			await expectTags(
				mode,
				PLAIN.map((tag) =>
					tag.includes('#plain') ? 'lucide-star #plain -' : tag
				)
			)
		})
	}

	it('tells the lines of a task apart with strict line breaks', async function () {
		await withStrictLineBreaks(async () => {
			await openNoteIn('preview', NOTE)
			await expectTags('preview', STYLED)
		})
	})

	it('leaves Source mode and other notes alone', async function () {
		await openNoteIn('source', NOTE)
		await expectTags('source', PLAIN)

		const other = 'Plans.md'
		await obsidianPage.write(other, `${LINES.join('\n')}\n`)
		await openNoteIn('preview', other)
		await expectTags('preview', PLAIN)
	})
})
