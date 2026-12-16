import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { TEST_IDS } from '../../src/app/kit/testIds'
import { restoreTimeOfDay, setTimeOfDay } from './support/clock'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { typeTime } from './support/timePrompt'
import { resetVault } from './support/vault'

/**
 * Plan tomorrow: the note it creates from the template, its plan in view
 * whatever the layout, and yesterday staying the current day past midnight
 * while today's note holds only that plan.
 */

const COMMAND = 'obsidian-task-time-tracker:plan-tomorrow'
const LAYOUT_KEY = 'task-time-tracker-timeline-layout'
const LAYER_KEY = 'task-time-tracker-timeline-layer'
/** A note that is not a daily note, so nothing pins the view to a day. */
const SCRATCH = 'Scratch.md'

const TEMPLATE = `---
tag_goals:
  - '#work 6h'
---

# {{title}}

- [ ] Deep work #work
      goal: 3h
- [ ] Email #work
`

const fromTemplate = (date: string) => TEMPLATE.replace('{{title}}', date)

const labelled = (label: string) => browser.$(`[aria-label="${label}"]`)
const layoutButton = (layout: string) => labelled(`Timeline layout: ${layout}`)
const planLane = () => browser.$(`[data-testid="${TEST_IDS.timelinePlanLane}"]`)
const strip = () => browser.$('section*=Not scheduled')
/** The daily view header shows a note's `YYYY-MM-DD` date as `MM-DD`. */
const headerDate = (date: string) => browser.$(`span=${date.slice(5)}`)

/** The core Daily notes plugin's options are private API, as in the plugin. */
async function setDailyNotesTemplate(template: string) {
	await browser.executeObsidian(({ app }, template) => {
		const plugins = Reflect.get(app, 'internalPlugins') as {
			getPluginById(id: string): { instance: { options: object } }
		}
		Reflect.set(
			plugins.getPluginById('daily-notes').instance.options,
			'template',
			template
		)
	}, template)
}

async function saveLayout(layout: string | null, layer: string | null) {
	await browser.executeObsidian(
		({ app }, saved) => {
			// A fresh view: an open one keeps its scroll and its layout.
			app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
			for (const [key, value] of saved) app.saveLocalStorage(key!, value)
		},
		[
			[LAYOUT_KEY, layout],
			[LAYER_KEY, layer],
		]
	)
}

const savedLayout = () =>
	browser.executeObsidian(
		({ app }, keys) =>
			keys.map((key) => app.loadLocalStorage(key) as string | null),
		[LAYOUT_KEY, LAYER_KEY]
	)

async function setPlanUntil(minutes: number | null) {
	await browser.executeObsidian(async ({ plugins }, minutes) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.planUntil = minutes
		await plugin.saveSettings()
	}, minutes)
}

async function noteText(path: string): Promise<string | null> {
	return browser.executeObsidian(async ({ app }, path) => {
		const file = app.vault.getFileByPath(path)
		return file ? app.vault.read(file) : null
	}, path)
}

async function waitForNote(path: string, expected: string) {
	await browser.waitUntil(async () => (await noteText(path)) === expected, {
		timeoutMsg: `${path} never held ${JSON.stringify(expected)}`,
	})
	assert.strictEqual(await noteText(path), expected)
}

