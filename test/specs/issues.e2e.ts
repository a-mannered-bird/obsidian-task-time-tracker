import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { noticeWith } from './support/notices'
import { hoverForTooltip } from './support/tooltip'
import { openSettings, settingItem } from './support/settings'
import { resetVault } from './support/vault'
import { typeTime } from './support/timePrompt'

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

/** The top modal, once its title ends so (the day in it depends on the year). */
async function promptEndingWith(suffix: string) {
	const top = async () => {
		const containers = await browser.$$('.modal-container').getElements()
		return containers[containers.length - 1]?.$('.modal')
	}
	await browser.waitUntil(
		async () =>
			((await (await top())?.$('.modal-title').getText()) ?? '').endsWith(
				suffix
			),
		{ timeoutMsg: `no prompt ending with "${suffix}" opened` }
	)
	const prompt = await top()
	assert.ok(prompt)
	await expect(prompt.$('.modal-title')).toHaveText(
		expect.stringContaining(suffix)
	)
	return prompt
}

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
		// Deep work and Deep wok, Task A and Task B are a letter apart; the
		// three notes have clocks and no start or end of day.
		await expect(gear()).toHaveAttribute('aria-describedby')
		await hoverForTooltip(gear())
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('4 tasks, 3 days with issues')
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

	it('lists the days without a start or end of day and asks each for what it lacks', async function () {
		await obsidianPage.write(
			'2026-08-02.md',
			[
				'---',
				'day_start: 2026-08-02T08:00:00',
				'---',
				'- [ ] Email',
				'      [clock::2026-08-02T09:00:00--2026-08-02T10:00:00]',
			].join('\n')
		)
		await obsidianPage.write(
			'2026-08-03.md',
			[
				'---',
				'day_start: 2026-08-03T08:00:00',
				'day_end: 2026-08-03T18:00:00',
				'---',
				'- [ ] Email',
				'      [clock::2026-08-03T09:00:00--2026-08-03T10:00:00]',
			].join('\n')
		)
		const before = await obsidianPage.read('2026-08-01.md')
		await openDailyView('Tracker')
		// The issues are checked again once the notes are left alone.
		await expect(gear()).toHaveAttribute('aria-describedby')
		const summaryId = await gear().getAttribute('aria-describedby')
		await expect(browser.$(`[id="${summaryId}"]`)).toHaveElementProperty(
			'textContent',
			expect.stringContaining('2 days with issues')
		)

		await gear().click()
		const days = browser
			.$('.menu')
			.$('.menu-item-title=Issues: 2 days without a start or end of day')
		await expect(days).toBeDisplayed()
		await days.click()

		// A second menu, where the first was: each day says what it lacks.
		await expect(
			browser.$('.menu-item-title*=August 2: no end of day')
		).toBeDisplayed()
		const august1 = browser.$(
			'.menu-item-title*=August 1: no start or end of day'
		)
		await expect(august1).toBeDisplayed()
		await august1.click()

		// The note opens, then its start and end are asked as times of day;
		// the notices name the day, which depends on the year.
		const start = await promptEndingWith('start?')
		await expect(start.$('.modal-title')).toHaveText(
			expect.stringContaining('August 1')
		)
		// The timeline shows the day's first clocks behind it, and the prompt
		// says which one its time opens on.
		await expect(browser.$('button[role="tab"]=Timeline')).toHaveAttribute(
			'aria-selected',
			'true'
		)
		await expect(start.$('p*=The first task')).toHaveText(
			'The first task, "Workout", started at 07:00.'
		)
		await typeTime(start, '07:30')
		await start.$('button=OK').click()
		await expect(noticeWith('Start of day set to')).toBeDisplayed()

		const end = await promptEndingWith('end?')
		await expect(end.$('p*=The last task')).toHaveText(
			'The last task, "Email", ended at 11:00.'
		)
		await typeTime(end, '18:00')
		await end.$('button=OK').click()
		await expect(noticeWith('End of day set to')).toBeDisplayed()

		await browser.waitUntil(
			async () =>
				(await obsidianPage.read('2026-08-01.md')).includes('day_end'),
			{ timeoutMsg: 'the end of day was not written' }
		)
		assert.strictEqual(
			await obsidianPage.read('2026-08-01.md'),
			[
				'---',
				'day_start: 2026-08-01T07:30:00',
				'day_end: 2026-08-01T18:00:00',
				'---',
				before,
			].join('\n')
		)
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

	it('previews the lines before joining overlapping clocks', async function () {
		const before = [
			'- [ ] Gardening',
			'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
			'      [clock::2026-08-03T10:00:00--2026-08-03T12:00:00]',
		].join('\n')
		await obsidianPage.write(NOTE, before)
		await openDailyView('Tracker')
		const title = browser.$('.modal-title=Join overlapping clocks')
		const preview = browser.$('.modal*=The lines of').$('pre')

		await openWarning(
			'Gardening',
			'Overlapping clocks: 1',
			'Overlapping clocks in'
		)
		await expect(title).toBeDisplayed()
		await expect(preview).toHaveText(
			expect.stringContaining('2026-08-03T09:00:00--2026-08-03T12:00:00')
		)
		await browser.$('button=Cancel').click()
		await title.waitForExist({ reverse: true })
		assert.strictEqual(await obsidianPage.read(NOTE), before)

		await pickWarning(
			'Gardening',
			'Overlapping clocks: 1',
			'Overlapping clocks in'
		)
		await expect(title).toBeDisplayed()
		await browser.$('button=Join').click()
		await expect(noticeWith('1 clock line joined')).toBeDisplayed()
		// 09:00–10:30 and 10:00–12:00 share half an hour: one clock of 3h.
		assert.strictEqual(
			await obsidianPage.read(NOTE),
			[
				'- [ ] Gardening',
				'      [clock::2026-08-03T09:00:00--2026-08-03T12:00:00]',
			].join('\n')
		)
		// The first table: the hidden tabs have rows without issues too.
		await expect(
			modal().$('tbody').$('[aria-label="No issues"]')
		).toBeDisplayed()
		await closeModal()
	})

	it('shows the clock of a warning on the timeline of its day', async function () {
		await obsidianPage.write(
			'2026-08-02.md',
			[
				'---',
				'day_start: 2026-08-02T08:00:00',
				'---',
				'- [ ] Backup',
				'      [clock::2026-08-02T05:00:00--2026-08-02T05:15:00]',
				'- [ ] Hike',
				'      [clock::2026-08-02T06:00:00--2026-08-02T23:00:00]',
			].join('\n')
		)
		await openDailyView('Tracker')

		// A session of 17 hours: further out than the default zoom.
		await openWarning('Hike', 'Unusually long session: 1', '17h')
		await expectShownBlock('Hike, 06:00 to 23:00')
		await expectHighlightedLine('2026-08-02T06:00:00')

		// A quarter of an hour before the start of day: further in, the note
		// already shown.
		await openWarning(
			'Backup',
			'Clock outside the start and end of day: 1',
			'Before the start of day'
		)
		await expectShownBlock('Backup, 05:00 to 05:15')
		await expectHighlightedLine('2026-08-02T05:00:00')
		await expect(noticeWith('"Backup" clocked')).toBeDisplayed()
	})

	it('closes Settings when a warning leads to a note', async function () {
		await obsidianPage.write(
			'2026-08-02.md',
			'- [ ] Hike\n      [clock::2026-08-02T06:00:00--2026-08-02T23:00:00]'
		)
		await openDailyView('Tracker')
		const mainWindow = await browser.getWindowHandle()
		await openSettings()
		await settingItem('Manage tracking data').$('button=Manage data').click()

		// The manager opens over Settings, in whichever window that is.
		await expect(modal()).toBeDisplayed()
		await pickWarning('Hike', 'Unusually long session: 1', '17h')

		await browser.waitUntil(
			async () => (await browser.getWindowHandles()).length === 1,
			{ timeoutMsg: 'the Settings window stayed open' }
		)
		await browser.switchToWindow(mainWindow)
		await expectShownBlock('Hike, 06:00 to 23:00')
		await expectHighlightedLine('2026-08-02T06:00:00')
	})

	it('shows a clock ending before it starts on the timeline', async function () {
		await obsidianPage.write(
			'2026-08-02.md',
			[
				'- [ ] Chores',
				'      [clock::2026-08-02T10:00:00--2026-08-02T10:05:00]',
				'      [clock::2026-08-02T22:31:32--2026-08-02T22:27:22]',
			].join('\n')
		)
		await openDailyView('Tracker')
		await openWarning(
			'Chores',
			'Clock ending before it starts: 1',
			'Ends before it starts'
		)

		await expect(browser.$('button[role="tab"]=Timeline')).toHaveAttribute(
			'aria-selected',
			'true'
		)
		const block = browser.$('[aria-label="Chores, 22:31 to 22:27"]')
		await expect(block).toHaveAttribute('aria-current', 'true')
		await expect(block).toBeDisplayed({ withinViewport: true })
		await expect(block).toHaveAttribute(
			'title',
			expect.stringContaining('Ends before it starts in 2026-08-02')
		)

		// 40 px down is 4 minutes from 22:27, still no later than the start: the
		// clock gets the shortest length, one step of a minute.
		await browser
			.action('pointer', { parameters: { pointerType: 'mouse' } })
			.move({ origin: block })
			.down()
			.move({ origin: 'pointer', x: 0, y: 40, duration: 200 })
			.up()
			.perform()
		await expect(
			browser.$('[aria-label="Chores, 22:31 to 22:32"]')
		).toBeDisplayed()
		await browser.waitUntil(
			async () =>
				(await obsidianPage.read('2026-08-02.md')).includes(
					'[clock::2026-08-02T22:31:32--2026-08-02T22:32:32]'
				),
			{ timeoutMsg: 'the clock was not given its new end' }
		)
	})
})

