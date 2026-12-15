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
			`      [clock::${today.date}T08:00:00--${today.date}T08:55:00]`,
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
				'      [note::Good session<br>see [[Race plan]]]',
				`      [clock::${today.date}T08:00:00--${today.date}T08:55:00]`,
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
			[
				'- [ ] Run #sport',
				`      [clock::${today.date}T08:00:00--${today.date}T08:55:00]`,
				'',
			].join('\n')
		)
		await browser.waitUntil(
			async () => !(await button('Edit note on Run').isExisting()),
			{ timeoutMsg: 'the note icon stayed' }
		)
		assert.strictEqual(await button('Edit note on Run').isExisting(), false)
	})

	it('offers Add note on the notice of a finished task', async function () {
		await obsidianPage.write('Race plan.md', '# Race plan\n')
		let content = await writeToday([
			'---',
			`day_start: ${today.date}T07:00:00`,
			'---',
			'- [ ] Run',
			`      [clock::${today.date}T07:30:00]`,
		])
		await openTracker()

		const done = browser.$('input[aria-label="Done: stop and tick Run"]')
		await expect(done).toBeDisplayed()
		await done.click()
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
			['- [x] Run', '      [note::Short one, [[Race plan]]]']
		)
		// Stopped now: its end is the time of the click.
		assert.match(clock!, /^ {6}\[clock::\S+--\S+\]$/)
	})

	it('asks for the note on ticking a task set to always ask', async function () {
		let content = await writeToday([
			'---',
			`day_start: ${today.date}T07:00:00`,
			'---',
			'- [ ] Run',
			`      [clock::${today.date}T07:30:00]`,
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
			async () => (await obsidianPage.read(today.path)).includes('[note::'),
			{ timeoutMsg: 'the note was not written' }
		)
		content = await obsidianPage.read(today.path)
		assert.deepStrictEqual(content.split('\n').slice(3, 5), [
			'- [x] Run',
			'      [note::Asked for]',
		])
		await setNoteAsking([])
	})

	it('joins the notes of merged tasks', async function () {
		const path = '2026-08-03.md'
		const before = [
			'- [ ] Task A #project',
			'      [note::Slow start]',
			'      [clock::2026-08-03T09:00:00--2026-08-03T09:30:00]',
			'- [ ] Task B #project',
			'      [note::Fixed the bug]',
			'      [clock::2026-08-03T09:15:00--2026-08-03T09:45:00]',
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
				'      [note::Slow start<br>Fixed the bug]',
				'      [clock::2026-08-03T09:00:00--2026-08-03T09:45:00]',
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
			`      [clock::${today.date}T08:00:00--${today.date}T09:00:00]`,
			'- [ ] Physio',
			'      [note::Cancelled, knee pain]',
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
				`      [clock::${today.date}T08:00:00--${today.date}T09:00:00]`,
				'- [ ] Physio',
				'      [note::Cancelled, knee pain]',
				'',
			]
		)
	})
})
