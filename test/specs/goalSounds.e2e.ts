import assert from 'node:assert'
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
})
