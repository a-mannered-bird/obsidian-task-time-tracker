import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { Key } from 'webdriverio'
import { TEST_IDS } from '../../src/app/kit/testIds'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { typeTime } from './support/timePrompt'
import { resetVault } from './support/vault'

/**
 * The plan of the day on the Timeline: `plan:` lines drawn, moved and
 * removed in the Plan lane, the layouts showing it, and what End day makes
 * of it. At 60 px per hour the snap step is 15 minutes, 15 px.
 */

const NOTE = '2026-08-03.md'
const PLANNED = [
	'---',
	'day_start: 2026-08-03T08:00:00',
	'---',
	'- [ ] Report #work',
	'      goal: 3h',
	'      plan: 09:00 - 10:30',
	'      clock: 09:20 - 10:05',
	'- [ ] Email',
	'      plan: 11:00 - 11:30',
	'- [ ] Walk',
	'',
].join('\n')

const MORNING = 'Planned: Report, 09:00 to 10:30'
const EMAIL = 'Planned: Email, 11:00 to 11:30'

const labelled = (label: string) => browser.$(`[aria-label="${label}"]`)
const planLane = () => browser.$(`[data-testid="${TEST_IDS.timelinePlanLane}"]`)
const trackedLane = () => browser.$(`[data-testid="${TEST_IDS.timelineLanes}"]`)

async function waitForChange(before: string, path = NOTE) {
	await browser.waitUntil(
		async () => (await obsidianPage.read(path)) !== before,
		{ timeoutMsg: `${path} was not rewritten` }
	)
	return obsidianPage.read(path)
}

/** Open the note at 60 px per hour, 08:00 at the top of the view. */
async function openPlan(content = PLANNED, path = NOTE) {
	await obsidianPage.write(path, content)
	await browser.executeObsidian(async ({ plugins }, path) => {
		const plugin = plugins.obsidianTaskTimeTracker
		const top = new Date(2026, 7, 3, 8).valueOf()
		plugin.settings.timelineViews = { [path]: { zoom: 60, top } }
		await plugin.saveSettings()
	}, path)
	await obsidianPage.openFile(path)
	await openDailyView('Timeline')
}

/** Drag from the middle of an element, or `y` px from it, by `by` px. */
async function drag(label: string, by: number, y = 0) {
	await browser
		.action('pointer', { parameters: { pointerType: 'mouse' } })
		.move({ origin: labelled(label), y })
		.down()
		.move({ origin: 'pointer', y: by })
		.up()
		.perform()
}

async function chooseFromMenu(label: string, items: string[], choice: string) {
	await labelled(label).click()
	const group = browser.$('.menu').$('.menu-group')
	await expect(group).toHaveChildren(items.length)
	for (const [index, item] of items.entries()) {
		await expect(group.$(`.menu-item:nth-child(${index + 1})`)).toHaveText(item)
	}
	await group.$(`.menu-item*=${choice}`).click()
}

/** The menu of a slot on a day that is over: nothing starts there. */
const SLOT_MENU = [
	'Split slot',
	'Duplicate as…',
	'Migrate to…',
	'Delete slot',
	'Go to line',
]

async function pickTask(placeholder: string, name: string, choice = name) {
	const picker = browser.$('.prompt')
	await expect(picker).toBeDisplayed()
	await expect(picker.$('input')).toHaveAttribute('placeholder', placeholder)
	await browser.keys([...name])
	const row = picker.$(`.suggestion-item*=${choice}`)
	await expect(row).toBeDisplayed()
	await row.click()
}

async function chooseLayout(from: string, to: string) {
	await browser.$(`button[aria-label="Timeline layout: ${from}"]`).click()
	const item = browser.$('.menu').$(`.menu-item*=${to}`)
	await expect(item).toBeDisplayed()
	await item.click()
	await expect(
		browser.$(`button[aria-label="Timeline layout: ${to}"]`)
	).toBeDisplayed()
}

const closeView = () =>
	browser.executeObsidian(({ app }) => {
		app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
	})

