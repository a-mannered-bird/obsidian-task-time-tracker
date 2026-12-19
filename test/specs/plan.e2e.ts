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
})
