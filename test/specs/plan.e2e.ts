import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { selectDailyViewTab } from './support/dailyView'
import { dayNote, isoDateTime } from './support/days'
import { resetVault } from './support/vault'

const pad = (n: number) => String(n).padStart(2, '0')
/** `HH:MM` some minutes before now. */
const ago = (minutes: number) => {
	const at = new Date(Date.now() - minutes * 60000)
	return `${pad(at.getHours())}:${pad(at.getMinutes())}`
}

const today = dayNote(0)
const head = () => [
	'---',
	`day_start: ${isoDateTime(new Date(Date.now() - 5 * 3600000))}`,
	`day_end: ${isoDateTime(new Date(Date.now() + 3 * 3600000))}`,
	'---',
]
const tasks = () => [
	'- [ ] Write report',
	'      goal: 3h',
	'      estimate: 2h30m',
	`      clock: ${ago(280)} - ${ago(150)}`,
	`      clock: ${ago(30)} - now`,
	'- [ ] Read papers',
	'      estimate: 2h',
	'- [ ] Groceries',
]

/** The note's task lines, without its frontmatter and running times. */
async function taskLines(): Promise<string[]> {
	const content = await obsidianPage.read(today.path)
	return content
		.split('---\n')
		.slice(2)
		.join('---\n')
		.trim()
		.split('\n')
		.filter((line) => !line.includes('clock:'))
}

async function waitForLines(expected: string[]) {
	await browser.waitUntil(
		async () => JSON.stringify(await taskLines()) === JSON.stringify(expected),
		{ timeoutMsg: 'the note did not change as expected' }
	)
	assert.deepStrictEqual(await taskLines(), expected)
}

describe('Plan tab', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(today.path, [...head(), ...tasks()].join('\n'))
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:open-plan-tab'
		)
		await selectDailyViewTab('Plan')
		await expect(browser.$('.hourglass')).toBeDisplayed()
	})

	it('changes an estimate from its layer', async function () {
		// Write report is over its estimate already: only Read papers is left.
		const lower = browser.$(
			'button[aria-label="Lower the estimate of Read papers by 15 minutes"]'
		)
		await expect(lower).toBeDisplayed()
		await lower.click()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 1h45m',
			'- [ ] Groceries',
		])
	})

	it('tops up an estimate from a warning', async function () {
		const warnings = browser.$('button*=warning')
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await warnings.click()
		await expect(
			browser.$('[role="dialog"][aria-label="Warnings"]')
		).toBeDisplayed()
		const fix = browser.$('button=Top up to 3h 00m')
		await expect(fix).toBeDisplayed()
		await fix.click()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 3h',
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Groceries',
		])
		await expect(browser.$('button*=warning')).toHaveText(
			expect.stringContaining('No warnings')
		)
	})

	it('plans a suggested task with its estimate', async function () {
		await browser.$('button*=suggestion').click()
		await expect(
			browser.$('[role="dialog"][aria-label="Suggestions"]')
		).toBeDisplayed()
		// A new task, with no history: 30 minutes.
		const plan = browser.$('button[aria-label="Plan Groceries for 30m"]')
		await expect(plan).toBeDisplayed()
		await plan.click()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Groceries',
			'      estimate: 30m',
		])
	})

	it('changes an estimate typed in its layer', async function () {
		const field = browser.$('input[aria-label="Estimate of Read papers"]')
		await expect(field).toHaveValue('2h')
		await field.click()
		await browser.keys('45m')
		await expect(field).toHaveValue('45m')
		await browser.keys('Enter')
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 45m',
			'- [ ] Groceries',
		])
	})

	it('shows the estimate a drag gives before it ends', async function () {
		const field = browser.$('input[aria-label="Estimate of Read papers"]')
		const edge = browser.$(
			'button[aria-label="Resize what is left of Read papers"]'
		)
		await expect(field).toHaveValue('2h')
		await browser
			.action('pointer')
			.move({ origin: edge })
			.down()
			.move({ origin: 'pointer', y: -12, duration: 100 })
			.perform(true)
		// How much 12 pixels are depends on the window: more than 2h anyway.
		await expect(field).toHaveValue(expect.stringMatching(/^2h\d+m$/))
		const shown = await field.getValue()
		assert.ok((await taskLines()).includes('      estimate: 2h'))

		await browser.action('pointer').up().perform()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			`      estimate: ${shown}`,
			'- [ ] Groceries',
		])
	})

	it('names a 5-minute task of an 18-hour day once zoomed in', async function () {
		await obsidianPage.write(
			today.path,
			[
				'---',
				`day_start: ${isoDateTime(new Date(Date.now() - 1 * 3600000))}`,
				`day_end: ${isoDateTime(new Date(Date.now() + 17 * 3600000))}`,
				'---',
				'- [ ] Water plants',
				'      estimate: 5m',
			].join('\n')
		)
		const zoomIn = browser.$('button[aria-label="Zoom in"]')
		await expect(browser.$('.plan-end')).toBeDisplayed()
		for (let press = 0; press < 20 && (await zoomIn.isEnabled()); press++) {
			await zoomIn.click()
		}
		await expect(zoomIn).toBeDisabled()
		const name = browser.$('.hourglass').$('span=Water plants')
		await expect(name).toExist()
		// Not WebDriver's own scrolling, which turns the wheel from the middle.
		await browser.execute(
			(el) =>
				(el as unknown as HTMLElement).scrollIntoView({ block: 'center' }),
			await name.getElement()
		)
		await expect(name).toBeDisplayedInViewport()
	})

	it('plans a task found in the search with its usual time', async function () {
		// The same weekday last week: 20 minutes on a task today's note lacks.
		await obsidianPage.write(
			dayNote(-7).path,
			['- [ ] Water plants #home', '      clock: 09:00 - 09:20'].join('\n')
		)
		const search = browser.$('input[aria-label="Task to plan"]')
		await search.click()
		await browser.keys('water')
		const option = browser.$('[role="option"][aria-selected="true"]')
		await expect(option).toHaveText(
			expect.stringMatching(/Water plants[\s\S]*usually 20m/)
		)
		await browser.keys('Enter')

		await expect(browser.$('.modal-title')).toHaveText('Plan Water plants')
		const field = browser.$('.modal input[type="text"]')
		await expect(field).toHaveValue('20m')
		await browser.keys('Enter')
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Groceries',
			'- [ ] Water plants #home',
			'      estimate: 20m',
		])
	})
})