describe('planning tomorrow', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(SCRATCH, 'Not a daily note.\n')
		await saveLayout(null, null)
		await setPlanUntil(20 * 60)
	})

	afterEach(async function () {
		await restoreTimeOfDay()
		await setDailyNotesTemplate('')
		await setPlanUntil(null)
		await saveLayout(null, null)
	})

	it("creates tomorrow's note from the template and plans it, the layout chosen kept", async function () {
		const today = dayNote(0)
		const tomorrow = dayNote(1)
		const tracked = '- [ ] Email #work\n      clock: 20:00 - 20:30\n'
		await obsidianPage.write('Templates/Daily.md', TEMPLATE)
		await setDailyNotesTemplate('Templates/Daily')
		await obsidianPage.write(today.path, tracked)
		await saveLayout('tracked-only', null)
		await setTimeOfDay('21:00')
		await obsidianPage.openFile(today.path)
		await openDailyView('Timeline')
		await expect(layoutButton('Tracked only')).toBeDisplayed()

		await browser.executeObsidianCommand(COMMAND)
		await expect(headerDate(tomorrow.date)).toBeDisplayed()
		// Tracked only hides the plan: the switch takes its place, plan in front.
		await expect(layoutButton('One at a time')).toBeDisplayed()
		await expect(browser.$('button=Plan')).toHaveAttribute(
			'aria-pressed',
			'true'
		)
		await expect(planLane()).toBeDisplayed()
		await waitForNote(tomorrow.path, fromTemplate(tomorrow.date))

		// The goal's 3 hours, and the 30 minutes Email took today.
		await expect(strip().$('ul')).toHaveChildren(2)
		await expect(browser.$('span=11h 00m free until 20:00')).toBeDisplayed()
		await browser.$('button=Plan my day').click()
		await expect(labelled('Proposed: Deep work, 09:00 to 12:00')).toBeExisting()
		await expect(labelled('Proposed: Email, 12:00 to 12:30')).toBeExisting()
		await browser.$('button=Accept').click()
		await expect(labelled('Planned: Email, 12:00 to 12:30')).toBeExisting()
		await waitForNote(
			tomorrow.path,
			fromTemplate(tomorrow.date)
				.replace('goal: 3h', 'goal: 3h\n      plan: 09:00 - 12:00')
				.replace(
					'- [ ] Email #work',
					'- [ ] Email #work\n      plan: 12:00 - 12:30'
				)
		)

		// Another note shows as the user chose.
		await obsidianPage.openFile(today.path)
		await expect(headerDate(today.date)).toBeDisplayed()
		await expect(layoutButton('Tracked only')).toBeDisplayed()
		assert.deepStrictEqual(await savedLayout(), ['tracked-only', null])
		assert.strictEqual(await noteText(today.path), tracked)
	})

	it("opens the plan of a note already there from the timeline's button, unchanged", async function () {
		const today = dayNote(0)
		const tomorrow = dayNote(1)
		const prepared = '- [ ] Call\n      plan: 10:00 - 10:30\n'
		await obsidianPage.write('Templates/Daily.md', TEMPLATE)
		await setDailyNotesTemplate('Templates/Daily')
		await obsidianPage.write(today.path, '- [ ] Email\n')
		await obsidianPage.write(tomorrow.path, prepared)
		await saveLayout('one-at-a-time', 'tracked')
		await obsidianPage.openFile(today.path)
		await openDailyView('Timeline')
		await expect(browser.$('button=Tracked')).toHaveAttribute(
			'aria-pressed',
			'true'
		)

		await labelled('Plan tomorrow').click()
		await expect(headerDate(tomorrow.date)).toBeDisplayed()
		await expect(browser.$('button=Plan')).toHaveAttribute(
			'aria-pressed',
			'true'
		)
		await expect(labelled('Planned: Call, 10:00 to 10:30')).toBeExisting()
		assert.strictEqual(await noteText(tomorrow.path), prepared)

		await obsidianPage.openFile(today.path)
		await expect(headerDate(today.date)).toBeDisplayed()
		await expect(browser.$('button=Tracked')).toHaveAttribute(
			'aria-pressed',
			'true'
		)
		assert.deepStrictEqual(await savedLayout(), ['one-at-a-time', 'tracked'])
	})

	describe('past midnight', function () {
		const yesterday = () => dayNote(-1)
		const TRACKED = [
			'- [ ] Write blog post',
			'      clock: 22:40 - now',
			'- [ ] Letters',
			'',
		].join('\n')
		const PLANNED = [
			'- [ ] Deep work #work',
			'      goal: 3h',
			'      plan: 09:00 - 12:00',
			'',
		].join('\n')
		const viewing = () => browser.$('[role="status"]*=You\'re viewing')

		beforeEach(async function () {
			await obsidianPage.write(yesterday().path, TRACKED)
			await setTimeOfDay('00:30')
		})

		it("stays on yesterday while today's note holds only a plan, until something happens there", async function () {
			const today = dayNote(0)
			await obsidianPage.write(today.path, PLANNED)
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')

			await expect(viewing()).toHaveText(
				expect.stringContaining("You're viewing yesterday")
			)
			// Its clock still runs, rather than being left running.
			await expect(browser.$('h2*=Now')).toBeDisplayed()
			await browser.$('button[aria-label="Stop Write blog post"]').click()
			await waitForNote(
				yesterday().path,
				TRACKED.replace('22:40 - now', '22:40 - 00:30')
			)
			assert.strictEqual(await noteText(today.path), PLANNED)

			// The first clock of today's note ends the day before.
			await obsidianPage.write(
				today.path,
				PLANNED.replace('12:00\n', '12:00\n      clock: 00:20 - 00:25\n')
			)
			await expect(headerDate(today.date)).toBeDisplayed()
			await obsidianPage.openFile(yesterday().path)
			await expect(headerDate(yesterday().date)).toBeDisplayed()
			await expect(
				browser.$('button[aria-label="Add a clock to Letters"]')
			).toBeExisting()
		})

		it('plans the night of the day that goes on, then the day just begun', async function () {
			const today = dayNote(0)
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Timeline')
			await expect(headerDate(yesterday().date)).toBeDisplayed()
			await expect(strip().$('ul')).toHaveChildren(2)
			await strip().$('button*=Letters').click()
			const modal = browser.$('.modal')
			await expect(modal.$('.modal-title')).toHaveText('When to plan Letters?')
			await typeTime(modal, '01:00')
			await modal.$('button=Plan 30m').click()
			await expect(strip().$('ul')).toHaveChildren(1)
			// A time on another day than the note's carries its date.
			await waitForNote(
				yesterday().path,
				TRACKED.replace(
					'- [ ] Letters',
					`- [ ] Letters\n      plan: ${today.date} 01:00 - 01:30`
				)
			)

			// The day after the current one is the one just begun.
			await browser.executeObsidianCommand(COMMAND)
			await expect(headerDate(today.date)).toBeDisplayed()
			await waitForNote(today.path, '')
			assert.strictEqual(await noteText(dayNote(1).path), null)
		})
	})
})
