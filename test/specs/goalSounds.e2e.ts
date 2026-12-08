import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import {
	openSettings,
	resetPluginSettings,
	settingItem,
} from './support/settings'
import { hoverForTooltip } from './support/tooltip'
import { resetVault } from './support/vault'

const today = dayNote(0)

async function topModal(): Promise<ChainablePromiseElement> {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

async function expectModal(title: string) {
	const modal = await topModal()
	await expect(modal.$('.modal-title')).toHaveText(title)
	return modal
}

async function closeSettings(mainWindow: string) {
	await browser.switchToWindow(mainWindow)
	await browser.executeObsidian(({ app }) => {
		const setting = Reflect.get(app, 'setting') as { close(): void }
		setting.close()
	})
	await browser.waitUntil(
		async () => (await browser.getWindowHandles()).length === 1
	)
}

function savedGoalSounds() {
	return browser.executeObsidian(
		({ plugins }) => plugins.obsidianTaskTimeTracker.settings.goalSounds
	)
}

async function openGoalSoundPicker() {
	await browser
		.$('[role="listitem"][aria-label="Read · pages"]')
		.$('button[aria-label="Actions for Read · pages"]')
		.click()
	const item = browser.$('div=Goal sound…')
	await expect(item).toBeDisplayed()
	await item.click()
	return expectModal('Goal sound')
}

function savedSounds() {
	return browser.executeObsidian(({ plugins }) => {
		const { customSounds, typeSounds, goalSounds } =
			plugins.obsidianTaskTimeTracker.settings
		return { customSounds, typeSounds, goalSounds }
	})
}

/** A real clip, for the file to decode: the stamp, 0.65 s. */
const clip = readFileSync(
	new URL('../../src/app/goals/sounds/stamp.mp3', import.meta.url)
)

/** A 12 s tone: longer than what plays of a custom sound. */
const longClip = readFileSync(
	new URL('../fixtures/long-tone.mp3', import.meta.url)
)

async function setUpGoal() {
	await resetVault()
	await obsidianPage.write('Ding.mp3', clip)
	await obsidianPage.write('Bell.mp3', clip)
	await obsidianPage.write('Long.mp3', longClip)
	await obsidianPage.write(
		today.path,
		'- [ ] Read\n      [goal::pages 10/30]\n'
	)
	await obsidianPage.openFile(today.path)
	await openDailyView('Goals')
}

/** Picks a vault file in the file list opened by Add or Replace. */
async function pickFile(placeholder: string, name: string) {
	const files = browser.$(`.prompt input[placeholder="${placeholder}"]`)
	await expect(files).toBeDisplayed()
	await browser.keys([...name])
	const file = browser.$('.prompt').$(`span=${name}`)
	await expect(file).toBeDisplayed()
	await file.click()
}

function savedTypeSounds() {
	return browser.executeObsidian(
		({ plugins }) => plugins.obsidianTaskTimeTracker.settings.typeSounds
	)
}

describe('goal sounds', function () {
	before(async function () {
		// Sounds on for their settings to show, silent for whoever runs the specs.
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.playSounds = true
			plugin.settings.soundVolume = 0
			await plugin.saveSettings()
		})
	})

	after(async function () {
		await resetPluginSettings()
	})

	it('saves the sound picked for a type, and nothing when cancelled', async function () {
		const mainWindow = await browser.getWindowHandle()
		try {
			await openSettings()
			const reachedButton = settingItem('Goal reached').$('button')
			await expect(reachedButton).toHaveText('Chime')
			await reachedButton.click()

			const picker = await expectModal('Goal reached sound')
			// The success sounds come first for a goal reached.
			await expect(picker.$('[role="group"]')).toHaveAttribute(
				'aria-label',
				'Success'
			)
			// A recording plays to its end, 0.65 s for the stamp: a clip that
			// failed to decode would end at once.
			const started = Date.now()
			await picker.$('label=Stamp').click()
			await expect(picker.$('button[aria-label="Stop Stamp"]')).toBeDisplayed()
			await expect(picker.$('button[aria-label="Play Stamp"]')).toBeDisplayed()
			assert.ok(Date.now() - started >= 600, 'the stamp played to its end')
			await picker.$('label=Marimba').click()
			await expect(picker.$('label=Marimba').$('input')).toBeChecked()
			// Picking a sound plays it.
			await expect(
				picker.$('button[aria-label="Stop Marimba"]')
			).toBeDisplayed()
			await picker.$('button=Save').click()
			await expect(reachedButton).toHaveText('Marimba')

			const overButton = settingItem('Over the limit').$('button')
			await expect(overButton).toHaveText('Falling notes')
			await overButton.click()
			const cancelled = await expectModal('Over the limit sound')
			await cancelled.$('label=No sound').click()
			await expect(cancelled.$('label=No sound').$('input')).toBeChecked()
			await cancelled.$('button=Cancel').click()
			await expect(overButton).toHaveText('Falling notes')
		} finally {
			await closeSettings(mainWindow)
		}
		assert.deepStrictEqual(await savedTypeSounds(), {
			reached: 'marimba',
			over: 'falling-notes',
			celebration: 'fanfare',
			'almost-there': 'rising-pip',
			'limit-near': 'double-tick',
		})
	})

	it("gives a goal a sound of its own, then back to its type's", async function () {
		await resetVault()
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.typeSounds = {
				...plugin.settings.typeSounds,
				reached: 'harp',
			}
			await plugin.saveSettings()
		})
		await obsidianPage.write(
			today.path,
			'- [ ] Read\n      [goal::pages 10/30]\n'
		)
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')

		let picker = await openGoalSoundPicker()
		// A goal follows its type's sound, named as it is now, until given one.
		await expect(picker.$('label=Default (Harp)').$('input')).toBeChecked()
		await expect(picker.$('[role="group"]')).toHaveAttribute(
			'aria-label',
			'Success'
		)
		// A row far down the list stays in view once clicked, in the one
		// scrolling list of the modal.
		const sunrise = picker.$('label=Sunrise')
		await sunrise.click()
		await expect(sunrise.$('input')).toBeChecked()
		await expect(sunrise).toBeDisplayedInViewport()
		assert.ok(
			await picker.execute((modal) => modal.scrollHeight <= modal.clientHeight),
			'the modal itself does not scroll'
		)
		await picker.$('label=Coin').click()
		await expect(picker.$('label=Coin').$('input')).toBeChecked()
		await picker.$('button=Save').click()
		assert.deepStrictEqual(await savedGoalSounds(), [
			{ key: { taskName: 'Read', metric: 'pages', unit: '' }, sound: 'coin' },
		])

		picker = await openGoalSoundPicker()
		await expect(picker.$('label=Coin').$('input')).toBeChecked()
		await picker.$('label=Default (Harp)').click()
		await expect(picker.$('label=Default (Harp)').$('input')).toBeChecked()
		await picker.$('button=Save').click()
		assert.deepStrictEqual(await savedGoalSounds(), [])
	})

	it('adds a custom sound, then removes it while used', async function () {
		await setUpGoal()
		let picker = await openGoalSoundPicker()
		await picker.$('button=Add custom sound…').click()
		await pickFile('Add custom sound', 'Ding')
		// Added, selected and played: the file decodes.
		picker = await expectModal('Goal sound')
		const ding = picker.$('label=Ding')
		await expect(ding.$('input')).toBeChecked()
		await expect(picker.$('button[aria-label="Play Ding"]')).toBeDisplayed()
		// A file already listed is not offered again.
		await picker.$('button=Add custom sound…').click()
		const files = browser.$('.prompt input[placeholder="Add custom sound"]')
		await expect(files).toBeDisplayed()
		await browser.keys([...'Ding'])
		await expect(browser.$('.prompt .prompt-results')).toHaveChildren(1)
		await expect(browser.$('.prompt .suggestion-item')).toHaveText(
			'Import from this device…'
		)
		await browser.keys('Escape')
		picker = await expectModal('Goal sound')
		await picker.$('button=Save').click()
		const added = await savedSounds()
		assert.strictEqual(added.customSounds.length, 1)
		const [sound] = added.customSounds
		assert.strictEqual(sound?.path, 'Ding.mp3')
		assert.deepStrictEqual(added.goalSounds, [
			{ key: { taskName: 'Read', metric: 'pages', unit: '' }, sound: sound.id },
		])

		// A file renamed in Obsidian keeps its sound.
		await browser.executeObsidian(async ({ app }) => {
			const file = app.vault.getFileByPath('Ding.mp3')
			await app.vault.createFolder('Chimes')
			if (file) await app.fileManager.renameFile(file, 'Chimes/Ding.mp3')
		})
		await browser.waitUntil(
			async () =>
				(await savedSounds()).customSounds[0]?.path === 'Chimes/Ding.mp3'
		)

		picker = await openGoalSoundPicker()
		await picker.$('button[aria-label="Remove Ding"]').click()
		// In use, so its removal says what goes back to its default.
		const confirmation = await expectModal('Remove Ding?')
		await expect(
			confirmation.$('li=Read · pages: back to the default sound')
		).toBeDisplayed()
		await confirmation.$('button=Remove').click()
		picker = await expectModal('Goal sound')
		await expect(
			picker.$('[role="group"][aria-label="Custom"]')
		).toHaveChildren(2)
		await expect(picker.$('label=Default (Harp)').$('input')).toBeChecked()
		await picker.$('button=Cancel').click()
		// Applied at once, even though the picker was cancelled; the file stays.
		assert.deepStrictEqual(await savedSounds(), {
			customSounds: [],
			typeSounds: {
				reached: 'harp',
				over: 'falling-notes',
				celebration: 'fanfare',
				'almost-there': 'rising-pip',
				'limit-near': 'double-tick',
			},
			goalSounds: [],
		})
		assert.ok(
			await browser.executeObsidian(
				({ app }) => app.vault.getFileByPath('Chimes/Ding.mp3') !== null
			),
			'the file stays in the vault'
		)
	})

	it('plays the first 10 s of a longer file', async function () {
		await setUpGoal()
		const picker = await openGoalSoundPicker()
		await picker.$('button=Add custom sound…').click()
		await pickFile('Add custom sound', 'Long')
		await expect(picker.$('label=Long').$('input')).toBeChecked()
		await expect(picker.$('button[aria-label="Stop Long"]')).toBeDisplayed()
		await expect(picker.$('span=Plays the first 10 s')).toBeDisplayed()
		// Another sound cuts it off.
		await picker.$('button[aria-label="Play Chime"]').click()
		await expect(picker.$('button[aria-label="Play Long"]')).toBeDisplayed()
		await expect(picker.$('button[aria-label="Stop Chime"]')).toBeDisplayed()
		await picker.$('button=Cancel').click()
	})

	it('shows a missing file, and replaces it', async function () {
		await setUpGoal()
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.customSounds = [{ id: 'custom:gone', path: 'Gone.mp3' }]
			plugin.settings.typeSounds = {
				...plugin.settings.typeSounds,
				reached: 'custom:gone',
			}
			await plugin.saveSettings()
		})
		const picker = await openGoalSoundPicker()
		await expect(picker.$('label=Default (Gone)').$('input')).toBeChecked()
		const warning = picker.$('[aria-label="File not found"]')
		await hoverForTooltip(warning)
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('Not found at Gone.mp3')
		)
		// Its name opens the file list rather than choosing it.
		await picker.$('label=Gone').click()
		await pickFile('Replace Gone', 'Bell')
		await expect(picker.$('label=Bell').$('input')).toBeChecked()
		await expect(picker.$('label=Default (Bell)')).toBeDisplayed()
		await expect(picker.$('button[aria-label="Play Bell"]')).toBeDisplayed()
		await picker.$('button=Cancel').click()
		// The sound kept its id, so the type using it is mended.
		const { customSounds, typeSounds } = await savedSounds()
		assert.deepStrictEqual(customSounds, [
			{ id: 'custom:gone', path: 'Bell.mp3' },
		])
		assert.strictEqual(typeSounds.reached, 'custom:gone')
	})
})
