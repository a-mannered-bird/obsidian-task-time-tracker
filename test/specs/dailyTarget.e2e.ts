import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView, selectDailyViewTab } from './support/dailyView'
import { dayMarkTitle, dayNote, isoDateTime, promptDay } from './support/days'
import { noticeWith } from './support/notices'
import { skipPreviousDayEnd, timeField, typeTime } from './support/timePrompt'
import { relaunchObsidian } from './support/settings'
import { resetVault } from './support/vault'

/**
 * Which daily note the tracker acts on: today's, even before it exists,
 * never the latest earlier one; clocks left running in the note before
 * today's are offered for stopping; a past note says it is one.
 */

/** The modal on top of the stack, if any. */
async function topModal() {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]?.$('.modal')
}

/**
 * The top modal once it is the one titled so: a modal opened right after
 * another one closes takes a moment, and the closing one lingers.
 */
async function modalTitled(title: string) {
	await browser.waitUntil(
		async () =>
			(await (await topModal())?.$('.modal-title').getText()) === title,
		{ timeoutMsg: `no "${title}" modal opened` }
	)
	const modal = await topModal()
	assert.ok(modal)
	await expect(modal.$('.modal-title')).toHaveText(title)
	return modal
}

/** A note that is not a daily note, so nothing pins the tracker to a day. */
const SCRATCH = 'Scratch.md'
const LATEST_FIXTURE = '2026-08-03.md'

async function noteExists(path: string): Promise<boolean> {
	return browser.executeObsidian(
		({ app }, path) => app.vault.getFileByPath(path) !== null,
		path
	)
}

const openTrackerTab = () => openDailyView('Tracker')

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

/** The daily view header shows a note's `YYYY-MM-DD` date as `MM-DD`. */
function headerDate(date: string): string {
	return date.slice(5)
}

