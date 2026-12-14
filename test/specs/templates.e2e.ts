import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { resetVault } from './support/vault'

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

async function setHintDismissed(dismissed: boolean) {
	await browser.executeObsidian(async ({ plugins }, dismissed) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.templateHintDismissed = dismissed
		await plugin.saveSettings()
	}, dismissed)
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

	it('hints at setting a template until dismissed', async function () {
		await setHintDismissed(false)
		try {
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')

			const hint = strip('set a template in the Daily notes settings')
			await expect(hint).toBeDisplayed()
			await expect(hint.$('button=Open settings')).toBeDisplayed()
			await expect(hint.$('a=How to build a template')).toHaveAttribute(
				'href',
				expect.stringContaining('docs/guide/templates.md')
			)

			await hint.$('button[aria-label="Dismiss"]').click()
			await browser.waitUntil(async () => !(await hint.isExisting()), {
				timeoutMsg: 'the hint stayed',
			})
			assert.strictEqual(
				await browser.executeObsidian(
					({ plugins }) =>
						plugins.obsidianTaskTimeTracker.settings.templateHintDismissed
				),
				true
			)
		} finally {
			await setHintDismissed(true)
		}
	})
})
