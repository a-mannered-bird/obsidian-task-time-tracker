import { browser } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import assert from 'node:assert'
import { resetVault } from './support/vault'

/**
 * The words opening the plugin's lines drawn as icons in the note itself, in
 * Reading view and Live Preview. What each line shows is read from the page:
 * an icon by its label, then the text left.
 */

const NOTE = '2026-08-03.md'
const LINES = [
	'- [ ] Run #sport',
	'      goal: distance 8/10 km',
	'      note: Knee hurt',
	'      note: see [[Race plan]]',
	'      plan: 08:00 - 09:00',
	'      clock: 08:00 - 08:55',
	'      clock: 9h00 - 10:15',
	'    - clock: the one on the wall',
	'      clock: 11:00 - 11:30',
	'- [ ] Email',
]
/** The same lines as a view shows them. */
const DRAWN = [
	'[goal] distance 8/10 km',
	'[note] Knee hurt',
	'[] see Race plan',
	'[plan] 08:00 - 09:00',
	'[clock] 08:00 - 08:55',
	'clock: 9h00 - 10:15',
	'clock: the one on the wall',
	'[clock] 11:00 - 11:30',
]

/** DRAWN with one line replaced: the one being edited. */
const drawnWith = (index: number, text: string) =>
	DRAWN.map((line, i) => (i === index ? text : line))

type Mode = 'preview' | 'live' | 'source'

async function openIn(mode: Mode, path = NOTE) {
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

/** The lines shown holding one of the texts, icons read as `[label]`. */
function shownLines(root: string): Promise<string[]> {
	return browser.execute((root) => {
		const container = document.querySelector(
			`.workspace-leaf.mod-active ${root}`
		)
		if (!container) return []
		const copy = container.cloneNode(true) as HTMLElement
		copy.querySelectorAll('.task-time-tracker-line-icon').forEach((icon) => {
			const shown = icon.classList.contains('is-repeated')
				? ''
				: icon.getAttribute('aria-label')
			icon.replaceWith(`[${shown}] `)
		})
		copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
		copy
			.querySelectorAll('li, p, .cm-line')
			.forEach((line) => line.prepend('\n'))
		return (copy.textContent ?? '')
			.split('\n')
			.map((line) => line.replace(/[^\x20-\x7e]/g, '').trim())
			.filter((line) =>
				/^(- )?(\[(goal|note|plan|clock)?\] |(goal|note|plan|clock):)/.test(
					line
				)
			)
			.map((line) => line.replace(/^- /, ''))
	}, root)
}

/** The first task of Reading view on one line, icons read as `[label]`. */
function taskText(): Promise<string> {
	return browser.execute(() => {
		const task = document.querySelector(
			'.workspace-leaf.mod-active .markdown-reading-view li.task-list-item'
		)
		if (!task) return ''
		const copy = task.cloneNode(true) as HTMLElement
		copy.querySelectorAll('.task-time-tracker-line-icon').forEach((icon) => {
			const shown = icon.classList.contains('is-repeated')
				? ''
				: icon.getAttribute('aria-label')
			icon.replaceWith(`[${shown}] `)
		})
		return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
	})
}

async function expectLines(root: string, expected: string[]) {
	let shown: string[] = []
	await browser
		.waitUntil(async () => {
			shown = await shownLines(root)
			return JSON.stringify(shown) === JSON.stringify(expected)
		})
		.catch(() => undefined)
	assert.deepStrictEqual(shown, expected)
}

const READING = '.markdown-reading-view'
const EDITOR = '.cm-content'

describe('icons on the lines of a note', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(NOTE, `${LINES.join('\n')}\n`)
	})

	it('draws them in Reading view', async function () {
		await openIn('preview')
		await expectLines(READING, DRAWN)
	})

	it('draws them in Reading view with strict line breaks', async function () {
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
			await openIn('preview')
			// The lines of a task flow into one paragraph, as any text does.
			let text = ''
			await browser
				.waitUntil(async () => {
					text = await taskText()
					return text.includes('[goal]')
				})
				.catch(() => undefined)
			assert.strictEqual(
				text,
				'Run #sport [goal] distance 8/10 km [note] Knee hurt [] see Race plan [plan] 08:00 - 09:00 [clock] 08:00 - 08:55 clock: 9h00 - 10:15 clock: the one on the wall [clock] 11:00 - 11:30'
			)
		} finally {
			await setStrict(false)
		}
	})

	it('draws them in Live Preview, but not on the line being edited', async function () {
		await openIn('live')
		await expectLines(EDITOR, DRAWN)

		const moveTo = (line: number) =>
			browser.executeObsidian(({ app, obsidian }, line) => {
				const editor = app.workspace.getActiveViewOfType(
					obsidian.MarkdownView
				)?.editor
				editor?.focus()
				editor?.setCursor({ line, ch: 10 })
			}, line)
		await moveTo(5)
		await expectLines(EDITOR, drawnWith(4, 'clock: 08:00 - 08:55'))
		await moveTo(4)
		await expectLines(EDITOR, drawnWith(3, 'plan: 08:00 - 09:00'))
		// The line left is drawn again; one typed into keeps its text.
		await moveTo(1)
		await browser.keys('End')
		await browser.keys([...' @week'])
		await expectLines(EDITOR, drawnWith(0, 'goal: distance 8/10 km @week'))
	})

	it('leaves Source mode and other notes as written', async function () {
		const written = LINES.slice(1, -1).map((line) =>
			line.trim().replace(/^- /, '')
		)
		await openIn('source')
		await expectLines(EDITOR, written)

		const other = 'Plans.md'
		await obsidianPage.write(other, `${LINES.join('\n')}\n`)
		await openIn('preview', other)
		await expectLines(
			READING,
			written.map((line) => line.replace('[[Race plan]]', 'Race plan'))
		)
	})
})