describe('daily target', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(SCRATCH, 'Not a daily note.\n')
	})

	it("creates today's note on the first write instead of writing into the latest one", async function () {
		const today = dayNote(0)
		const latestBefore = await obsidianPage.read(LATEST_FIXTURE)
		await obsidianPage.openFile(SCRATCH)
		assert.strictEqual(await noteExists(today.path), false)

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:toggle-task'
		)
		const picker = browser.$('.prompt')
		await expect(picker).toBeDisplayed()
		await browser.keys([...'Plan the week'])
		await expect(picker.$('.suggestion-item.is-selected')).toHaveText(
			expect.stringContaining('Create "Plan the week"')
		)
		await browser.keys('Enter')

		// The first task of the day asks when the day actually started,
		// counting minutes back from the task's start.
		await skipPreviousDayEnd()
		await browser.waitUntil(
			async () =>
				(await browser.$$('.modal-title').getElements()).length === 1 &&
				(await browser.$('.modal-title').getText()) === 'Start of day',
			{ timeoutMsg: 'no "Start of day" modal opened' }
		)
		const modals = await browser.$$('.modal-container').getElements()
		const dayStart = modals[modals.length - 1]!.$('.modal')
		await expect(dayStart.$('.modal-title')).toHaveText('Start of day')
		await expect(dayStart.$('p')).toHaveText(
			"It's the first task of the day! But when did your day actually start?"
		)
		const minutes = dayStart.$('input[type="number"]')
		await expect(minutes).toBeFocused()
		await minutes.setValue('20')
		await expect(minutes).toHaveValue('20')
		await browser.keys('Enter')

		await browser.waitUntil(() => noteExists(today.path), {
			timeoutMsg: "today's note was not created",
		})
		const lines = (await obsidianPage.read(today.path)).trim().split('\n')
		const start = /^ +\[clock::(\S{19})\]$/.exec(lines[4] ?? '')?.[1]
		assert.ok(start?.startsWith(`${today.date}T`), `clock line: ${lines[4]}`)
		assert.ok(start)
		const twentyBefore = new Date(new Date(start).valueOf() - 20 * 60 * 1000)
		assert.deepStrictEqual(lines.slice(0, 4), [
			'---',
			`day_start: ${isoDateTime(twentyBefore)}`,
			'---',
			'- [ ] Plan the week',
		])
		assert.strictEqual(await obsidianPage.read(LATEST_FIXTURE), latestBefore)
	})

	it('stops a clock left running yesterday at its end of day', async function () {
		const yesterday = dayNote(-1)
		const note = [
			'---',
			`day_end: ${yesterday.date}T23:15:00`,
			'---',
			'- [ ] Write blog post',
			`      [clock::${yesterday.date}T22:40:00]`,
			'',
		].join('\n')
		await obsidianPage.write(yesterday.path, note)
		await obsidianPage.openFile(SCRATCH)
		await openTrackerTab()

		await expect(browser.$('h2=Still running from yesterday')).toBeDisplayed()
		const stop = browser.$('button=Stop at 23:15')
		await expect(stop).toBeEnabled()
		await stop.click()

		await browser.waitUntil(
			async () => (await obsidianPage.read(yesterday.path)) !== note,
			{ timeoutMsg: "yesterday's clock was not stopped" }
		)
		assert.strictEqual(
			await obsidianPage.read(yesterday.path),
			note.replace(
				`[clock::${yesterday.date}T22:40:00]`,
				`[clock::${yesterday.date}T22:40:00--${yesterday.date}T23:15:00]`
			)
		)
		// Nothing running is left, so the card goes, and today's note was
		// not needed for that.
		await browser.waitUntil(
			async () =>
				!(await browser.$('h2=Still running from yesterday').isExisting()),
			{ timeoutMsg: 'the card stayed' }
		)
		await expect(browser.$('p=Nothing tracked yet')).toBeDisplayed()
		assert.strictEqual(await noteExists(dayNote(0).path), false)
	})

	it('stops a clock left running yesterday at a typed time', async function () {
		const yesterday = dayNote(-1)
		const note = [
			'- [ ] Write blog post',
			`      [clock::${yesterday.date}T22:40:00]`,
			'',
		].join('\n')
		await obsidianPage.write(yesterday.path, note)
		// Without an end of day and today's note, yesterday's would still be
		// the day (see the carry-over test below).
		await obsidianPage.write(dayNote(0).path, '')
		await obsidianPage.openFile(SCRATCH)
		await openTrackerTab()

		await expect(browser.$('h2=Still running from yesterday')).toBeDisplayed()
		// Without an end of day, the prompt asks for a time of day only.
		const stop = browser.$('button=Stop at…')
		await expect(stop).toBeEnabled()
		await stop.click()

		const modal = await modalTitled('Stop Write blog post')
		// No minutes before now for a clock of yesterday; it opens 30 minutes
		// after the 22:40 start.
		const time = timeField(modal)
		await expect(time).toHaveValue('23:10')
		await typeTime(modal, '23:30')
		await expect(
			modal.$(`p=Stops on ${promptDay(-1)} at 23:30`)
		).toBeDisplayed()
		await modal.$('button=Stop').click()

		await browser.waitUntil(
			async () => (await obsidianPage.read(yesterday.path)) !== note,
			{ timeoutMsg: "yesterday's clock was not stopped" }
		)
		// The day has no end yet, so it is asked for, opening on the last clock.
		const dayEnd = await modalTitled(dayMarkTitle('end', yesterday.date))
		await expect(timeField(dayEnd)).toHaveValue('23:30')
		await typeTime(dayEnd, '23:45')
		await dayEnd.$('button=OK').click()
		await expect(
			browser.$('.notice*=End of day set to yesterday at 23:45.')
		).toBeDisplayed()
		assert.strictEqual(
			await obsidianPage.read(yesterday.path),
			[
				'---',
				`day_end: ${yesterday.date}T23:45:00`,
				'---',
				'- [ ] Write blog post',
				`      [clock::${yesterday.date}T22:40:00--${yesterday.date}T23:30:00]`,
				'',
			].join('\n')
		)
		await expect(browser.$('p=Nothing tracked yet')).toBeDisplayed()
	})

	it('lists a clock left running in a past note apart and stops it at a time of day', async function () {
		const yesterday = dayNote(-1)
		const note = [
			'---',
			`day_start: ${yesterday.date}T22:00:00`,
			'---',
			'- [ ] Write blog post',
			`      [clock::${yesterday.date}T22:40:00]`,
			'',
		].join('\n')
		await obsidianPage.write(yesterday.path, note)
		await obsidianPage.openFile(yesterday.path)
		await openTrackerTab()

		// While yesterday's note is the latest, its day goes on past midnight.
		await expect(browser.$('h2*=Now')).toBeDisplayed()
		await expect(
			browser.$('button[aria-label="Stop Write blog post"]')
		).toBeExisting()

		// Once today's note exists, yesterday is over and its clock left running.
		await obsidianPage.write(dayNote(0).path, '')
		await obsidianPage.openFile(SCRATCH)
		await obsidianPage.openFile(yesterday.path)
		await expect(browser.$('h2=Still running')).toBeDisplayed()
		await browser.$('button[aria-label="Stop Write blog post"]').click()

		const modal = await modalTitled('When does "Write blog post" stop?')
		await expect(timeField(modal)).toHaveValue('23:10')
		await modal.$('button=Stop').click()

		// It was the last running clock and the day has no end: asked next.
		const dayEnd = await modalTitled(dayMarkTitle('end', yesterday.date))
		await expect(timeField(dayEnd)).toHaveValue('23:10')
		await dayEnd.$('button=OK').click()
		await expect(
			browser.$('.notice*=End of day set to yesterday at 23:10.')
		).toBeDisplayed()
		assert.strictEqual(
			await obsidianPage.read(yesterday.path),
			[
				'---',
				`day_start: ${yesterday.date}T22:00:00`,
				`day_end: ${yesterday.date}T23:10:00`,
				'---',
				'- [ ] Write blog post',
				`      [clock::${yesterday.date}T22:40:00--${yesterday.date}T23:10:00]`,
				'',
			].join('\n')
		)
	})

	it('ticks a clock left running in a past note once it is stopped at a time of day', async function () {
		const yesterday = dayNote(-1)
		const note = [
			'---',
			`day_end: ${yesterday.date}T23:15:00`,
			'---',
			'- [ ] Write blog post',
			`      [clock::${yesterday.date}T22:40:00]`,
			'',
		].join('\n')
		await obsidianPage.write(yesterday.path, note)
		await obsidianPage.write(dayNote(0).path, '')
		await obsidianPage.openFile(yesterday.path)
		await openTrackerTab()
		await expect(browser.$('h2=Still running')).toBeDisplayed()

		// Dismissing the prompt leaves the task unticked.
		const checkbox = browser.$(
			'input[aria-label="Done: stop Write blog post at… and tick it"]'
		)
		await checkbox.click()
		const dismissed = await modalTitled('When does "Write blog post" stop?')
		await dismissed.$('button=Cancel').click()
		assert.strictEqual(await checkbox.isSelected(), false)

		await checkbox.click()
		const modal = await modalTitled('When does "Write blog post" stop?')
		// It opens on the end of day, after the 22:40 start.
		await expect(timeField(modal)).toHaveValue('23:15')
		await modal.$('button=Done').click()
		await expect(
			noticeWith('Finished "Write blog post" (35m / 35m yesterday) at 23:15')
		).toBeDisplayed()
		// The note has its end of day, so nothing more is asked.
		assert.strictEqual(
			await obsidianPage.read(yesterday.path),
			[
				'---',
				`day_end: ${yesterday.date}T23:15:00`,
				'---',
				'- [x] Write blog post',
				`      [clock::${yesterday.date}T22:40:00--${yesterday.date}T23:15:00]`,
				'',
			].join('\n')
		)
		await expect(
			browser.$('input[aria-label="Mark Write blog post not done"]')
		).toBeSelected()
	})

	it('gives the start and end of day the date and time property type', async function () {
		// Obsidian's property type registry is private API (see
		// src/app/kit/propertyTypes.ts); read it the way the plugin does.
		const types = await browser.executeObsidian(({ app }) => {
			const manager = Reflect.get(app, 'metadataTypeManager') as {
				getAssignedWidget(name: string): string | null
			}
			return ['day_start', 'day_end'].map((name) =>
				manager.getAssignedWidget(name)
			)
		})
		assert.deepStrictEqual(types, ['datetime', 'datetime'])
	})

	it("keeps yesterday's note past midnight while its day goes on, until its end of day", async function () {
		const yesterday = dayNote(-1)
		await obsidianPage.write(
			yesterday.path,
			[
				'- [ ] Write blog post',
				`      [clock::${yesterday.date}T22:40:00--${yesterday.date}T23:30:00]`,
				'',
			].join('\n')
		)
		await obsidianPage.openFile(SCRATCH)
		await openTrackerTab()

		// No note for today yet and yesterday's has a clock but no end of
		// day: the view stays there rather than moving to today.
		const strip = browser.$('[role="status"]*=You\'re viewing')
		await expect(strip).toHaveText(
			expect.stringContaining("You're viewing yesterday")
		)
		await expect(
			browser.$('input[aria-label="Mark Write blog post done"]')
		).toBeDisplayed()

		// Its end of day closes it: today's takes over.
		const content = await obsidianPage.read(yesterday.path)
		await obsidianPage.write(
			yesterday.path,
			`---\nday_end: ${yesterday.date}T23:45:00\n---\n${content}`
		)
		await expect(browser.$('p=Nothing tracked yet')).toBeDisplayed()
		assert.strictEqual(await noteExists(dayNote(0).path), false)
	})

	it('says when the note shown is not today and goes back to today', async function () {
		const today = dayNote(0)
		await obsidianPage.write(today.path, '- [ ] Plan the week\n')
		await obsidianPage.openFile(LATEST_FIXTURE)
		await openTrackerTab()

		const strip = browser.$('[role="status"]*=You\'re viewing')
		await expect(strip).toHaveText(
			expect.stringContaining("You're viewing August 3, 2026")
		)
		// Every tab says so, not only the tracker.
		await selectDailyViewTab('Timeline')
		await expect(strip).toHaveText(
			expect.stringContaining("You're viewing August 3, 2026")
		)
		await strip.$('button=Back to today').click()

		await expect(browser.$(`span=${headerDate(today.date)}`)).toBeDisplayed()
		assert.strictEqual(
			await obsidianPage.read(today.path),
			'- [ ] Plan the week\n'
		)
	})

	it("creates today's note from the daily notes template", async function () {
		const today = dayNote(0)
		await obsidianPage.write('Templates/Daily.md', '# {{title}}\n\n## Tasks\n')
		await setDailyNotesTemplate('Templates/Daily')
		try {
			await obsidianPage.openFile(LATEST_FIXTURE)
			await openTrackerTab()

			const strip = browser.$('[role="status"]*=You\'re viewing')
			await expect(strip).toHaveText(
				expect.stringContaining("You're viewing August 3, 2026")
			)
			await strip.$("button=Create today's note").click()

			await expect(browser.$(`span=${headerDate(today.date)}`)).toBeDisplayed()
			assert.strictEqual(
				await obsidianPage.read(today.path),
				`# ${today.date}\n\n## Tasks\n`
			)
		} finally {
			await setDailyNotesTemplate('')
		}
	})

	it('shows the past note Obsidian reopens at startup', async function () {
		await obsidianPage.openFile(LATEST_FIXTURE)
		await openTrackerTab()
		await expect(browser.$('span=08-03')).toBeDisplayed()
		await browser.executeObsidian(({ app }) =>
			app.workspace.requestSaveLayout.run()
		)

		await relaunchObsidian()

		await expect(browser.$('span=08-03')).toBeDisplayed()
	})

	it("pages through the notes and back to today's with the commands", async function () {
		const today = dayNote(0)
		const command = (id: string) =>
			browser.executeObsidianCommand(`obsidian-task-time-tracker:${id}`)
		const header = (date: string) => browser.$(`span=${headerDate(date)}`)
		await obsidianPage.openFile('2026-08-02.md')
		await openTrackerTab()
		await expect(header('2026-08-02')).toBeDisplayed()

		await command('open-previous-note')
		await expect(header('2026-08-01')).toBeDisplayed()
		await command('open-previous-note')
		await expect(noticeWith('There is no earlier note.')).toBeDisplayed()
		await expect(header('2026-08-01')).toBeDisplayed()

		// Next skips nothing missing in between: 08-02, then 08-03, the latest.
		await command('open-next-note')
		await expect(header('2026-08-02')).toBeDisplayed()
		await command('open-next-note')
		await expect(header('2026-08-03')).toBeDisplayed()
		await command('open-next-note')
		await expect(noticeWith('There is no later note.')).toBeDisplayed()

		assert.strictEqual(await noteExists(today.path), false)
		await command('open-today-note')
		await expect(header(today.date)).toBeDisplayed()
		assert.strictEqual(await noteExists(today.path), true)
		assert.strictEqual(
			await browser.executeObsidian(
				({ app }) => app.workspace.getActiveFile()?.path
			),
			today.path
		)
	})
})
