import assert from 'node:assert'
import process from 'node:process'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView, selectDailyViewTab } from './support/dailyView'
import { dayNote } from './support/days'
import { noticeWith } from './support/notices'
import { resetVault } from './support/vault'

/**
 * Undo and redo walk one history of the plugin's writes, from the daily
 * view's buttons, ⌘Z / ⌘⇧Z in the view and the commands, each reverting
 * only the lines its action changed. The history lives in memory across
 * tests, so each test only undoes what it did itself.
 */

const today = dayNote(0)
/**
 * Press ⌘Z (Ctrl+Z off macOS) on the focused element, with ⇧ for redo.
 * Dispatched in the page: WebDriver sends the key at the Z position of a
 * QWERTY keyboard, which another layout reads as another letter (an AZERTY
 * Mac gets ⌘W, closing the tab).
 */
async function pressUndoKeys(shift = false) {
	const mac = process.platform === 'darwin'
	await browser.execute(
		(mac, shift) => {
			const target = document.activeElement ?? document.body
			target.dispatchEvent(
				new KeyboardEvent('keydown', {
					key: shift ? 'Z' : 'z',
					code: 'KeyZ',
					metaKey: mac,
					ctrlKey: !mac,
					shiftKey: shift,
					bubbles: true,
					cancelable: true,
				})
			)
		},
		mac,
		shift
	)
}

async function writeToday(lines: string[]): Promise<string> {
	const content = `${lines.join('\n')}\n`
	await obsidianPage.write(today.path, content)
	return content
}

async function waitForChange(before: string): Promise<string> {
	await browser.waitUntil(
		async () => (await obsidianPage.read(today.path)) !== before,
		{ timeoutMsg: `${today.path} was not rewritten` }
	)
	return obsidianPage.read(today.path)
}

/** Wait until the note reads `expected`, then assert it through node:assert. */
async function expectNote(expected: string) {
	await browser.waitUntil(
		async () => (await obsidianPage.read(today.path)) === expected,
		{ timeoutMsg: `${today.path} did not come back as expected` }
	)
	assert.strictEqual(await obsidianPage.read(today.path), expected)
}

const button = (label: string) => browser.$(`button[aria-label="${label}"]`)
const undoButton = () => browser.$('button[aria-label^="Undo"]')
const redoButton = () => browser.$('button[aria-label^="Redo"]')

/** Pressed through the DOM: a notice of an earlier step can cover the view. */
async function press(element: ReturnType<typeof button>) {
	await browser.execute((el) => el.click(), await element.getElement())
}

const NOTE = [
	'---',
	`day_start: ${today.date}T00:00:00`,
	'---',
	'- [ ] Chores',
	'- [ ] Email',
	'- [ ] Run',
	'      [goal::distance 8/12 km]',
]

