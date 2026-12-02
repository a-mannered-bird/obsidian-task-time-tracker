import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { hoverForTooltip } from './support/tooltip'
import { resetVault } from './support/vault'

/**
 * The daily view points at what the managers flag: a dot on the gear button
 * and counts in its menu for the whole vault, a warning on the rows, goal
 * cards and timeline blocks of the note shown.
 */

const NOTE = '2026-08-03.md'

const button = (label: string) => browser.$(`button[aria-label="${label}"]`)
const gear = () => button('Settings and managers')
const modal = () => browser.$('.task-time-tracker-manager-modal')
const selectedTab = () => modal().$('[role="tab"][aria-selected="true"]')

async function closeModal() {
	await browser.keys('Escape')
	await browser.waitUntil(async () => !(await modal().isExisting()), {
		timeoutMsg: 'the manager stayed open',
	})
}

describe('issues in the daily view', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.openFile(NOTE)
	})

	it('announces the issues on the gear and opens them from its menu', async function () {
		await openDailyView('Tracker')
		// Deep work and Deep wok, Task A and Task B are a letter apart.
		await expect(gear()).toHaveAttribute('aria-describedby')
		await hoverForTooltip(gear())
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('4 tasks with issues')
		)

		await gear().click()
		const menu = browser.$('.menu')
		await expect(menu.$('.menu-item-title=Manage tags')).toBeDisplayed()
		const tasks = menu.$('.menu-item-title=Manage tasks · 4 with issues')
		await expect(tasks).toBeDisplayed()
		await tasks.click()

		await expect(selectedTab()).toHaveText('Tasks')
		await expect(modal().$('button=Issues only')).toHaveAttribute(
			'aria-pressed',
			'true'
		)
		await expect(modal().$('tbody')).toHaveChildren(4)
		await closeModal()
	})

	it('shows a task of the note has issues until they are dismissed', async function () {
		await openDailyView('Tracker')
		await expect(button('Issues with Task B')).toBeDisplayed()
		const warning = button('Issues with Task A')
		await hoverForTooltip(warning)
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('Name close to "Task B"')
		)

		await warning.click()
		await expect(modal().$('input[aria-label="Filter tasks"]')).toHaveValue(
			'"Task A"'
		)
		await expect(modal().$('tbody')).toHaveChildren(1)
		await modal()
			.$('button[aria-label="Name close to another task: 1"]')
			.click()
		const ignore = browser.$('.menu').$('.menu-item-title=Ignore this warning')
		await expect(ignore).toBeDisplayed()
		await ignore.click()
		await expect(modal().$('[aria-label="No issues"]')).toBeDisplayed()
		await closeModal()

		await browser.waitUntil(async () => !(await warning.isExisting()), {
			timeoutMsg: 'the dismissed warning stayed on its row',
		})
		// Its tags still differ between notes.
		await expect(button('Issues with Task B')).toBeDisplayed()

		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.dismissedIssues = []
			await plugin.saveSettings()
		})
	})

	it('shows a goal has issues on its card', async function () {
		await obsidianPage.write(
			'2026-08-02.md',
			'- [ ] Running\n      [goal::distance 3/5 mi]'
		)
		await obsidianPage.write(
			NOTE,
			'- [ ] Running\n      [goal::distance 3/5 km]'
		)
		await openDailyView('Goals')
		const warning = browser.$(
			'[role="listitem"] button[aria-label^="Issues with"]'
		)
		await expect(warning).toBeDisplayed()

		await warning.click()
		await expect(selectedTab()).toHaveText('Goals')
		await expect(modal().$('input[aria-label="Filter goals"]')).toHaveValue(
			'distance'
		)
		await closeModal()
	})

	it('shows a clock has issues on its timeline block', async function () {
		await obsidianPage.write(
			NOTE,
			[
				'- [ ] Email',
				'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
				'      [clock::2026-08-03T10:00:00--2026-08-03T12:00:00]',
			].join('\n')
		)
		await openDailyView('Timeline')
		const warning = button('Issues with Email, 10:00 to 12:00')
		await expect(warning).toBeDisplayed()

		await warning.click()
		await expect(modal().$('input[aria-label="Filter tasks"]')).toHaveValue(
			'"Email"'
		)
		await expect(
			modal().$('button[aria-label="Overlapping clocks: 1"]')
		).toBeDisplayed()
		await closeModal()
	})
})