/** Opens a task's warning in the task manager and picks its entry. */
async function openWarning(task: string, warning: string, entry: string) {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:manage-tasks'
	)
	await pickWarning(task, warning, entry)
}

/** The same, the task manager already open. */
async function pickWarning(task: string, warning: string, entry: string) {
	await modal().$('input[aria-label="Filter tasks"]').setValue(`"${task}"`)
	await expect(modal().$('tbody')).toHaveChildren(1)
	await modal().$(`button[aria-label="${warning}"]`).click()
	const item = browser.$('.menu').$(`.menu-item-title*=${entry}`)
	await expect(item).toBeDisplayed()
	await item.click()
}

/** The block is marked, wholly in view, and tall enough to read. */
async function expectShownBlock(label: string) {
	await expect(browser.$('button[role="tab"]=Timeline')).toHaveAttribute(
		'aria-selected',
		'true'
	)
	await expect(browser.$('.note-date')).toHaveText('08-02')
	const block = browser.$(`[aria-label="${label}"]`)
	await expect(block).toHaveAttribute('aria-current', 'true')
	let seen = ''
	await browser
		.waitUntil(async () => {
			seen = await browser.execute((label) => {
				const panel = document.querySelector('[role="tabpanel"]')
				const toolbar = panel?.querySelector('.timeline-toolbar')
				const block = panel?.querySelector(`[aria-label="${label}"]`)
				if (!panel || !(toolbar instanceof HTMLElement) || !block)
					return 'missing elements'
				const view = panel.getBoundingClientRect()
				const rect = block.getBoundingClientRect()
				// The bottom padding lies under the status bar.
				const covered = parseFloat(getComputedStyle(panel).paddingBottom)
				return rect.top >= view.top + toolbar.offsetHeight &&
					rect.bottom <= view.bottom - covered &&
					rect.height >= 47
					? 'in view'
					: `block ${rect.top}–${rect.bottom} in ${view.top}–${view.bottom}`
			}, label)
			return seen === 'in view'
		})
		.catch(() => undefined)
	assert.strictEqual(seen, 'in view')
}

/** The editor flashes the line it was opened at. */
async function expectHighlightedLine(start: string) {
	await expect(browser.$('.cm-content .is-flashing')).toHaveText(
		expect.stringContaining(start)
	)
}
