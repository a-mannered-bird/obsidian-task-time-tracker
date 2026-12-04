import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { resetPluginSettings } from './support/settings'
import { resetVault } from './support/vault'

/**
 * The management modal while the vault has nothing to manage: each tab says
 * so, and leads to today's tab of the daily view where the first task or
 * goal is added, from whichever day was shown.
 */

const NOTES = ['2026-08-01.md', '2026-08-02.md', '2026-08-03.md']

const modal = () => browser.$('.task-time-tracker-manager-modal')
const panel = (tab: 'tasks' | 'tags' | 'metrics') =>
	modal().$(`[aria-labelledby="task-time-tracker-manager-tab-${tab}"]`)

/** The banner naming the day shown when it is not today. */
const otherDay = () => browser.$("span*=You're viewing")

async function openManager(command: string, tab: string) {
	await browser.executeObsidianCommand(`obsidian-task-time-tracker:${command}`)
	await expect(modal().$('[role="tab"][aria-selected="true"]')).toHaveText(tab)
}

async function expectToday(tab: string) {
	await modal().waitForExist({ reverse: true })
	await expect(browser.$(`button[role="tab"]=${tab}`)).toHaveAttribute(
		'aria-selected',
		'true'
	)
	await browser.waitUntil(
		() =>
			browser.executeObsidian(
				({ app }, path) => app.workspace.getActiveFile()?.path === path,
				dayNote(0).path
			),
		{ timeoutMsg: "today's note was not opened" }
	)
	await otherDay().waitForExist({
		reverse: true,
		timeoutMsg: 'the view kept the other day',
	})
}

describe('the manager of an empty vault', function () {
	beforeEach(async function () {
		await resetVault()
		for (const note of NOTES) await obsidianPage.write(note, 'Nothing here.')
		// A tag with an emoji is listed even when no task carries it.
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.tagMappings = []
			await plugin.saveSettings()
		})
		await obsidianPage.openFile(NOTES[0]!)
	})

	after(async function () {
		await resetVault()
		await resetPluginSettings()
	})

	it("leads from no tasks to today's tracker", async function () {
		await openDailyView('Goals')
		await expect(otherDay()).toBeDisplayed()
		await openManager('manage-tasks', 'Tasks')
		await expect(panel('tasks').$('p=No tasks yet')).toBeDisplayed()

		await panel('tasks').$("button=Open today's tracker").click()
		await expectToday('Tracker')
	})

	it("leads from no tags to today's tracker", async function () {
		await openDailyView('Goals')
		await expect(otherDay()).toBeDisplayed()
		await openManager('manage-tags', 'Tags')
		await expect(panel('tags').$('p=No tags yet')).toBeDisplayed()

		await panel('tags').$("button=Open today's tracker").click()
		await expectToday('Tracker')
	})

	it("leads from no custom goals to today's goals", async function () {
		await obsidianPage.write(NOTES[0]!, '- [ ] Read\n      [goal::time 2h]')
		await openDailyView('Tracker')
		await openManager('manage-metrics', 'Goals')
		await expect(panel('metrics').$('p=No custom goals yet')).toBeDisplayed()
		// The time goals stay listed, for their color and emoji.
		await expect(panel('metrics').$('tbody')).toHaveChildren(1)

		await panel('metrics').$("button=Open today's goals").click()
		await expectToday('Goals')
	})

	it('keeps the no match message for filters', async function () {
		await obsidianPage.write(NOTES[0]!, '- [ ] Read')
		await openManager('manage-tasks', 'Tasks')
		await expect(panel('tasks').$('tbody')).toHaveChildren(1)
		await panel('tasks').$('input[aria-label="Filter tasks"]').setValue('zzz')
		await expect(panel('tasks').$('span=No task matches.')).toBeDisplayed()
		await panel('tasks').$('button=Clear filters').click()
		await expect(panel('tasks').$('tbody')).toHaveChildren(1)
		await browser.keys('Escape')
		await modal().waitForExist({ reverse: true })
	})
})
