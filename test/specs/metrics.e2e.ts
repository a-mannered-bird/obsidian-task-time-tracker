import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import { hoverForTooltip, tap, waitForNoTooltip } from './support/tooltip'
import { resetVault } from './support/vault'

/**
 * The Goals tab of the management modal (metrics in the code): metric rename, merge, delete and
 * unit change through the real UI, asserting the exact markdown written and
 * every UI transition on the way (positive, single-element matchers only,
 * for the trace recorder).
 */

const MODAL = '.task-time-tracker-manager-modal'
const GOALS_PANEL = '[aria-labelledby="task-time-tracker-manager-tab-metrics"]'

/** The modal on its Goals tab, reached by the Manage goals command. */
async function openMetrics() {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:manage-metrics'
	)
	const modal = browser.$(MODAL)
	await expect(modal.$('.modal-title')).toHaveText('Manage tracking data')
	await expect(modal.$('[role="tab"][aria-selected="true"]')).toHaveText(
		'Goals'
	)
	const panel = modal.$(GOALS_PANEL)
	await expect(panel.$('table')).toBeDisplayed()
	return panel
}

/** The last opened modal, i.e. the one on top of the stack. */
async function topModal() {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

async function expectModal(title: string) {
	const modal = await topModal()
	await expect(modal.$('.modal-title')).toHaveText(title)
	return modal
}

async function clickButton(scope: ChainablePromiseElement, text: string) {
	const button = scope.$(`button=${text}`)
	await expect(button).toBeEnabled()
	await button.click()
}

/**
 * The exact metrics listed, in table order (cells: select, swatch, icon,
 * metric…). The time goals' row comes last: no task here has a time goal, and
 * the table sorts by tasks.
 */
async function expectMetrics(panel: ChainablePromiseElement, names: string[]) {
	const rows = [...names, 'Time goals']
	await expect(panel.$('tbody')).toHaveChildren(rows.length)
	for (const [index, name] of rows.entries()) {
		await expect(
			panel.$(`tbody tr:nth-child(${index + 1}) td:nth-of-type(4)`)
		).toHaveText(name)
	}
}

/** A row's Total cell (…, tasks, total, issues). */
async function expectTotal(
	panel: ChainablePromiseElement,
	row: number,
	total: string
) {
	await expect(
		panel.$(`tbody tr:nth-child(${row}) td:nth-of-type(8)`)
	).toHaveText(total)
}

/** Write a note and wait for the index, which the previews read, to hold it. */
async function writeNote(path: string, lines: string[]) {
	const content = [...lines, ''].join('\n')
	await obsidianPage.write(path, content)
	await browser.waitUntil(
		() =>
			browser.executeObsidian(
				({ plugins }, path, goals) =>
					plugins.obsidianTaskTimeTracker.vaultTasks
						.notes()
						.some(
							(note) =>
								note.path === path &&
								note.tasks.reduce((sum, task) => sum + task.goals.length, 0) ===
									goals
						),
				path,
				lines.filter((line) => line.includes('[goal::')).length
			),
		{ timeoutMsg: `the index did not pick the goals of ${path} up` }
	)
	return content
}

async function waitForChange(path: string, before: string) {
	await browser.waitUntil(
		async () => (await obsidianPage.read(path)) !== before,
		{ timeout: 10000, timeoutMsg: `${path} was not rewritten` }
	)
}

async function metricSettings(): Promise<unknown> {
	return browser.executeObsidian(
		({ plugins }) => plugins.obsidianTaskTimeTracker.settings.metricSettings
	)
}

async function setMetricSettings(values: Record<string, { icon?: string }>) {
	await browser.executeObsidian(async ({ plugins }, values) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.metricSettings = values
		await plugin.saveSettings()
	}, values)
}

async function closeModals() {
	for (let i = 0; i < 4; i++) {
		const open = await browser.$$('.modal-container').getElements()
		if (open.length === 0) break
		await browser.keys('Escape')
		await browser.pause(100)
	}
}

