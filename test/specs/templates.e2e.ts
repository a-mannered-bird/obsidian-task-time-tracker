import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { closeSettings, settingItem } from './support/settings'
import { resetVault } from './support/vault'
import { hideObsidian } from './support/window'

/**
 * The strip above the daily view's tabs while today's note is missing or
 * blank: Apply template with one set, a hint at setting one otherwise.
 * Templater is not in the fixture vault; its runs are checked by hand.
 */

const TEMPLATE = 'Templates/Daily.md'
const TEMPLATE_TEXT =
	'# {{title}}\n\n- [ ] Deep work #work\n      [goal::3h]\n- [ ] Run #sport\n      [goal::distance /5 km]\n'
/** A note that is not a daily note: the view then follows today's. */
const SCRATCH = 'Scratch.md'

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

async function noteText(path: string): Promise<string | null> {
	return browser.executeObsidian(async ({ app }, path) => {
		const file = app.vault.getFileByPath(path)
		return file ? app.vault.read(file) : null
	}, path)
}

const strip = (text: string) => browser.$(`[role="status"]*=${text}`)

describe('note templates', function () {
	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(SCRATCH, 'Not a daily note.\n')
		await obsidianPage.write(TEMPLATE, TEMPLATE_TEXT)
	})

	it("fills today's empty note from the template, undoably", async function () {
		const today = dayNote(0)
		await obsidianPage.write(today.path, '')
		await setDailyNotesTemplate('Templates/Daily')
		try {
			await obsidianPage.openFile(today.path)
			await openDailyView('Tracker')

			const offer = strip("Today's note is empty")
			await expect(offer).toHaveText(
				expect.stringContaining(
					"Today's note is empty: start it from your template."
				)
			)
			await offer.$('button=Apply template').click()

			const filled = `# ${today.date}\n\n- [ ] Deep work #work\n      [goal::3h]\n- [ ] Run #sport\n      [goal::distance /5 km]\n`
			await browser.waitUntil(
				async () => (await noteText(today.path)) === filled,
				{ timeoutMsg: 'the template was not applied' }
			)
			assert.strictEqual(await noteText(today.path), filled)
			const notice = noticeWith('from your template')
			await expect(notice).toBeDisplayed()
			await expect(browser.$('button[aria-label^="Undo"]')).toBeEnabled()

			await clickNoticeButton(notice, 'Undo')
			await browser.waitUntil(async () => (await noteText(today.path)) === '', {
				timeoutMsg: 'the template was not undone',
			})
			assert.strictEqual(await noteText(today.path), '')
			await expect(strip("Today's note is empty")).toBeDisplayed()
		} finally {
			await setDailyNotesTemplate('')
		}
	})

	it("creates today's note from the template", async function () {
		const today = dayNote(0)
		await setDailyNotesTemplate('Templates/Daily')
		try {
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')
			assert.strictEqual(await noteText(today.path), null)

			const offer = strip("Today's note isn't created yet")
			await expect(offer).toBeDisplayed()
			await offer.$('button=Apply template').click()

			await browser.waitUntil(
				async () => (await noteText(today.path)) !== null,
				{
					timeoutMsg: "today's note was not created",
				}
			)
			assert.strictEqual(
				await noteText(today.path),
				`# ${today.date}\n\n- [ ] Deep work #work\n      [goal::3h]\n- [ ] Run #sport\n      [goal::distance /5 km]\n`
			)
			// The new note is opened, and its planned tasks listed.
			await expect(browser.$("h2=Today's plan")).toBeDisplayed()
		} finally {
			await setDailyNotesTemplate('')
		}
	})

	it('hints at setting a template, Open settings showing where', async function () {
		await obsidianPage.openFile(SCRATCH)
		await openDailyView('Tracker')

		const hint = strip('Start each day with your tasks and goals')
		await expect(hint).toHaveText(
			expect.stringContaining(
				'already planned: set a template in the Daily notes settings.'
			)
		)
		await expect(hint.$('a=set a template')).toHaveAttribute(
			'href',
			expect.stringContaining('docs/guide/templates.md')
		)

		const mainWindow = await browser.getWindowHandle()
		await hint.$('button=Open settings').click()
		// Obsidian 1.15 opens Settings in a window of its own.
		await browser.switchWindow(/^Settings/)
		await hideObsidian()
		const templateSetting = settingItem('Template file location')
		await expect(templateSetting).toBeDisplayed()
		await expect(templateSetting).toHaveElementClass(
			'task-time-tracker-setting-highlight'
		)
		// The plugin's styles reach the Settings window: the row flashes.
		assert.strictEqual(
			await browser.execute(
				(el) => getComputedStyle(el).animationName,
				await templateSetting.getElement()
			),
			'task-time-tracker-setting-flash'
		)
		await closeSettings(mainWindow)
	})

	it('hides the hint for a month, then for good, until a template is added or removed', async function () {
		const hint = strip('Start each day with your tasks and goals')
		const dismiss = hint.$('button[aria-label="Dismiss"]')
		const hintState = () =>
			browser.executeObsidian(
				({ plugins }) => plugins.obsidianTaskTimeTracker.settings.templateHint
			)
		/** The view reads the settings and the Daily notes template again. */
		const reloadView = () =>
			browser.executeObsidian(({ plugins }) =>
				plugins.obsidianTaskTimeTracker.refreshViews()
			)
		try {
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')
			await expect(hint).toBeDisplayed()

			await dismiss.click()
			await browser.waitUntil(async () => !(await hint.isExisting()), {
				timeoutMsg: 'the hint stayed after the first dismissal',
			})
			assert.strictEqual((await hintState()).count, 1)

			// A month and a day later, it is back.
			await browser.executeObsidian(async ({ plugins }) => {
				const plugin = plugins.obsidianTaskTimeTracker
				const at = new Date()
				at.setMonth(at.getMonth() - 1)
				at.setDate(at.getDate() - 1)
				plugin.settings.templateHint = {
					...plugin.settings.templateHint,
					at: at.toISOString(),
				}
				await plugin.saveSettings()
			})
			await reloadView()
			await expect(hint).toBeDisplayed()

			await dismiss.click()
			await browser.waitUntil(async () => !(await hint.isExisting()), {
				timeoutMsg: 'the hint stayed after the second dismissal',
			})
			assert.strictEqual((await hintState()).count, 2)

			// Adding a template, then removing it, starts over.
			await setDailyNotesTemplate('Templates/Daily')
			await reloadView()
			await expect(strip("Today's note isn't created yet")).toBeDisplayed()
			await setDailyNotesTemplate('')
			await reloadView()
			await expect(hint).toBeDisplayed()
			assert.strictEqual((await hintState()).count, 0)
		} finally {
			await setDailyNotesTemplate('')
			await browser.executeObsidian(async ({ plugins }) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.templateHint = { context: '', count: 0, at: null }
				await plugin.saveSettings()
			})
		}
	})

	it('offers nothing before two past notes', async function () {
		const today = dayNote(0)
		await setDailyNotesTemplate('Templates/Daily')
		try {
			// The fixture's three past notes, down to one.
			await obsidianPage.delete('2026-08-02.md')
			await obsidianPage.delete('2026-08-03.md')
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')
			await expect(browser.$(`span=${today.date.slice(5)}`)).toBeDisplayed()
			await expect(browser.$('p=Nothing tracked yet')).toBeDisplayed()
			assert.strictEqual(
				await strip("Today's note isn't created yet").isExisting(),
				false
			)
		} finally {
			await setDailyNotesTemplate('')
		}
	})
})
