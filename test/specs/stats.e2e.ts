import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import { holdNotes, releaseNotes } from './support/heldNotes'
import { openNoteIn } from './support/noteModes'
import { clickNoticeButton, noticeWith } from './support/notices'
import { tap } from './support/tooltip'
import { resetVault } from './support/vault'

const STATS_NOTE = 'Stats.md'
const BLOCK = '.block-language-task-stats'

const block = (...options: string[]) => ['```task-stats', ...options, '```']

/**
 * A note with statistics blocks. The heading keeps the cursor off the first
 * one, which Live Preview would otherwise show as source.
 */
const statsNote = (...lines: string[]) =>
	['# Stats', '', ...lines, ''].join('\n')

async function openStats(...lines: string[]) {
	await obsidianPage.write(STATS_NOTE, statsNote(...lines))
	await openNoteIn('live', STATS_NOTE)
}

/** The nth block of the note shown, from 0. */
const drawnBlock = (nth = 0) =>
	browser.$(
		`(//div[contains(@class, "block-language-task-stats")])[${nth + 1}]`
	)

async function expectRow(row: ChainablePromiseElement, cells: string[]) {
	await expect(row).toHaveChildren(cells.length)
	for (const [i, text] of cells.entries()) {
		await expect(row.$(`td:nth-child(${i + 1})`)).toHaveText(text)
	}
}

/** The buttons of a block show under the pointer. */
async function clickBlockButton(
	target: ChainablePromiseElement,
	label: string
) {
	await target.moveTo()
	const button = target.$(`button[aria-label="${label}"]`)
	await expect(button).toBeDisplayed()
	await button.click()
}

async function pickFromBlockMenu(
	target: ChainablePromiseElement,
	title: string
) {
	await clickBlockButton(target, 'More actions on this block')
	const item = browser.$('.menu').$(`.menu-item-title=${title}`)
	await expect(item).toBeDisplayed()
	await item.click()
}

const modal = () => browser.$('.task-time-tracker-stats-editor')

async function expectEditor(title: string) {
	await expect(modal()).toBeDisplayed()
	await expect(modal().$('.modal-title')).toHaveText(title)
}

async function expectNote(...lines: string[]) {
	const expected = statsNote(...lines)
	await browser
		.waitUntil(async () => (await obsidianPage.read(STATS_NOTE)) === expected)
		.catch(() => undefined)
	assert.strictEqual(await obsidianPage.read(STATS_NOTE), expected)
}

/** Task A ran 09:00–09:30 and Task B 09:15–09:45 on this day. */
const RANGE = 'range: 2026-08-03..2026-08-03'

const TABLE = block(
	'chart: table',
	RANGE,
	'of: each task',
	'series:',
	'  - measure: time',
	'  - measure: share',
	'  - measure: overlap',
	'compare: none'
)

