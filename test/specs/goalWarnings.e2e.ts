import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import {
	openSettings,
	resetPluginSettings,
	settingItem,
} from './support/settings'
import { resetVault } from './support/vault'

/**
 * A time goal warning before its limit: the default warning, 5 minutes
 * before, given at once for a clock started inside it, and its Stop clock
 * button.
 */

const today = dayNote(0)

async function waitForChange(before: string): Promise<string> {
	await browser.waitUntil(
		async () => (await obsidianPage.read(today.path)) !== before,
		{ timeoutMsg: `${today.path} was not rewritten` }
	)
	return obsidianPage.read(today.path)
}

function clockLines(content: string): string[] {
	return content.split('\n').filter((line) => line.includes('[clock::'))
}

function noticeTexts(): Promise<string[]> {
	return browser.execute(() =>
		Array.from(
			document.querySelectorAll('.notice'),
			(notice) => notice.textContent ?? ''
		)
	)
}

async function topModal(): Promise<ChainablePromiseElement> {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

async function openGoalWarnings() {
	await browser
		.$('[role="listitem"][aria-label="Social media · time"]')
		.$('button[aria-label="Actions for Social media · time"]')
		.click()
	const item = browser.$('div=Goal warnings…')
	await expect(item).toBeDisplayed()
	await item.click()
	const modal = await topModal()
	await expect(modal.$('.modal-title')).toHaveText('Goal warnings')
	return modal
}

function savedGoalWarnings() {
	return browser.executeObsidian(
		({ plugins }) => plugins.obsidianTaskTimeTracker.settings.goalWarnings
	)
}

const social = { taskName: 'Social media', metric: null, unit: '' }

describe('goal warnings', function () {
	beforeEach(async function () {
		await resetVault()
	})

	it('warns before a limit when a clock starts inside it, and stops the clock', async function () {
		let content = '- [ ] Social media\n'
		content += '      [goal::<30m]\n'
		content += `      [clock::${today.date}T07:00:00--${today.date}T07:27:00]\n`
		await obsidianPage.write(today.path, content)
		await obsidianPage.openFile(today.path)

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:toggle-task'
		)
		const picker = browser.$('.prompt')
		await expect(picker).toBeDisplayed()
		await browser.keys([...'Social media'])
		await expect(
			picker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Social media'))
		await browser.keys('Enter')
		content = await waitForChange(content)
		assert.match(
			clockLines(content)[1] ?? '',
			new RegExp(`^ {6}\\[clock::${today.date}T\\d\\d:\\d\\d:\\d\\d\\]$`)
		)

		// 27 of the 30 minutes used: inside the default warning, 5m before.
		const warning = noticeWith('3m left:')
		await expect(warning).toBeDisplayed()
		await expect(warning).toHaveText(
			expect.stringContaining('27m of at most 30m.')
		)

		await clickNoticeButton(warning, 'Stop clock')
		content = await waitForChange(content)
		const time = `${today.date}T\\d\\d:\\d\\d:\\d\\d`
		assert.deepStrictEqual(clockLines(content).length, 2)
		assert.strictEqual(
			clockLines(content)[0],
			`      [clock::${today.date}T07:00:00--${today.date}T07:27:00]`
		)
		assert.match(
			clockLines(content)[1] ?? '',
			new RegExp(`^ {6}\\[clock::${time}--${time}\\]$`)
		)
		await expect(noticeWith('Stopped')).toBeDisplayed()
		const texts = await noticeTexts()
		assert.deepStrictEqual(
			texts.filter((text) => text.includes('left:')),
			[]
		)
	})

	it("gives a goal warnings of its own, none, then its kind's again", async function () {
		await obsidianPage.write(
			today.path,
			'- [ ] Social media\n      [goal::<30m]\n'
		)
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')

		let modal = await openGoalWarnings()
		const mode = () => modal.$('select[aria-label="Warnings"]')
		const sound = () => modal.$('button*=Double tick')
		// The goal follows its kind's warnings, named as they are now.
		await expect(mode()).toHaveValue('default')
		await expect(mode().$('option[value="default"]')).toHaveText(
			'Default (5m before)'
		)
		await expect(sound()).toHaveText('Default (Double tick)')

		await mode().selectByVisibleText('Custom')
		await expect(mode()).toHaveValue('custom')
		// Custom starts from the kind's warnings.
		await expect(modal.$('input[aria-label="Warning 1"]')).toHaveValue('5')
		await modal.$('button=Add warning').click()
		const second = modal.$('input[aria-label="Warning 2"]')
		await expect(second).toHaveValue('5')
		const unit = modal.$('select[aria-label="Unit of warning 2"]')
		await unit.selectByVisibleText('% of target')
		await expect(unit).toHaveValue('percent')
		// Typed over, as setValue clears the field first, a change of its own.
		await second.doubleClick()
		await browser.keys([...'80', 'Tab'])
		await expect(second).toHaveValue('80')
		// The rows sit among the modal's settings, not in a box of their own
		// whose first and last child Obsidian would strip of their padding.
		const padding = await browser.execute(() => {
			const row = (label: string) =>
				document
					.querySelector(`input[aria-label="${label}"]`)
					?.closest('.setting-item')
			const first = row('Warning 1')
			const last = row('Warning 2')
			return {
				top: first ? getComputedStyle(first).paddingTop : '',
				bottom: last ? getComputedStyle(last).paddingBottom : '',
			}
		})
		assert.ok(parseFloat(padding.top) > 0, `top padding ${padding.top}`)
		assert.ok(
			parseFloat(padding.bottom) > 0,
			`bottom padding ${padding.bottom}`
		)
		await modal.$('button=Save').click()
		// Saved sorted: the share leaves more time than 5 minutes here.
		assert.deepStrictEqual(await savedGoalWarnings(), [
			{
				key: social,
				thresholds: [
					{ unit: 'percent', value: 80 },
					{ unit: 'minutes', value: 5 },
				],
			},
		])

		modal = await openGoalWarnings()
		await expect(mode()).toHaveValue('custom')
		await expect(modal.$('input[aria-label="Warning 1"]')).toHaveValue('80')
		await mode().selectByVisibleText('No warnings')
		await expect(mode()).toHaveValue('none')
		await expect(sound()).toBeDisabled()
		await modal.$('button=Save').click()
		assert.deepStrictEqual(await savedGoalWarnings(), [
			{ key: social, thresholds: [] },
		])

		modal = await openGoalWarnings()
		await expect(mode()).toHaveValue('none')
		await mode().selectByVisibleText('Default (5m before)')
		await expect(mode()).toHaveValue('default')
		await expect(sound()).toBeEnabled()
		await modal.$('button=Save').click()
		assert.deepStrictEqual(await savedGoalWarnings(), [])
	})

	it('also tells the system while Obsidian is in the background', async function () {
		let content = '- [ ] Social media\n'
		content += '      [goal::<30m]\n'
		content += `      [clock::${today.date}T07:00:00--${today.date}T07:27:00]\n`
		await obsidianPage.write(today.path, content)
		await obsidianPage.openFile(today.path)
		// A stand-in for the system's notifications, and a window in the
		// background whether or not the run shows it.
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.systemNotifications = true
			await plugin.saveSettings()
			const sent: { title: string; body: string; silent: boolean }[] = []
			Reflect.set(window, 'sentNotifications', sent)
			Reflect.set(window, 'realNotification', window.Notification)
			Reflect.set(
				window,
				'Notification',
				class {
					onclick: (() => void) | null = null
					constructor(title: string, options: NotificationOptions) {
						sent.push({
							title,
							body: options.body ?? '',
							silent: options.silent ?? false,
						})
					}
					close() {}
				}
			)
			window.activeDocument.hasFocus = () => false
		})

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:toggle-task'
		)
		const picker = browser.$('.prompt')
		await expect(picker).toBeDisplayed()
		await browser.keys([...'Social media'])
		await expect(
			picker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Social media'))
		await browser.keys('Enter')
		await waitForChange(content)
		await expect(noticeWith('3m left:')).toBeDisplayed()

		const sent = await browser.execute((): unknown =>
			Reflect.get(window, 'sentNotifications')
		)
		// The system's notifications take text only: the icon reads as its emoji.
		assert.deepStrictEqual(sent, [
			{
				title: 'Task Time Tracker',
				body: '⏳ 3m left: "Social media" · 27m of at most 30m.',
				silent: true,
			},
		])

		await browser.executeObsidian(async ({ plugins }) => {
			const real: unknown = Reflect.get(window, 'realNotification')
			Reflect.set(window, 'Notification', real)
			// The stub is an own property over the document's real method.
			Reflect.deleteProperty(window.activeDocument, 'hasFocus')
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.systemNotifications = false
			await plugin.saveSettings()
		})
	})

	it('edits the warnings of every limit and their sound in a modal, as many as wanted', async function () {
		// Picking a sound plays it: silent for whoever runs the specs.
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.soundVolume = 0
			await plugin.saveSettings()
		})
		const mainWindow = await browser.getWindowHandle()
		try {
			await openSettings()
			const button = settingItem('Warnings before a limit').$('button')
			await expect(button).toHaveText('5m before')
			await button.click()
			const modal = await topModal()
			await expect(modal.$('.modal-title')).toHaveText(
				'Warnings before a limit'
			)
			await expect(modal.$('input[aria-label="Warning 1"]')).toHaveValue('5')

			// No cap: a fourth warning is added like the others.
			for (const [index, minutes] of [
				[2, '10'],
				[3, '15'],
				[4, '20'],
			] as const) {
				await modal.$('button=Add warning').click()
				const input = modal.$(`input[aria-label="Warning ${index}"]`)
				await expect(input).toHaveValue('5')
				await input.doubleClick()
				await browser.keys([...minutes, 'Tab'])
				await expect(input).toHaveValue(minutes)
			}

			const sound = modal.$('button=Double tick')
			await expect(sound).toBeEnabled()
			await sound.click()
			const picker = await topModal()
			await expect(picker.$('.modal-title')).toHaveText('Limit near sound')
			await picker.$('label=Gong').click()
			await expect(picker.$('label=Gong').$('input')).toBeChecked()
			await picker.$('button=Save').click()
			await expect(modal.$('button=Gong')).toBeDisplayed()
			await modal.$('button=Save').click()
			await expect(button).toHaveText(
				'20m before, 15m before, 10m before, 5m before'
			)
		} finally {
			await browser.switchToWindow(mainWindow)
			await browser.executeObsidian(({ app }) => {
				const setting = Reflect.get(app, 'setting') as { close(): void }
				setting.close()
			})
			await browser.waitUntil(
				async () => (await browser.getWindowHandles()).length === 1
			)
		}
		const saved = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.typeWarnings
		)
		assert.deepStrictEqual(saved, {
			atMost: [
				{ unit: 'minutes', value: 20 },
				{ unit: 'minutes', value: 15 },
				{ unit: 'minutes', value: 10 },
				{ unit: 'minutes', value: 5 },
			],
			atLeast: [],
		})
		const sounds = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.typeSounds
		)
		assert.strictEqual(sounds['limit-near'], 'gong')
		await resetPluginSettings()
	})
})