describe('undo and redo', function () {
	beforeEach(async function () {
		await resetVault()
	})

	it('walks back and forth through the history from the buttons, keys and commands', async function () {
		const original = await writeToday(NOTE)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		await press(button('Start Chores'))
		const started = await waitForChange(original)
		await expect(undoButton()).toHaveAttribute(
			'aria-label',
			expect.stringMatching(/^Undo: started "Chores" at \d\d:\d\d$/)
		)

		await press(button('Switch to Email'))
		const switched = await waitForChange(started)
		await expect(undoButton()).toHaveAttribute(
			'aria-label',
			expect.stringMatching(
				/^Undo: stopped "Chores" .* at \d\d:\d\d, started "Email" at \d\d:\d\d$/
			)
		)

		// Two quick steps on the same goal are one entry.
		await selectDailyViewTab('Goals')
		const increase = button('Increase Run · distance')
		await press(increase)
		const stepped = await waitForChange(switched)
		await press(increase)
		const steppedTwice = await waitForChange(stepped)
		assert.ok(steppedTwice.includes('[goal::distance 10/12 km]'))
		await expect(undoButton()).toHaveAttribute(
			'aria-label',
			'Undo: recorded "Run" · distance 10/12 km'
		)

		// The button undoes both steps at once, the redo button wakes up.
		await press(undoButton())
		await expectNote(switched)
		await expect(noticeWith('Undid: recorded "Run"')).toBeDisplayed()
		await expect(redoButton()).toBeEnabled()

		// ⌘Z in the view, once the focus is in it (a real click).
		await browser.$('button[role="tab"]=Tracker').click()
		await expect(button('Stop Email')).toBeDisplayed()
		await pressUndoKeys()
		await expectNote(started)
		await expect(button('Stop Chores')).toBeDisplayed()

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:undo-tracking-change'
		)
		await expectNote(original)
		await expect(button('Start Chores')).toBeDisplayed()

		// Redo from the button, then ⌘⇧Z: the starts come back.
		await expect(noticeWith('Undid: started "Chores"')).toBeDisplayed()
		await press(redoButton())
		await expectNote(started)
		await expect(button('Stop Chores')).toBeDisplayed()
		await browser.$('button[role="tab"]=Tracker').click()
		await pressUndoKeys(true)
		await expectNote(switched)
		await expect(button('Stop Email')).toBeDisplayed()

		// A new action drops what was left to redo (the goal steps).
		await expect(redoButton()).toBeEnabled()
		await press(button('Stop Email'))
		await waitForChange(switched)
		await expect(redoButton()).toBeDisabled()
	})

	it('takes the undo keys after any action in the view, wherever it left the focus', async function () {
		await obsidianPage.write(dayNote(-1).path, '- [ ] Old\n')
		const original = await writeToday(NOTE)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		// Starting moves the row to another list, with the button pressed.
		await button('Start Chores').click()
		const started = await waitForChange(original)
		await expect(button('Stop Chores')).toBeDisplayed()
		await pressUndoKeys()
		await expectNote(original)
		await expect(button('Start Chores')).toBeDisplayed()
		await pressUndoKeys(true)
		await expectNote(started)
		await expect(button('Stop Chores')).toBeDisplayed()
		await pressUndoKeys()
		await expectNote(original)

		// Ticking moves the row too; unlike a text field, a checkbox that
		// keeps the focus has no undo of its own.
		const checkbox = browser.$('input[aria-label="Mark Email done"]')
		await checkbox.click()
		const ticked = await waitForChange(original)
		assert.ok(ticked.includes('- [x] Email'))
		await pressUndoKeys()
		await expectNote(original)
		await expect(checkbox).toBeDisplayed()
		await browser.execute((el) => el.focus(), await checkbox.getElement())
		await expect(checkbox).toBeFocused()
		await pressUndoKeys(true)
		await expectNote(ticked)
		await pressUndoKeys()
		await expectNote(original)

		// Enter in a goal's field takes the focus out of it.
		await selectDailyViewTab('Goals')
		const result = browser.$('input[aria-label="Result of Run · distance"]')
		await result.click()
		await expect(result).toBeFocused()
		// The focus selected the value. Not setValue, which blurs the field
		// once it is cleared, writing that as an edit of its own.
		await browser.keys(['9', 'Enter'])
		const recorded = await waitForChange(original)
		assert.ok(recorded.includes('[goal::distance 9/12 km]'))
		await pressUndoKeys()
		await expectNote(original)
		await expect(result).toHaveValue('8')

		// A click on plain text of the view, coming from the editor.
		const editor = browser.$('.mod-root .cm-content')
		await editor.click()
		await expect(editor).toBeFocused()
		await browser.$('[role="tabpanel"]').$('.//*[text()="Tags"]').click()
		await pressUndoKeys(true)
		await expectNote(recorded)

		// Paging to another note opens it, and leaves the keys to the view.
		await press(button('Previous note'))
		await expect(browser.$('[role="status"]')).toHaveText(
			expect.stringContaining('yesterday')
		)
		await pressUndoKeys()
		await expectNote(original)
	})

	it('leaves the undo keys to the editor and to text fields', async function () {
		const original = await writeToday(NOTE)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		await button('Start Chores').click()
		await waitForChange(original)
		const started = /^Undo: started "Chores" at \d\d:\d\d$/
		await expect(undoButton()).toHaveAttribute(
			'aria-label',
			expect.stringMatching(started)
		)

		await selectDailyViewTab('Goals')
		const result = browser.$('input[aria-label="Result of Run · distance"]')
		const editor = browser.$('.mod-root .cm-content')
		for (const field of [result, editor]) {
			await field.click()
			await expect(field).toBeFocused()
			await pressUndoKeys()
			// Long enough for an undo of the history to have shown.
			await browser.pause(500)
			await expect(undoButton()).toHaveAttribute(
				'aria-label',
				expect.stringMatching(started)
			)
		}
	})

	it('drops an action whose lines were edited since, then undoes the one before', async function () {
		const original = await writeToday(NOTE)
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')

		await press(button('Increase Run · distance'))
		const stepped = await waitForChange(original)

		await selectDailyViewTab('Tracker')
		await press(button('Start Chores'))
		const started = await waitForChange(stepped)

		// The clock line the start wrote is edited by hand.
		const edited = started.replace(
			/\[clock::(\S+)T\d\d:\d\d:\d\d\]/,
			'[clock::$1T00:05:00]'
		)
		assert.notStrictEqual(edited, started)
		await obsidianPage.write(today.path, edited)
		await expect(button('Stop Chores')).toBeDisplayed()

		await press(undoButton())
		await expect(noticeWith('t undo: started "Chores"')).toBeDisplayed()
		assert.strictEqual(await obsidianPage.read(today.path), edited)
		await expect(undoButton()).toHaveAttribute(
			'aria-label',
			'Undo: recorded "Run" · distance 9/12 km'
		)

		// The goal step below it still applies; the hand-edited clock stays.
		await press(undoButton())
		await expectNote(edited.replace('distance 9/12 km', 'distance 8/12 km'))
	})
})
