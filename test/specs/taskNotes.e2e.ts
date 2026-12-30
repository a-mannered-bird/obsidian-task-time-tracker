import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { hoverForTooltip } from './support/tooltip'
import { resetVault } from './support/vault'

/**
 * A task's note for the day, written from the Tracker tab: the row menu,
 * the row's note icon, the notice of a finished task, the question on
 * ticking, a merge and End day, each asserting the exact markdown.
 */

const today = dayNote(0)

async function writeToday(lines: string[]): Promise<string> {
	const content = `${lines.join('\n')}\n`
	await obsidianPage.write(today.path, content)
	return content
}

async function openTracker() {
	await obsidianPage.openFile(today.path)
	await openDailyView('Tracker')
}

async function waitForChange(before: string, path = today.path) {
	await browser.waitUntil(
		async () => (await obsidianPage.read(path)) !== before,
		{ timeout: 10000, timeoutMsg: `${path} was not rewritten` }
	)
	return obsidianPage.read(path)
}

const button = (label: string) => browser.$(`button[aria-label="${label}"]`)

async function topModal() {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]?.$('.modal')
}

/** The top modal once it is the one titled so. */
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

async function chooseFromRowMenu(taskName: string, choice: string) {
	// Pressed through the DOM: a notice of an earlier step can cover the row.
	const more = await button(`More actions for ${taskName}`).getElement()
	await browser.execute((el) => el.click(), more)
	const item = browser.$('.menu').$(`.menu-item-title=${choice}`)
	await expect(item).toBeDisplayed()
	await item.click()
}

async function closeModals() {
	for (let i = 0; i < 4; i++) {
		const open = await browser.$$('.modal-container').getElements()
		if (open.length === 0) break
		await browser.keys('Escape')
		await browser.pause(100)
	}
}

async function setNoteAsking(names: string[]) {
	await browser.executeObsidian(async ({ plugins }, names) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.noteAskingTasks = names
		await plugin.saveSettings()
	}, names)
}

