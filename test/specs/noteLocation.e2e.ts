import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import type { NoteLocation } from '../../src/core/notes/noteLocation'
import { dayNote } from './support/days'
import { noticeWith } from './support/notices'
import { resetVault } from './support/vault'
import { hideObsidian } from './support/window'

/**
 * Where tracking goes: the daily notes the user keeps, or notes of the
 * plugin's own. Obsidian turns the core Daily notes plugin on in every new
 * vault, so only an existing daily note makes the plugin ask, and not
 * once the user has tracking notes already; a blocked
 * daily notes choice says so instead of writing elsewhere; the tracking
 * notes move with their folder.
 */

const FIXTURE_NOTES = ['2026-08-01.md', '2026-08-02.md', '2026-08-03.md']
const TEMPLATE = 'Templates/Tracking.md'

async function setNoteLocation(location: NoteLocation | null) {
	await browser.executeObsidian(async ({ plugins }, location) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.noteLocation = location
		await plugin.saveSettings()
		await plugin.refreshViews()
	}, location)
}

async function savedNoteLocation(): Promise<NoteLocation | null> {
	return browser.executeObsidian(
		({ plugins }) => plugins.obsidianTaskTimeTracker.settings.noteLocation
	)
}

async function setTrackingTemplate(template: string) {
	await browser.executeObsidian(async ({ plugins }, template) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.trackingNotes = {
			...plugin.settings.trackingNotes,
			template,
		}
		await plugin.saveSettings()
	}, template)
}

/** The core plugin's switch is private API (`enable` / `disable`, 1.15.1). */
async function setDailyNotesPlugin(on: boolean) {
	await browser.executeObsidian(async ({ app }, on) => {
		const plugins = Reflect.get(app, 'internalPlugins') as {
			getPluginById(id: string): {
				enable(byUser: boolean): Promise<void>
				disable(byUser: boolean): void
			}
		}
		const dailyNotes = plugins.getPluginById('daily-notes')
		if (on) await dailyNotes.enable(true)
		else dailyNotes.disable(true)
	}, on)
}

async function noteExists(path: string): Promise<boolean> {
	return browser.executeObsidian(
		({ app }, path) => app.vault.getFileByPath(path) !== null,
		path
	)
}

/** Without notes to track in, the view holds a card and no tabs. */
async function openView() {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:open-daily-view'
	)
}

const trackerTab = () => browser.$('button[role="tab"]=Tracker')

/** Plans a new task through the command, which needs a note to write to. */
async function planTask(name: string) {
	await browser.executeObsidianCommand('obsidian-task-time-tracker:plan-task')
	const planner = browser.$('.prompt')
	await expect(planner.$('input')).toHaveAttribute(
		'placeholder',
		'Which task to plan?'
	)
	await browser.keys([...name])
	await expect(planner.$('.suggestion-item.is-selected')).toHaveText(
		expect.stringContaining(`➕ Create "${name}"`)
	)
	await browser.keys('Enter')
}

/**
 * The note is created (empty or from the template) before the task line is
 * written to it, so waiting for the file alone can read it in between.
 */
async function expectNote(path: string, expected: string) {
	await browser.waitUntil(
		async () =>
			(await noteExists(path)) && (await obsidianPage.read(path)) === expected,
		{ timeoutMsg: `${path} did not read as expected` }
	)
	assert.strictEqual(await obsidianPage.read(path), expected)
}

/** The settings row whose name or description is exactly `text`. */
function settingItem(text: string): ChainablePromiseElement {
	return browser.$(
		`//div[text()="${text}"]/ancestor::div[contains(concat(" ", @class, " "), " setting-item ")][1]`
	)
}

/** Opens the plugin's settings tab and switches to its window. */
async function openSettings() {
	await browser.executeObsidian(({ app, plugins }) => {
		const setting = Reflect.get(app, 'setting') as {
			open(): void
			openTabById(id: string): void
		}
		setting.open()
		setting.openTabById(plugins.obsidianTaskTimeTracker.manifest.id)
	})
	// Obsidian 1.15 opens Settings in a window of its own.
	await browser.switchWindow(/^Settings/)
	await hideObsidian()
}

/** Back to the main window, closing the Settings window left open. */
async function closeSettings(mainWindow: string) {
	await browser.switchToWindow(mainWindow)
	await browser.executeObsidian(({ app }) => {
		const setting = Reflect.get(app, 'setting') as { close(): void }
		setting.close()
	})
	// Opened again too soon, the window found would be the one closing.
	await browser.waitUntil(
		async () => (await browser.getWindowHandles()).length === 1,
		{ timeoutMsg: 'The Settings window did not close' }
	)
}