describe('metric management', function () {
	beforeEach(async function () {
		await closeModals()
		await resetVault()
		await setMetricSettings({})
	})

	after(async function () {
		await closeModals()
		await setMetricSettings({})
	})

	it('renames a metric on every goal line', async function () {
		const before = await writeNote('2026-08-02.md', [
			'- [ ] Run',
			'      [goal::distnce 3/5 km]',
			'      [clock::2026-08-02T07:00:00--2026-08-02T07:30:00]',
		])
		const panel = await openMetrics()
		await expectMetrics(panel, ['distnce'])

		await panel.$('button[aria-label="Rename distnce"]').click()
		const prompt = await expectModal('Rename distnce')
		const input = prompt.$('input[type="text"]')
		await expect(input).toHaveValue('distnce')
		await input.setValue('distance')
		await expect(input).toHaveValue('distance')
		await clickButton(prompt, 'Rename')

		// A new name: the light confirmation, no name to type.
		const confirm = await expectModal('Rename distnce')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				'Rename "distnce" to "distance" on 1 goal line across 1 note.'
			)
		)
		await clickButton(confirm, 'Rename')
		await waitForChange('2026-08-02.md', before)
		await expectMetrics(panel, ['distance'])

		assert.strictEqual(
			await obsidianPage.read('2026-08-02.md'),
			before.replace('[goal::distnce 3/5 km]', '[goal::distance 3/5 km]')
		)
	})

	it('merges selected metrics, combining the goals of a task line', async function () {
		const before = await writeNote('2026-08-02.md', [
			'- [ ] Run',
			'      [goal::km 3/5 km]',
			'      [goal::distance 5/10 km]',
			'- [ ] Bike',
			'      [goal::km 20 km]',
		])
		const panel = await openMetrics()
		// km is on two tasks, distance on one.
		await expectMetrics(panel, ['km', 'distance'])

		await panel.$('input[aria-label="Select km"]').click()
		await panel.$('input[aria-label="Select distance"]').click()
		await expect(panel).toHaveText(expect.stringContaining('2 selected'))
		await hoverForTooltip(panel.$('button=Merge…'))
		await expect(browser.$('.tooltip')).toHaveText(
			'Merge the selected goals into one: pick the surviving goal, every note is rewritten'
		)
		await clickButton(panel, 'Merge…')

		const confirm = await expectModal('Merge 2 goals')
		await expect(confirm).toHaveText(
			expect.stringContaining('2 goals will be combined on 1 day')
		)
		const mergeButton = confirm.$('button=Merge')
		await expect(mergeButton).toBeDisabled()
		await confirm.$('select').selectByVisibleText('distance')
		await confirm.$('input[type="text"]').setValue('distance')
		await expect(mergeButton).toBeEnabled()
		await mergeButton.click()
		await waitForChange('2026-08-02.md', before)
		await expectMetrics(panel, ['distance'])
		// Run's two lines sum to 8/15 km, Bike adds its 20: 8 + 20.
		await expectTotal(panel, 1, '28 km')

		assert.strictEqual(
			await obsidianPage.read('2026-08-02.md'),
			[
				'- [ ] Run',
				'      [goal::distance 8/15 km]',
				'- [ ] Bike',
				'      [goal::distance 20 km]',
				'',
			].join('\n')
		)
	})

	it("merges goals of several periods, each period apart, the day's result on the daily line", async function () {
		const before = await writeNote('2026-08-03.md', [
			'- [ ] Run',
			'      [goal::km 3 km]',
			'      [goal::km /20 km @week]',
			'      [goal::distance 5/30 km @week]',
		])
		const panel = await openMetrics()
		// Each row notes its periods: distance is set for weeks only.
		await expect(panel.$('tbody tr:nth-child(1) td:nth-of-type(4)')).toHaveText(
			'distance week'
		)
		await expect(panel.$('tbody tr:nth-child(2) td:nth-of-type(4)')).toHaveText(
			'km day, week'
		)

		await panel.$('input[aria-label="Select km"]').click()
		await panel.$('input[aria-label="Select distance"]').click()
		await expect(panel).toHaveText(expect.stringContaining('2 selected'))
		await clickButton(panel, 'Merge…')
		const confirm = await expectModal('Merge 2 goals')
		const mergeButton = confirm.$('button=Merge')
		await expect(mergeButton).toBeDisabled()
		await confirm.$('select').selectByVisibleText('distance')
		await confirm.$('input[type="text"]').setValue('distance')
		await expect(mergeButton).toBeEnabled()
		await mergeButton.click()
		await waitForChange('2026-08-03.md', before)
		await expect(panel.$('tbody')).toHaveChildren(2)
		// The week's 5 km joins the day's 3: one result a day.
		await expectTotal(panel, 1, '8 km')

		// The weekly lines combine (20 + 30); the daily line holds the result.
		assert.strictEqual(
			await obsidianPage.read('2026-08-03.md'),
			[
				'- [ ] Run',
				'      [goal::distance 8 km]',
				'      [goal::distance /50 km @week]',
				'',
			].join('\n')
		)
	})

	it('deletes a metric from every note, then one only the settings know', async function () {
		await setMetricSettings({
			km: { icon: 'lucide-footprints' },
			steps: { icon: 'lucide-footprints' },
		})
		const before = await writeNote('2026-08-02.md', [
			'- [ ] Run',
			'      [goal::km 3/5 km]',
			'      [goal::distance 5/10 km]',
		])
		const panel = await openMetrics()
		// The one no note uses comes last, with 0 tasks.
		await expectMetrics(panel, ['distance', 'km', 'steps'])

		await panel.$('input[aria-label="Select km"]').click()
		await expect(panel).toHaveText(expect.stringContaining('1 selected'))
		await clickButton(panel, 'Delete…')
		const confirm = await expectModal('Delete km')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				'Delete 1 goal line of "km" across 1 note, results included'
			)
		)
		const deleteButton = confirm.$('button=Delete')
		await expect(deleteButton).toBeDisabled()
		await confirm.$('input[type="text"]').setValue('km')
		await expect(deleteButton).toBeEnabled()
		await deleteButton.click()
		await waitForChange('2026-08-02.md', before)
		await expectMetrics(panel, ['distance', 'steps'])

		assert.strictEqual(
			await obsidianPage.read('2026-08-02.md'),
			['- [ ] Run', '      [goal::distance 5/10 km]', ''].join('\n')
		)

		// No goal line uses it: a light confirmation, the settings only.
		await panel.$('input[aria-label="Select steps"]').click()
		await expect(panel).toHaveText(expect.stringContaining('1 selected'))
		await clickButton(panel, 'Delete…')
		const settingsOnly = await expectModal('Delete steps')
		await expect(settingsOnly).toHaveText(
			expect.stringContaining(
				'No goal line uses "steps": only its settings are deleted.'
			)
		)
		await clickButton(settingsOnly, 'Delete')
		await expectMetrics(panel, ['distance'])
		assert.deepStrictEqual(await metricSettings(), {})
	})

	it('changes a unit without converting, combining the lines it makes alike', async function () {
		const before = await writeNote('2026-08-02.md', [
			'- [ ] Swim',
			'      [goal::laps 10/20 lengths]',
			'      [goal::laps 4/10 laps]',
		])
		const panel = await openMetrics()
		await expectMetrics(panel, ['laps'])

		const warning = panel.$(
			'button[aria-label*="is written in different units"]'
		)
		await hoverForTooltip(warning)
		await expect(browser.$('.tooltip')).toHaveText(
			'"laps" is written in different units: laps (1 goal line), lengths (1 goal line). Its total only counts the latest one.'
		)
		// The panel has no tooltip of its own.
		await panel.$('.table-wrapper').moveTo({ yOffset: 100 })
		await waitForNoTooltip()
		// Obsidian's own tooltips wait a second before they show.
		await browser.pause(1500)
		assert.strictEqual(await browser.$('.tooltip').isExisting(), false)

		await warning.click()
		const changeUnit = browser.$('.menu').$('.menu-item-title')
		await expect(changeUnit).toHaveText('Use one unit for every "laps" goal…')
		await changeUnit.click()
		const prompt = await expectModal('Change unit of laps')
		const input = prompt.$('input[type="text"]')
		// The unit of the note's first line.
		await expect(input).toHaveValue('lengths')
		await input.setValue('laps')
		await expect(input).toHaveValue('laps')
		await clickButton(prompt, 'Next')

		const confirm = await expectModal('Change unit of laps')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				'Change the unit of "laps" from lengths to laps on 2 goal lines across 1 note. Values are not converted.'
			)
		)
		await clickButton(confirm, 'Change unit')
		await waitForChange('2026-08-02.md', before)
		// One line left, the one already in laps: 10 + 4, 20 + 10.
		await expectTotal(panel, 1, '14 laps')

		assert.strictEqual(
			await obsidianPage.read('2026-08-02.md'),
			['- [ ] Swim', '      [goal::laps 14/30 laps]', ''].join('\n')
		)
	})

	it('shows the total each goal is set to show', async function () {
		await writeNote('2026-08-02.md', [
			'- [ ] Run',
			'      [goal::pace 5.6 min/km]',
			'- [ ] Race',
			'      [goal::pace 5.2 min/km]',
		])
		const panel = await openMetrics()
		await expectMetrics(panel, ['pace'])
		await hoverForTooltip(panel.$('th [aria-label="Total shows"]'))
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('How several results become one number')
		)
		const shows = panel.$('button[aria-label^="What the total of pace shows"]')
		const choose = async (preview: string) => {
			await shows.click()
			const item = browser.$(`.menu-item-title=${preview}`)
			await expect(item).toBeDisplayed()
			await item.click()
		}
		// A unit with a "/" is averaged until the user chooses.
		await expect(shows).toHaveText('Default (average)')
		await expectTotal(panel, 1, '5.4 min/km')

		// The menu previews each total; the button keeps to the name.
		await choose('Lowest result: 5.2 min/km')
		await expect(shows).toHaveText('Lowest result')
		await expectTotal(panel, 1, '5.2 min/km')
		await choose('Default (average): 5.4 min/km')
		await expect(shows).toHaveText('Default (average)')
		await expectTotal(panel, 1, '5.4 min/km')
	})

	it('shows a tooltip on tap, except on a control', async function () {
		await writeNote('2026-08-02.md', [
			'- [ ] Run',
			'      [goal::pace 5.6 min/km]',
		])
		const panel = await openMetrics()
		const modal = browser.$(MODAL)
		const header = panel.$('th [aria-label="Total shows"]')
		const tooltip = browser.$('.tooltip')

		await tap(header)
		await expect(tooltip).toHaveText(
			expect.stringContaining('How several results become one number')
		)
		// The next tap closes it.
		await tap(modal.$('.modal-title'))
		await waitForNoTooltip()

		// So does scrolling.
		await tap(header)
		await expect(tooltip).toBeDisplayed()
		await browser.execute(
			(el) => el.dispatchEvent(new Event('scroll')),
			await panel.$('.table-wrapper').getElement()
		)
		await waitForNoTooltip()
	})

	it('links the time goals to the tags with a time goal', async function () {
		await writeNote('2026-08-02.md', [
			'---',
			'tag_goals:',
			'  - "#focus 2h"',
			'  - "#routine <1h"',
			'---',
			'- [ ] Deep work #focus',
			'      [goal::2h]',
		])
		const panel = await openMetrics()
		await expectMetrics(panel, [])
		// Time against goals of different tasks and days adds up to nothing.
		await expectTotal(panel, 1, '—')
		await hoverForTooltip(panel.$('tbody [aria-label="Time goals"]'))
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('All the goals on time spent')
		)
		const tagLink = panel.$('button[aria-label="Show the tags of Time goals"]')
		await expect(tagLink).toHaveText('2')
		await hoverForTooltip(tagLink)
		await expect(browser.$('.tooltip')).toHaveText(
			'2 tags with a time goal, on 1 note: #focus, #routine'
		)

		await tagLink.click()
		const modal = browser.$(MODAL)
		await expect(modal.$('[role="tab"][aria-selected="true"]')).toHaveText(
			'Tags'
		)
		const tags = modal.$(
			'[aria-labelledby="task-time-tracker-manager-tab-tags"]'
		)
		await expect(tags.$('input[aria-label="Filter tags"]')).toHaveValue(
			'goal:time'
		)
		// #routine also tags a task of the 1st: 2 notes, so it comes first.
		await expect(tags.$('tbody')).toHaveChildren(2)
		await expect(tags.$('tbody tr:nth-child(1) .name')).toHaveText('#routine')
		await expect(tags.$('tbody tr:nth-child(2) .name')).toHaveText('#focus')
		await expect(
			tags.$(
				'tbody tr:nth-child(1) [role="img"][aria-label^="Has a time goal"]'
			)
		).toHaveAttribute('aria-label', 'Has a time goal on 1 note')
	})
})