describe('task notes', function () {
	beforeEach(async function () {
		await closeModals()
		await resetVault()
	})

	it('adds a note with a link from the row menu, then edits and deletes it', async function () {
		await obsidianPage.write('Race plan.md', '# Race plan\n')
		let content = await writeToday([
			'- [ ] Run #sport',
			'      clock: 08:00 - 08:55',
		])
		await openTracker()

		await chooseFromRowMenu('Run', 'Add note')
		let modal = await modalTitled('Note on Run')
		const field = modal.$('textarea')
		await expect(field).toBeFocused()
		await expect(field).toHaveValue('')
		await browser.keys([...'Good session'])
		await browser.keys('Enter')
		const height = (await modal.getSize()).height
		await browser.keys([...'see [[Race'])
		const links = browser.$('[role="listbox"][aria-label="Notes to link"]')
		const option = links.$('[role="option"][aria-selected="true"]')
		await expect(option).toHaveText('Race plan')
		// The list floats over the modal rather than growing it.
		assert.strictEqual((await modal.getSize()).height, height)

		// Escape closes the list only, until the next key.
		await browser.keys('Escape')
		await expect(modal.$('.modal-title')).toHaveText('Note on Run')
		assert.strictEqual(await links.isDisplayed(), false)
		await browser.keys(' ')
		await expect(option).toHaveText('Race plan')
		await option.click()
		await expect(field).toHaveValue('Good session\nsee [[Race plan]]')
		assert.strictEqual(await links.isDisplayed(), false)
		await modal.$('button=Save').click()

		content = await waitForChange(content)
		assert.strictEqual(
			content,
			[
				'- [ ] Run #sport',
				'      note: Good session',
				'      note: see [[Race plan]]',
				'      clock: 08:00 - 08:55',
				'',
			].join('\n')
		)

		// The row now shows the note's icon: its tooltip reads the note, its
		// click opens it again.
		const noteButton = button('Edit note on Run')
		await expect(noteButton).toBeDisplayed()
		await hoverForTooltip(noteButton)
		const tooltip = browser.$('.tooltip')
		await expect(tooltip).toHaveText(
			'Edit note on Run\nGood session\nsee [[Race plan]]'
		)
		await expect(tooltip.$('.task-time-tracker-tooltip-accent')).toHaveText(
			'Edit note on Run'
		)
		await expect(
			tooltip.$('div:nth-child(2) > .task-time-tracker-tooltip-italic')
		).toHaveText('Good session')
		await noteButton.click()
		modal = await modalTitled('Note on Run')
		await expect(modal.$('textarea')).toHaveValue(
			'Good session\nsee [[Race plan]]'
		)
		await modal.$('button=Delete').click()

		content = await waitForChange(content)
		assert.strictEqual(
			content,
			['- [ ] Run #sport', '      clock: 08:00 - 08:55', ''].join('\n')
		)
		await browser.waitUntil(
			async () => !(await button('Edit note on Run').isExisting()),
			{ timeoutMsg: 'the note icon stayed' }
		)
		assert.strictEqual(await button('Edit note on Run').isExisting(), false)
	})

	it("completes a line from the task's other notes", async function () {
		await obsidianPage.write(
			dayNote(-2).path,
			'- [x] Run\n      note: Good pace, no pain\n'
		)
		await obsidianPage.write(
			dayNote(-1).path,
			[
				'- [x] Run',
				'      note: Good session',
				'- [x] Read',
				'      note: Good book',
				'',
			].join('\n')
		)
		const content = await writeToday(['- [ ] Run'])
		await openTracker()

		await chooseFromRowMenu('Run', 'Add note')
		const modal = await modalTitled('Note on Run')
		const field = modal.$('textarea')
		await expect(field).toBeFocused()
		const list = browser.$(
			'[role="listbox"][aria-label="Lines of other notes"]'
		)
		// The notes are read in the background: typed again until they are.
		await browser.waitUntil(
			async () => {
				await field.setValue('')
				await browser.keys([...'goo'])
				return list.isDisplayed()
			},
			{ timeoutMsg: 'no line was offered' }
		)
		// The latest note's line first, the other task's left out.
		await expect(list).toHaveChildren(2)
		const option = (n: number) => list.$(`[role="option"]:nth-child(${n})`)
		await expect(option(1)).toHaveText('Good session')
		await expect(option(2)).toHaveText('Good pace, no pain')
		const match = option(1).$('span')
		await expect(match).toHaveText('Goo')
		const matchWeight = await match.getCSSProperty('font-weight')
		const rowWeight = await option(1).getCSSProperty('font-weight')
		assert.ok(Number(matchWeight.value) > Number(rowWeight.value))

		// None is chosen yet, so Enter breaks the line.
		await browser.keys('Enter')
		await expect(field).toHaveValue('goo\n', { trim: false })
		assert.strictEqual(await list.isDisplayed(), false)

		await browser.keys([...'goo'])
		await expect(option(1)).toHaveAttribute('aria-selected', 'false')
		await browser.keys('ArrowDown')
		await expect(option(1)).toHaveAttribute('aria-selected', 'true')
		await browser.keys('ArrowDown')
		await expect(option(2)).toHaveAttribute('aria-selected', 'true')
		await browser.keys('Enter')
		await expect(field).toHaveValue('goo\nGood pace, no pain')
		assert.strictEqual(await list.isDisplayed(), false)

		// Tab takes the first one; the line already in the note is left out.
		await browser.keys('Enter')
		await browser.keys([...'good'])
		await expect(list).toHaveChildren(1)
		await browser.keys('Tab')
		await expect(field).toHaveValue('goo\nGood pace, no pain\nGood session')
		await modal.$('button=Save').click()

		assert.strictEqual(
			await waitForChange(content),
			[
				'- [ ] Run',
				'      note: goo',
				'      note: Good pace, no pain',
				'      note: Good session',
				'',
			].join('\n')
		)
	})

	it('offers Add note on the notice of a finished task', async function () {
		await obsidianPage.write('Race plan.md', '# Race plan\n')
		let content = await writeToday([
			'---',
			`day_start: ${today.date}T07:00:00`,
			'---',
			'- [ ] Run',
			'      clock: 07:30 - now',
		])
		await openTracker()
		// Out of sight, the Tracker tab leaves telling it to the notice.
		await openDailyView('Goals')

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:toggle-tick-task'
		)
		await expect(browser.$('.prompt')).toBeDisplayed()
		await browser.keys([...'Run'])
		await expect(
			browser.$('.prompt .suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Run'))
		await browser.keys('Enter')
		content = await waitForChange(content)
		const notice = noticeWith('Finished')
		await clickNoticeButton(notice, 'Add note')

		const modal = await modalTitled('Note on Run')
		await browser.keys([...'Short one, [[Race'])
		const option = browser
			.$('[role="listbox"][aria-label="Notes to link"]')
			.$('[role="option"][aria-selected="true"]')
		await expect(option).toHaveText('Race plan')
		await browser.keys('Enter')
		await expect(modal.$('textarea')).toHaveValue('Short one, [[Race plan]]')
		await modal.$('button=Save').click()

		content = await waitForChange(content)
		const [task, note, clock] = content.split('\n').slice(3, 6)
		assert.deepStrictEqual(
			[task, note],
			['- [x] Run', '      note: Short one, [[Race plan]]']
		)
		// Stopped now: its end is the time of the click.
		assert.match(clock!, /^ {6}clock: \d\d:\d\d - \d\d:\d\d$/)
	})

	it('asks for the note on ticking a task set to always ask, before its goal results', async function () {
		let content = await writeToday([
			'---',
			`day_start: ${today.date}T07:00:00`,
			'---',
			'- [ ] Run',
			'      goal: distance /10 km',
			'      clock: 07:30 - now',
		])
		await openTracker()

		// Turned on from the note's window, then left without a note.
		await chooseFromRowMenu('Run', 'Add note')
		let modal = await modalTitled('Note on Run')
		const always = modal.$('.setting-item').$('.checkbox-container')
		await expect(always).toHaveElementClass('checkbox-container')
		await always.click()
		await expect(always).toHaveElementClass('is-enabled')
		await modal.$('button=Cancel').click()
		assert.deepStrictEqual(
			await browser.executeObsidian(
				({ plugins }) =>
					plugins.obsidianTaskTimeTracker.settings.noteAskingTasks
			),
			['Run']
		)

		await browser.$('input[aria-label="Done: stop and tick Run"]').click()
		modal = await modalTitled('Note on Run')
		await browser.keys([...'Asked for'])
		await expect(modal.$('textarea')).toHaveValue('Asked for')
		await modal.$('button=Save').click()

		await browser.waitUntil(
			async () => (await obsidianPage.read(today.path)).includes(' note:'),
			{ timeoutMsg: 'the note was not written' }
		)

		// The goal's result is asked only once the note is saved.
		const result = await modalTitled('Run · distance')
		await expect(result.$('input')).toBeFocused()
		await browser.keys([...'10', 'Enter'])
		await browser.waitUntil(
			async () =>
				(await obsidianPage.read(today.path)).includes('distance 10/10 km'),
			{ timeoutMsg: 'the result was not written' }
		)
		content = await obsidianPage.read(today.path)
		assert.deepStrictEqual(content.split('\n').slice(3, 6), [
			'- [x] Run',
			'      goal: distance 10/10 km',
			'      note: Asked for',
		])
		await setNoteAsking([])
	})

	it('joins the notes of merged tasks', async function () {
		const path = '2026-08-03.md'
		const before = [
			'- [ ] Task A #project',
			'      note: Slow start',
			'      clock: 09:00 - 09:30',
			'- [ ] Task B #project',
			'      note: Fixed the bug',
			'      clock: 09:15 - 09:45',
			'- [ ] Email',
			'',
		].join('\n')
		await obsidianPage.write(path, before)

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:manage-tasks'
		)
		const manager = browser.$('.task-time-tracker-manager-modal')
		await expect(manager.$('table')).toBeDisplayed()
		await browser.$('input[aria-label="Select Task A"]').click()
		await browser.$('input[aria-label="Select Task B"]').click()
		await expect(manager).toHaveText(expect.stringContaining('2 selected'))
		await manager.$('button=Merge…').click()
		const confirm = await modalTitled('Merge 2 tasks')
		await confirm.$('select').selectByVisibleText('Task A')
		await confirm.$('input[type="text"]').setValue('Task A')
		const merge = confirm.$('button=Merge')
		await expect(merge).toBeEnabled()
		await merge.click()

		// Task A's note first, Task B's after it, the clocks joined.
		assert.strictEqual(
			await waitForChange(before, path),
			[
				'- [ ] Task A #project',
				'      note: Slow start',
				'      note: Fixed the bug',
				'      clock: 09:00 - 09:45',
				'- [ ] Email',
				'',
			].join('\n')
		)
	})

	it('keeps an unclocked task with a note at the end of the day', async function () {
		const content = await writeToday([
			'---',
			`day_start: ${today.date}T07:00:00`,
			'---',
			'- [ ] Write',
			'      clock: 08:00 - 09:00',
			'- [ ] Physio',
			'      note: Cancelled, knee pain',
			'- [ ] Call the bank',
		])
		await openTracker()

		await browser.$('button=End day').click()
		const setEnd = await modalTitled('When does the tracking period end?')
		await setEnd.$('button=OK').click()
		const confirm = await modalTitled('End day')
		// Only the task without a clock or a note is listed for deletion.
		await expect(confirm.$('li=Call the bank')).toBeDisplayed()
		await expect(confirm.$('ul')).toHaveChildren(1)
		await confirm.$('button=End day').click()

		const after = await waitForChange(content)
		assert.deepStrictEqual(
			after.split('\n').filter((line) => !line.startsWith('day_')),
			[
				'---',
				'---',
				'- [x] Write',
				'      clock: 08:00 - 09:00',
				'- [ ] Physio',
				'      note: Cancelled, knee pain',
				'',
			]
		)
	})
})