describe('statistics blocks', function () {
	beforeEach(async function () {
		await resetVault()
	})

	afterEach(async function () {
		// A test failing with the editor open must not fail the next ones.
		if (await modal().isExisting()) await browser.keys('Escape')
	})

	it('shows the hourglass while it reads the notes', async function () {
		await holdNotes()
		try {
			await openStats(...TABLE)
			const progress = browser.$(BLOCK).$('[role="progressbar"]')
			await expect(progress).toBeDisplayed()
			await expect(progress).toHaveText('Reading your notes…')
		} finally {
			await releaseNotes()
		}
		await expect(browser.$(BLOCK).$('table')).toBeDisplayed()
	})

	it('shows a table, time at once counted once in its total', async function () {
		await openStats(...TABLE)
		const table = browser.$(BLOCK).$('table')
		await expect(table).toBeDisplayed()
		await expect(table.$('thead tr')).toHaveChildren(4)
		await expect(table.$('tbody')).toHaveChildren(2)
		// Each task shared 15m of its 30m, and is 30m of the 45m covered.
		await expectRow(table.$('tbody tr:nth-child(1)'), [
			'Task A',
			'30m',
			'67%',
			'50%',
		])
		await expectRow(table.$('tbody tr:nth-child(2)'), [
			'Task B',
			'30m',
			'67%',
			'50%',
		])
		await expect(table.$('tfoot td:nth-child(2)')).toHaveText('45m')

		await table.$('tbody tr:nth-child(1) td:nth-child(4) span').moveTo()
		await expect(browser.$('.tooltip')).toHaveText('with Task B · 15m')
	})

	it('keeps the order of a table in its block', async function () {
		await obsidianPage.write(
			'2026-08-03.md',
			[
				'- [ ] Task A',
				'      clock: 09:00 - 09:30',
				'- [ ] Task B',
				'      clock: 10:00 - 11:00',
				'',
			].join('\n')
		)
		const options = [
			'chart: table',
			RANGE,
			'measure: time',
			'of: each task',
			'compare: none',
		]
		await openStats(...block(...options))
		const names = browser.$(BLOCK).$('tbody')
		await expect(names.$('tr:nth-child(1) td')).toHaveText('Task B')

		await browser.$(BLOCK).$('th:nth-child(1) button').click()
		await expect(browser.$(BLOCK).$('th:nth-child(1)')).toHaveAttribute(
			'aria-sort',
			'ascending'
		)
		await expect(names.$('tr:nth-child(1) td')).toHaveText('Task A')
		await expectNote(...block(...options, 'sort: name, lowest first'))
	})

	it('draws columns, and reads a day under the pointer', async function () {
		await openStats(
			...block(
				'chart: column',
				'range: 2026-08-02..2026-08-03',
				'measure: time',
				'of: each task'
			)
		)
		const chart = browser.$(BLOCK).$('svg[role="img"]')
		await expect(chart).toBeDisplayed()
		await expect(chart).toHaveAttribute('aria-label', 'Time per task')
		const legend = browser.$(BLOCK).$('[aria-label="Legend"]')
		await expect(legend.$('li:nth-child(1)')).toHaveText('Task A')
		await expect(legend.$('li:nth-child(2)')).toHaveText('Task B')

		// The 3rd is the right half of the chart.
		const { width } = await chart.getSize()
		await chart.moveTo({ xOffset: Math.round(width / 4), yOffset: 0 })
		const readout = browser.$(BLOCK).$('.readout')
		await expect(readout).toBeDisplayed()
		await expect(readout).toHaveText(/45m\s*covered/)
		await expect(readout).toHaveText(/30m\s*Task A/)
	})

	it('keeps the day a finger tapped until a tap elsewhere', async function () {
		await openStats(
			...block('chart: column', RANGE, 'measure: time', 'of: each task')
		)
		await expect(browser.$(BLOCK).$('svg[role="img"]')).toBeDisplayed()
		await tap(browser.$(BLOCK).$('svg[role="img"]'))
		const readout = browser.$(BLOCK).$('.readout')
		await expect(readout).toHaveText(/45m\s*covered/)
		await tap(browser.$(BLOCK).$('.title'))
		await readout.waitForExist({ reverse: true })
	})

	it('takes a color changed elsewhere at once', async function () {
		await openStats(...TABLE)
		const swatch = browser.$(BLOCK).$('tbody tr:nth-child(1) .swatch')
		await expect(swatch).toBeDisplayed()
		const setColor = (color: string | null) =>
			browser.executeObsidian(async ({ plugins }, color) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.taskColors = color ? { 'Task A': color } : {}
				await plugin.saveSettings()
			}, color)
		await setColor('rgb(1, 2, 3)')
		try {
			await expect(swatch).toHaveAttribute(
				'style',
				expect.stringContaining('rgb(1, 2, 3)')
			)
		} finally {
			await setColor(null)
		}
	})

	it('compares a figure with the usual level, and steps to other periods', async function () {
		// Two weeks before the shown one with 1h and 2h: usually 1h 30m.
		for (const [day, end] of [
			['2026-07-14', '10:00'],
			['2026-07-21', '11:00'],
			['2026-07-28', '12:00'],
		])
			await obsidianPage.write(
				`${day}.md`,
				['- [ ] Task A', `      clock: 09:00 - ${end}`, ''].join('\n')
			)
		await openStats(
			...block(
				'chart: number',
				'range: 2026-07-27..2026-08-01',
				'measure: time',
				"of: 'Task A'"
			)
		)
		const stats = browser.$(BLOCK)
		await expect(stats.$('.value')).toHaveText('3h 00m')
		await expect(stats.$('.change')).toHaveText('▲ 1h 30m · +100% vs usual')

		// Six days earlier, 21 to 26 July.
		await stats.$('button[aria-label="Previous period"]').click()
		await expect(stats.$('.value')).toHaveText('2h 00m')
		await stats.$('button[aria-label="Next period"]').click()
		await expect(stats.$('.value')).toHaveText('3h 00m')
	})

	it('follows a change of the notes', async function () {
		await openStats(...block('chart: number', RANGE, 'compare: none'))
		await expect(browser.$(BLOCK).$('.value')).toHaveText('45m')
		await obsidianPage.write(
			'2026-08-03.md',
			['- [ ] Task A', '      clock: 09:00 - 11:00', ''].join('\n')
		)
		await expect(browser.$(BLOCK).$('.value')).toHaveText('2h 00m')
	})

	it('inserts a block from the gallery, and undoes it', async function () {
		await obsidianPage.write(STATS_NOTE, '# Stats\n\n')
		await openNoteIn('live', STATS_NOTE)
		await browser.executeObsidian(({ app }) =>
			app.workspace.activeEditor?.editor?.setCursor({ line: 1, ch: 0 })
		)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:insert-statistics-block'
		)
		await expectEditor('Insert statistics block')
		await modal().$('button[aria-labelledby$="time-per-task"]').click()

		const preview = modal().$('[aria-label="Preview"]')
		await expect(preview).toBeDisplayed()
		const range = modal().$('select[id$="-range"]')
		await expect(range).toHaveValue('last')
		await range.selectByAttribute('value', 'dates')
		const from = modal().$('input[aria-label="From"]')
		await expect(from).toBeDisplayed()
		// Typing in a date field depends on the locale: set as a picker does.
		for (const [label, day] of [
			['From', '2026-08-03'],
			['To', '2026-08-03'],
		] as const) {
			const field = modal().$(`input[aria-label="${label}"]`)
			await browser.execute(
				(el, day) => {
					if (!(el instanceof HTMLInputElement)) throw new Error('no field')
					el.value = day
					el.dispatchEvent(new Event('change', { bubbles: true }))
				},
				await field.getElement(),
				day
			)
			await expect(field).toHaveValue(day)
		}
		await expect(preview.$('[aria-label="Legend"]')).toHaveText(/Task A/)

		await modal().$('[role="radio"]*=Number').click()
		await expect(modal().$('[role="radio"]*=Number')).toHaveAttribute(
			'aria-checked',
			'true'
		)
		await modal().$('button[aria-label="Remove each task"]').click()
		await expect(preview.$('.value')).toHaveText('45m')

		await modal().$('button=Insert').click()
		await expect(browser.$(BLOCK).$('.value')).toHaveText('45m')
		await expectNote(...block('chart: number', RANGE, 'measure: time'))

		await clickNoticeButton(noticeWith('Statistics block added'), 'Undo')
		await expect(noticeWith('Undid')).toBeDisplayed()
		assert.strictEqual(await obsidianPage.read(STATS_NOTE), '# Stats\n\n')
	})

	it('edits a block, telling what cannot work', async function () {
		await openStats(
			...block(
				'chart: column',
				RANGE,
				'series:',
				'  - measure: time',
				"    of: 'Task A'",
				'  - measure: active days',
				"    of: 'Task A'"
			)
		)
		await expect(browser.$(BLOCK).$('svg[role="img"]')).toBeDisplayed()
		await clickBlockButton(browser.$(BLOCK), 'Edit statistics block')
		await expectEditor('Edit statistics block')

		await modal().$('summary').click()
		const stacked = modal().$('select[id$="-style"] option[value="stacked"]')
		await expect(stacked).toHaveText('Stacked (active days does not add up)')
		await expect(stacked).toBeDisabled()

		await modal().$('[role="radio"]*=Line').click()
		await modal().$('button[aria-label^="Remove Active days"]').click()
		await expect(modal().$('fieldset')).toHaveAttribute(
			'aria-label',
			'Data: Time · Task A'
		)
		const show = modal().$('select[id$="-show"]')
		await show.selectByAttribute('value', 'highest')
		await expect(show).toHaveValue('highest')
		await modal().$('button=Save').click()

		await expect(noticeWith('Statistics block changed')).toBeDisplayed()
		await expectNote(
			...block(
				'chart: line',
				RANGE,
				'measure: time',
				'of: Task A',
				'show: highest'
			)
		)
	})

	it('writes nothing when the editor is cancelled', async function () {
		await openStats(...TABLE)
		await clickBlockButton(browser.$(BLOCK), 'Edit statistics block')
		await expectEditor('Edit statistics block')
		await modal().$('[role="radio"]*=Number').click()
		await modal().$('button=Cancel').click()
		await expect(browser.$(BLOCK).$('table')).toBeDisplayed()
		await expectNote(...TABLE)
	})

	/** Two rows of the same blocks: only its place tells the last one apart. */
	const twins = [
		'> [!note]',
		'> ```task-stats',
		'> chart: number',
		`> ${RANGE}`,
		'> ```',
		'>',
		'> ```task-stats',
		'> chart: number',
		`> ${RANGE}`,
		'> ```',
	]

	for (const mode of ['live', 'preview'] as const) {
		it(`edits the right one of identical blocks in callouts (${mode})`, async function () {
			await obsidianPage.write(
				STATS_NOTE,
				statsNote(...twins, '', 'Between', '', ...twins)
			)
			await openNoteIn(mode, STATS_NOTE)
			// The other view may stay in the page, hidden.
			const shown = browser.$(
				`(//div[contains(@class, "${mode === 'live' ? 'markdown-source-view' : 'markdown-reading-view'}")]//div[contains(@class, "block-language-task-stats")])[4]`
			)
			await expect(shown.$('.value')).toHaveText('45m')
			await clickBlockButton(shown, 'Edit statistics block')
			await expectEditor('Edit statistics block')
			await modal().$('input[id$="-title"]').setValue('Last')
			await expect(modal().$('[aria-label="Preview"] .title')).toHaveText(
				'Last'
			)
			await modal().$('button=Save').click()
			await expect(shown.$('.title')).toHaveText('Last')
			await expectNote(
				...twins,
				'',
				'Between',
				'',
				...twins.slice(0, 7),
				'> title: Last',
				'> chart: number',
				`> ${RANGE}`,
				'> measure: time',
				'> ```'
			)
		})
	}

	it('duplicates and deletes a block from its menu', async function () {
		const number = block('chart: number', RANGE, 'compare: none')
		await openStats(...number, '', 'After')
		await expect(browser.$(BLOCK).$('.value')).toHaveText('45m')
		await pickFromBlockMenu(browser.$(BLOCK), 'Duplicate below')
		await expect(drawnBlock(1).$('.value')).toHaveText('45m')
		await expectNote(...number, '', ...number, '', 'After')

		await pickFromBlockMenu(drawnBlock(1), 'Delete block')
		await expect(noticeWith('Statistics block deleted')).toBeDisplayed()
		await expectNote(...number, '', 'After')
	})

	it('copies a block', async function () {
		await openStats(...TABLE)
		await expect(browser.$(BLOCK).$('table')).toBeDisplayed()
		await pickFromBlockMenu(browser.$(BLOCK), 'Copy block')
		await expect(noticeWith('Statistics block copied')).toBeDisplayed()
		const copied = await browser.execute(() => navigator.clipboard.readText())
		assert.strictEqual(copied, TABLE.join('\n'))
	})

	it('says what is wrong, and mends it from the editor', async function () {
		await openStats(...block('chart: number', RANGE, 'compare: usal'))
		const problem = browser.$(BLOCK).$('[role="alert"]')
		await expect(problem).toHaveText(
			/compare: expected previous, usual, last-year or none, got "usal"\./
		)
		await problem.$('button=Edit').click()
		await expectEditor('Edit statistics block')
		await modal().$('button=Save').click()
		await expect(browser.$(BLOCK).$('.value')).toHaveText('45m')
		await expectNote(...block('chart: number', RANGE, 'measure: time'))
	})

	it('offers a new chart for a block of the old format', async function () {
		await openStats(...block('range: this-week', 'groupBy: tag'))
		await expect(browser.$(BLOCK)).toHaveText(
			/This block uses the old statistics format/
		)
		await browser.$(BLOCK).$('button=Choose a chart').click()
		await expectEditor('Edit statistics block')
		await modal().$('button[aria-labelledby$="total-time"]').click()
		await expect(modal().$('[aria-label="Preview"]')).toBeDisplayed()
		await modal().$('button=Save').click()
		await expect(browser.$(BLOCK).$('.title')).toHaveText('Time')
		await expectNote(
			...block('chart: number', 'range: this-week', 'measure: time')
		)
	})

	it('shows a block of a canvas card, which has no note to write to', async function () {
		await obsidianPage.write(
			'Board.canvas',
			JSON.stringify({
				nodes: [
					{
						id: 'card',
						type: 'text',
						text: block('chart: number', RANGE, 'compare: none').join('\n'),
						x: 0,
						y: 0,
						width: 500,
						height: 300,
					},
				],
				edges: [],
			})
		)
		await obsidianPage.openFile('Board.canvas')
		const card = browser.$('.canvas-node').$(BLOCK)
		await expect(card.$('.value')).toHaveText('45m')
		// Copy only: the buttons that write are the note's.
		await expect(card.$('.buttons')).toHaveChildren(1)
	})
})