describe('planning the day', function () {
	beforeEach(async function () {
		await resetVault()
		// A fresh view: an open one keeps its scroll and its layout.
		await closeView()
		await browser.executeObsidian(({ app }) => {
			app.saveLocalStorage('task-time-tracker-timeline-layout', null)
			app.saveLocalStorage('task-time-tracker-timeline-layer', null)
		})
	})

	it('draws a slot for a task, then undoes it', async function () {
		await openPlan()
		await expect(labelled(MORNING)).toBeDisplayed()
		// 120 px below the middle of the slot, 09:45, is 11:45.
		const spot = await browser.execute(
			(lane, block) => {
				const right = lane.getBoundingClientRect().right
				const rect = block.getBoundingClientRect()
				return {
					x: Math.round(right - 8),
					y: Math.round(rect.top + rect.height / 2 + 120),
				}
			},
			await planLane().getElement(),
			await labelled(MORNING).getElement()
		)
		await browser
			.action('pointer', { parameters: { pointerType: 'mouse' } })
			.move(spot)
			.down()
			.move({ origin: 'pointer', y: 45 })
			.up()
			.perform()
		await pickTask('Task to plan 11:45–12:30', 'Walk')

		await expect(labelled('Planned: Walk, 11:45 to 12:30')).toBeDisplayed()
		const added = await waitForChange(PLANNED)
		assert.strictEqual(
			added,
			PLANNED.replace('- [ ] Walk', '- [ ] Walk\n      plan: 11:45 - 12:30')
		)

		await clickNoticeButton(noticeWith('Planned "Walk" 11:45–12:30'), 'Undo')
		await expect(labelled(MORNING)).toBeDisplayed()
		assert.strictEqual(await waitForChange(added), PLANNED)
	})

	it('moves and resizes a slot with the pointer, its clocks left alone', async function () {
		await openPlan()
		await expect(labelled(EMAIL)).toBeDisplayed()
		await drag(EMAIL, 60)
		await expect(labelled('Planned: Email, 12:00 to 12:30')).toBeDisplayed()
		const moved = await waitForChange(PLANNED)
		assert.strictEqual(
			moved,
			PLANNED.replace('plan: 11:00 - 11:30', 'plan: 12:00 - 12:30')
		)

		// 13 px below the middle of 30 px is its bottom edge.
		await drag('Planned: Email, 12:00 to 12:30', 15, 13)
		await expect(labelled('Planned: Email, 12:00 to 12:45')).toBeDisplayed()
		assert.strictEqual(
			await waitForChange(moved),
			moved.replace('plan: 12:00 - 12:30', 'plan: 12:00 - 12:45')
		)
	})

	it('moves and resizes a slot with the keyboard', async function () {
		await openPlan()
		const slot = await labelled(EMAIL).getElement()
		await browser.execute((el) => el.focus(), slot)
		await expect(labelled(EMAIL)).toBeFocused()
		await browser.keys('ArrowDown')
		const moved = 'Planned: Email, 11:15 to 11:45'
		await expect(labelled(moved)).toBeDisplayed()
		const written = await waitForChange(PLANNED)
		await expect(labelled(moved)).toBeFocused()
		await browser.keys([Key.Shift, 'ArrowDown'])
		await expect(labelled('Planned: Email, 11:15 to 12:00')).toBeDisplayed()
		assert.strictEqual(
			await waitForChange(written),
			PLANNED.replace('plan: 11:00 - 11:30', 'plan: 11:15 - 12:00')
		)
	})

	it('splits, duplicates, migrates and deletes a slot from its menu', async function () {
		await openPlan()
		await chooseFromMenu(MORNING, SLOT_MENU, 'Split slot')
		await expect(labelled('Planned: Report, 09:45 to 10:30')).toBeDisplayed()
		// 45 minutes tracked fill the first half.
		const first = 'Planned: Report, 09:00 to 09:45, done'
		await expect(labelled(first)).toBeDisplayed()
		const split = await waitForChange(PLANNED)
		const halves = '      plan: 09:00 - 09:45\n' + '      plan: 09:45 - 10:30\n'
		assert.strictEqual(
			split,
			PLANNED.replace('      plan: 09:00 - 10:30\n', halves)
		)

		await chooseFromMenu(EMAIL, SLOT_MENU, 'Duplicate as…')
		await pickTask('Duplicate 11:00–11:30 as…', 'Walk')
		await expect(labelled('Planned: Walk, 11:00 to 11:30')).toBeDisplayed()
		const duplicated = await waitForChange(split)
		assert.strictEqual(
			duplicated,
			split.replace('- [ ] Walk', '- [ ] Walk\n      plan: 11:00 - 11:30')
		)

		await chooseFromMenu(first, SLOT_MENU, 'Migrate to…')
		await pickTask('Migrate 09:00–09:45 to…', 'Email')
		await expect(labelled('Planned: Email, 09:00 to 09:45')).toBeDisplayed()
		const migrated = await waitForChange(duplicated)
		assert.strictEqual(
			migrated,
			duplicated
				.replace('      plan: 09:00 - 09:45\n', '')
				.replace('- [ ] Email', '- [ ] Email\n      plan: 09:00 - 09:45')
		)

		await chooseFromMenu(
			'Planned: Email, 09:00 to 09:45',
			SLOT_MENU,
			'Delete slot'
		)
		await expect(
			noticeWith('Deleted the planned slot of "Email" 09:00–09:45')
		).toBeDisplayed()
		assert.strictEqual(
			await waitForChange(migrated),
			duplicated.replace('      plan: 09:00 - 09:45\n', '')
		)
	})

	it('outlines the slots of one task that overlap, and completes a ticked one', async function () {
		await openPlan(
			[
				'- [ ] Report',
				'      plan: 09:00 - 10:30',
				'      plan: 10:00 - 11:00',
				'- [x] Email',
				'      plan: 10:00 - 11:00',
				'',
			].join('\n')
		)
		const outlined = { 'outline-style': 'dashed' }
		await expect(labelled(MORNING)).toHaveStyle(outlined)
		await expect(labelled('Planned: Report, 10:00 to 11:00')).toHaveStyle(
			outlined
		)
		await expect(labelled('Planned: Email, 10:00 to 11:00, done')).toHaveStyle({
			'outline-style': 'none',
		})
	})

	it('starts the task of a slot now, switching from the one running', async function () {
		const today = dayNote(0)
		const content = [
			'---',
			`day_start: ${today.date}T00:00:00`,
			'---',
			'- [ ] Chores',
			'      clock: 00:00 - now',
			'- [ ] Report',
			'      plan: 09:00 - 10:30',
			'',
		].join('\n')
		await openPlan(content, today.path)
		await chooseFromMenu(MORNING, ['Start now', ...SLOT_MENU], 'Start now')
		const started = await waitForChange(content, today.path)
		// Chores stops, and the plan stays as written above the new clock.
		assert.match(
			started,
			/- \[ \] Chores\n {6}clock: 00:00 - \d\d:\d\d(:\d\d)?\n- \[ \] Report\n {6}plan: 09:00 - 10:30\n {6}clock: \d\d:\d\d - now\n$/
		)
	})

	it('shows one layer at a time, the other out of reach, and remembers it', async function () {
		await openPlan()
		await chooseLayout('Side by side', 'One at a time')
		const plan = browser.$('button=Plan')
		await expect(browser.$('button=Tracked')).toHaveAttribute(
			'aria-pressed',
			'true'
		)
		await expect(planLane()).toHaveAttribute('inert')

		await plan.click()
		await expect(plan).toHaveAttribute('aria-pressed', 'true')
		await expect(trackedLane()).toHaveAttribute('inert')
		// What is drawn now is planned, and the clock behind does not catch it.
		await drag(EMAIL, 60)
		await expect(labelled('Planned: Email, 12:00 to 12:30')).toBeDisplayed()
		const moved = await waitForChange(PLANNED)
		assert.strictEqual(
			moved,
			PLANNED.replace('plan: 11:00 - 11:30', 'plan: 12:00 - 12:30')
		)

		// Kept on the device, for the next view opened.
		await closeView()
		await openDailyView('Timeline')
		await expect(browser.$('button=Plan')).toHaveAttribute(
			'aria-pressed',
			'true'
		)

		await chooseLayout('One at a time', 'Tracked only')
		await expect(labelled('Report, 09:20 to 10:05')).toBeDisplayed()
		assert.strictEqual(await planLane().isExisting(), false)
	})

	it('moves a slot held with a finger', async function () {
		await openPlan()
		await chooseLayout('Side by side', 'One at a time')
		await browser.$('button=Plan').click()
		await expect(trackedLane()).toHaveAttribute('inert')
		await browser
			.action('pointer', { parameters: { pointerType: 'touch' } })
			.move({ origin: labelled(EMAIL) })
			.down()
			// Longer than the long press that picks the slot up.
			.pause(700)
			.move({ origin: 'pointer', y: 30, duration: 100 })
			.up()
			.perform()
		await expect(labelled('Planned: Email, 11:30 to 12:00')).toBeDisplayed()
		assert.strictEqual(
			await waitForChange(PLANNED),
			PLANNED.replace('plan: 11:00 - 11:30', 'plan: 11:30 - 12:00')
		)
	})

	it('lists the tasks planned and never started at the end of the day, kept unless ticked', async function () {
		const today = dayNote(0)
		await obsidianPage.write(
			today.path,
			[
				'---',
				`day_start: ${today.date}T08:00:00`,
				'---',
				'- [ ] Write',
				'      plan: 09:00 - 10:00',
				'      clock: 09:00 - 10:00',
				'- [ ] Report',
				'      plan: 14:00 - 15:00',
				'- [ ] Walk',
				'      plan: 18:00 - 18:30',
				'- [ ] Call the bank',
				'',
			].join('\n')
		)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		await browser.$('button=End day').click()
		const setEnd = browser.$('.modal')
		await expect(setEnd.$('.modal-title')).toHaveText(
			'When does the tracking period end?'
		)
		await typeTime(setEnd, '22:00')
		await setEnd.$('button=OK').click()

		const modal = browser.$('.modal')
		await expect(modal.$('.modal-title')).toHaveText('End day')
		await expect(modal.$('legend=Planned, never started')).toBeDisplayed()
		const report = modal.$('label=Report · 14:00–15:00').$('input')
		const walk = modal.$('label=Walk · 18:00–18:30').$('input')
		assert.strictEqual(await report.isSelected(), false)
		await walk.click()
		await expect(walk).toBeSelected()
		await modal.$('button=End day').click()
		await browser.waitUntil(
			async () => !(await obsidianPage.read(today.path)).includes('Walk'),
			{ timeoutMsg: 'the day was not ended' }
		)
		const content = await obsidianPage.read(today.path)
		assert.deepStrictEqual(content.slice(content.indexOf('- [')).split('\n'), [
			'- [x] Write',
			'      plan: 09:00 - 10:00',
			'      clock: 09:00 - 10:00',
			'- [ ] Report',
			'      plan: 14:00 - 15:00',
			'',
		])
	})
})