/** The last opened modal, i.e. the one on top of the stack. */
async function topModal(): Promise<ChainablePromiseElement> {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

async function expectModal(title: string) {
	const modal = await topModal()
	await expect(modal.$('.modal-title')).toHaveText(title)
	return modal
}

describe('note location', function () {
	beforeEach(async function () {
		await resetVault()
	})

	afterEach(async function () {
		await setDailyNotesPlugin(true)
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.trackingNotes = {
				folder: 'Time tracking',
				format: 'YYYY-MM-DD',
				template: '',
			}
			plugin.settings.oldTrackingNotes = []
			await plugin.saveSettings()
		})
		await setNoteLocation('daily')
	})

	/** Planning a task creates today's tracking note, without asking. */
	async function expectSilentTrackingNotes() {
		const trackingNote = `Time tracking/${dayNote(0).date}.md`
		await setNoteLocation(null)
		await openView()
		await expect(trackerTab()).toBeDisplayed()

		await planTask('Plan the week')
		await expectNote(trackingNote, '- [ ] Plan the week\n')
		await expect(
			noticeWith(`Your tracking is saved in ${trackingNote}.`)
		).toBeDisplayed()
		// The first tracking note settled the location for good.
		assert.strictEqual(await savedNoteLocation(), 'tracker')
	}

	it('tracks into separate notes without asking in a fresh vault', async function () {
		await browser.executeObsidian(async ({ app }, paths) => {
			for (const path of paths) {
				const file = app.vault.getFileByPath(path)
				if (file) await app.fileManager.trashFile(file)
			}
		}, FIXTURE_NOTES)
		// Daily notes is on, as in every new vault, but there is no daily note.
		await expectSilentTrackingNotes()
	})

	it('keeps tracking in separate notes without asking once there are two', async function () {
		// Tracked there before, with the choice lost since (a reinstall, plugin
		// data not synced): the fixture's daily notes do not make it ask.
		await obsidianPage.write('Time tracking/2026-11-01.md', '- [ ] Write\n')
		await obsidianPage.write('Time tracking/2026-11-02.md', '- [ ] Read\n')
		await expectSilentTrackingNotes()
	})

	it('asks where tracking goes when the vault has a daily note', async function () {
		const today = dayNote(0)
		const trackingNote = `Time tracking/${today.date}.md`
		await obsidianPage.write(TEMPLATE, '# Tracking {{date}}\n')
		await setTrackingTemplate('Templates/Tracking')
		await setNoteLocation(null)

		// The fixture's three notes match the core plugin's default settings.
		await openView()
		const card = browser.$('section[aria-labelledby="note-location-title"]')
		await expect(card.$('h3')).toHaveText('Where should your tracking go?')
		await card.$('button=In separate notes').click()
		await expect(trackerTab()).toBeDisplayed()
		assert.strictEqual(await savedNoteLocation(), 'tracker')

		await planTask('Plan the week')
		await expectNote(
			trackingNote,
			`# Tracking ${today.date}\n- [ ] Plan the week\n`
		)
		assert.strictEqual(await noteExists(today.path), false)
	})

	it('blocks the daily notes choice while the core plugin is off, until switching', async function () {
		await openView()
		await expect(trackerTab()).toBeDisplayed()

		await setDailyNotesPlugin(false)
		const card = browser.$('section[aria-labelledby="note-location-title"]')
		await expect(card.$('h3')).toHaveText('Daily notes are off')

		await browser.executeObsidianCommand('obsidian-task-time-tracker:plan-task')
		await expect(
			noticeWith(
				'The Daily notes core plugin is off, so tracking has nowhere to go.'
			)
		).toBeDisplayed()

		await card.$('button=Use separate notes instead').click()
		const confirm = await expectModal('Use separate notes instead')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				"Your existing tracking stays in your daily notes and won't appear in stats or task suggestions anymore."
			)
		)
		await confirm.$('button=Switch').click()
		await expect(trackerTab()).toBeDisplayed()
		assert.strictEqual(await savedNoteLocation(), 'tracker')
	})

	it('opens the core plugins list at Daily notes from the blocked card', async function () {
		await openView()
		await expect(trackerTab()).toBeDisplayed()
		await setDailyNotesPlugin(false)
		const card = browser.$('section[aria-labelledby="note-location-title"]')
		await expect(card.$('h3')).toHaveText('Daily notes are off')

		const mainWindow = await browser.getWindowHandle()
		try {
			await card.$('button=Open core plugins').click()
			await browser.switchWindow(/^Settings/)
			await hideObsidian()
			await expect(settingItem('Daily notes')).toBeDisplayedInViewport()
		} finally {
			await closeSettings(mainWindow)
		}
	})

	it('tracks into separate notes without asking while the core plugin is off', async function () {
		const today = dayNote(0)
		const trackingNote = `Time tracking/${today.date}.md`
		await setDailyNotesPlugin(false)
		await setNoteLocation(null)

		await openView()
		await expect(trackerTab()).toBeDisplayed()
		await planTask('Plan the week')
		await expectNote(trackingNote, '- [ ] Plan the week\n')
		assert.strictEqual(await savedNoteLocation(), 'tracker')
	})

	it('moves the tracking notes with their folder, leaving a taken path alone', async function () {
		await obsidianPage.write('Time tracking/2026-11-01.md', '- [ ] Write\n')
		await obsidianPage.write('Time tracking/2026-11-02.md', '- [ ] Read\n')
		await obsidianPage.write('Tracking/2026-11-02.md', 'Already here.\n')
		await setNoteLocation('tracker')

		const mainWindow = await browser.getWindowHandle()
		try {
			await openSettings()
			const folderSetting = settingItem('Folder')
			await expect(folderSetting).toBeDisplayed()
			const folder = folderSetting.$('input')
			await expect(folder).toHaveValue('Time tracking')
			await folder.setValue('Tracking')
			await expect(folder).toHaveValue('Tracking')
			await browser.keys('Tab')

			const oldLocation = settingItem(
				'2 tracking notes use the old location: stats and task suggestions leave them out until moved.'
			)
			await expect(oldLocation).toBeDisplayed()
			await oldLocation.$('button=Move them').click()

			const preview = await expectModal('Move tracking notes')
			await expect(preview).toHaveText(
				expect.stringContaining(
					'Time tracking/2026-11-01.md → Tracking/2026-11-01.md'
				)
			)
			await expect(preview).toHaveText(
				expect.stringContaining(
					'1 tracking note will stay where it is: a note already exists at the new path.'
				)
			)
			await preview.$('button=Move').click()

			await expect(
				noticeWith(
					'Moved 1 tracking note. Left in place: Time tracking/2026-11-02.md.'
				)
			).toBeDisplayed()
		} finally {
			await closeSettings(mainWindow)
		}
		assert.strictEqual(
			await obsidianPage.read('Tracking/2026-11-01.md'),
			'- [ ] Write\n'
		)
		assert.strictEqual(await noteExists('Time tracking/2026-11-01.md'), false)
		assert.strictEqual(
			await obsidianPage.read('Time tracking/2026-11-02.md'),
			'- [ ] Read\n'
		)
		assert.strictEqual(
			await obsidianPage.read('Tracking/2026-11-02.md'),
			'Already here.\n'
		)
	})

	it('offers to move the notes again when their folder changes twice', async function () {
		await obsidianPage.write('Time tracking/2026-11-01.md', '- [ ] Write\n')
		await setNoteLocation('tracker')

		const mainWindow = await browser.getWindowHandle()
		try {
			await openSettings()
			const folder = settingItem('Folder').$('input')
			const oldLocation = settingItem(
				'1 tracking note uses the old location: stats and task suggestions leave it out until moved.'
			)
			let from = 'Time tracking'
			for (const to of ['Tracking', 'Logs']) {
				await expect(folder).toHaveValue(from)
				await folder.setValue(to)
				await expect(folder).toHaveValue(to)
				await browser.keys('Tab')

				await expect(oldLocation).toBeDisplayed()
				await oldLocation.$('button=Move them').click()
				const preview = await expectModal('Move tracking notes')
				await expect(preview).toHaveText(
					expect.stringContaining(`${from}/2026-11-01.md → ${to}/2026-11-01.md`)
				)
				await preview.$('button=Move').click()
				await oldLocation.waitForExist({ reverse: true })
				from = to
			}
		} finally {
			await closeSettings(mainWindow)
		}
		assert.strictEqual(
			await obsidianPage.read('Logs/2026-11-01.md'),
			'- [ ] Write\n'
		)
	})

	it('still offers to move the notes once the settings were closed', async function () {
		await obsidianPage.write('Time tracking/2026-11-01.md', '- [ ] Write\n')
		await setNoteLocation('tracker')

		const mainWindow = await browser.getWindowHandle()
		// Looked up anew each time: the settings reopen in another window.
		const folder = () => settingItem('Folder').$('input')
		const oldLocation = () =>
			settingItem(
				'1 tracking note uses the old location: stats and task suggestions leave it out until moved.'
			)
		try {
			await openSettings()
			await expect(folder()).toHaveValue('Time tracking')
			await folder().setValue('Tracking')
			await expect(folder()).toHaveValue('Tracking')
			await browser.keys('Tab')
			await expect(oldLocation()).toBeDisplayed()
			await closeSettings(mainWindow)

			// What a restart would read back.
			await browser.executeObsidian(({ plugins }) =>
				plugins.obsidianTaskTimeTracker.loadSettings()
			)
			await openSettings()
			await expect(folder()).toHaveValue('Tracking')
			await expect(oldLocation()).toBeDisplayed()
		} finally {
			await closeSettings(mainWindow)
		}
	})
})
