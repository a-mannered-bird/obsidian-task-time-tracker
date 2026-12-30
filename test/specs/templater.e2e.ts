import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView, selectDailyViewTab } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { closeSettings, settingItem } from './support/settings'
import { answerStartOfDay } from './support/timePrompt'
import { resetVault } from './support/vault'
import { hideObsidian } from './support/window'

/**
 * Templater 2.27.0 (pinned in wdio.conf.mts, installed off for the other
 * specs): its commands run when the plugin creates a note or applies the
 * template while Templater's own trigger on new files is on, stay as
 * written while it is off, and the example of docs/guide/templates.md comes
 * out as the guide says.
 */

const TEMPLATER = 'templater-obsidian'
const TEMPLATE = 'Templates/Daily.md'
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

/**
 * Templater's "Trigger Templater on new file creation", kept in local
 * storage (2.27.0, `src/settings/LocalSettings.ts`).
 */
async function setTemplaterTrigger(on: boolean) {
	await browser.executeObsidian(({ app }, on) => {
		Reflect.apply(Reflect.get(app, 'saveLocalStorage') as () => void, app, [
			'templater-local-settings',
			{ trigger_on_file_creation: on },
		])
	}, on)
}

/**
 * The template note, written while the trigger is off: with it on and no
 * templates folder set, Templater would run the template note itself.
 */
async function writeTemplate(text: string, trigger: boolean) {
	await setTemplaterTrigger(false)
	await obsidianPage.write(TEMPLATE, text)
	await setDailyNotesTemplate('Templates/Daily')
	await setTemplaterTrigger(trigger)
}

async function noteText(path: string): Promise<string | null> {
	return browser.executeObsidian(async ({ app }, path) => {
		const file = app.vault.getFileByPath(path)
		return file ? app.vault.read(file) : null
	}, path)
}

async function waitForNote(path: string, expected: string | null) {
	await browser.waitUntil(async () => (await noteText(path)) === expected, {
		timeoutMsg: `${path} never held ${JSON.stringify(expected)}`,
	})
	assert.strictEqual(await noteText(path), expected)
}

const strip = (text: string) => browser.$(`[role="status"]*=${text}`)

/** The modal on top of the stack, once it is the one titled so. */
async function modalTitled(title: string) {
	await browser.waitUntil(
		async () => {
			const titles = await browser.$$('.modal-title').getElements()
			const top = titles[titles.length - 1]
			return top !== undefined && (await top.getText()) === title
		},
		{ timeoutMsg: `no "${title}" modal opened` }
	)
	const containers = await browser.$$('.modal-container').getElements()
	const modal = containers[containers.length - 1]!.$('.modal')
	await expect(modal.$('.modal-title')).toHaveText(title)
	return modal
}

const PLAN_TEMPLATE = `# <% tp.file.title %>

<%* if (tp.file.title.length === 10) { -%>
- [ ] Deep work #work
      goal: 3h
<%* } -%>
- [ ] Run #sport
      goal: distance /5 km
`

function planned(date: string): string {
	return `# ${date}

- [ ] Deep work #work
      goal: 3h
- [ ] Run #sport
      goal: distance /5 km
`
}

describe('Templater', function () {
	before(async function () {
		await obsidianPage.enablePlugin(TEMPLATER)
	})

	after(async function () {
		await setTemplaterTrigger(false)
		await setDailyNotesTemplate('')
		await obsidianPage.disablePlugin(TEMPLATER)
	})

	beforeEach(async function () {
		await resetVault()
		await obsidianPage.write(SCRATCH, 'Not a daily note.\n')
	})

	it("runs the template's commands in the note Apply template creates", async function () {
		const today = dayNote(0)
		await writeTemplate(PLAN_TEMPLATE, true)
		await obsidianPage.openFile(SCRATCH)
		await openDailyView('Tracker')

		const offer = strip("Today's note isn't created yet")
		await expect(offer).toBeDisplayed()
		await offer.$('button=Apply template').click()

		await waitForNote(today.path, planned(today.date))
		await expect(browser.$("h2=Today's plan")).toBeDisplayed()
		// Templater's trigger fires 300 ms after the creation: it must
		// find nothing left to run, the note unchanged.
		await browser.pause(600)
		assert.strictEqual(await noteText(today.path), planned(today.date))
	})

	it("runs the commands once in the next day's note, for that day", async function () {
		const tomorrow = dayNote(1)
		await writeTemplate(PLAN_TEMPLATE, true)
		await obsidianPage.openFile(SCRATCH)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:plan-next-day'
		)
		await waitForNote(tomorrow.path, planned(tomorrow.date))
		await expect(browser.$('button=2 suggestions')).toBeDisplayed()
		// Templater's own trigger fires 300 ms after the creation.
		await browser.pause(600)
		assert.strictEqual(await noteText(tomorrow.path), planned(tomorrow.date))
		// The next tests look at the tracker.
		await selectDailyViewTab('Tracker')
	})

	it("asks a template's prompt once, before the first clock", async function () {
		const today = dayNote(0)
		await writeTemplate(
			'# <% await tp.system.prompt("Focus of the day") %>\n\n- [ ] Email\n',
			true
		)
		await obsidianPage.openFile(SCRATCH)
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
		await answerStartOfDay()

		const prompt = await modalTitled('Focus of the day')
		const answer = prompt.$('input')
		await answer.setValue('Shipping')
		await expect(answer).toHaveValue('Shipping')
		await browser.keys('Enter')

		await browser.waitUntil(
			async () => / clock: /.test((await noteText(today.path)) ?? ''),
			{ timeoutMsg: 'the first clock was not written' }
		)
		await expect(
			browser.$('[aria-labelledby="now-title"]*=Plan the week')
		).toBeDisplayed()
		// The trigger's late run would ask again: give it time to.
		await browser.pause(600)
		assert.strictEqual(
			(await browser.$$('.modal-container').getElements()).length,
			0
		)
		const text = (await noteText(today.path)) ?? ''
		assert.match(
			text,
			/^---\nday_start: \S+\n---\n# Shipping\n\n- \[ \] Email\n- \[ \] Plan the week\n {6}clock: \d\d:\d\d - now\n$/
		)
	})

	it('runs the commands when filling an empty note, undoably', async function () {
		const today = dayNote(0)
		await writeTemplate(PLAN_TEMPLATE, true)
		await obsidianPage.write(today.path, '')
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		const offer = strip("Today's note is empty")
		await expect(offer).toBeDisplayed()
		await offer.$('button=Apply template').click()

		await waitForNote(today.path, planned(today.date))
		const notice = noticeWith('from your template')
		await expect(notice).toBeDisplayed()
		await clickNoticeButton(notice, 'Undo')
		await waitForNote(today.path, '')
		await expect(strip("Today's note is empty")).toBeDisplayed()
	})

	it('reports a template error on an empty note and writes nothing', async function () {
		const today = dayNote(0)
		await writeTemplate('# <% tp.nope.call() %>\n', true)
		await obsidianPage.write(today.path, '')
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		const offer = strip("Today's note is empty")
		await expect(offer).toBeDisplayed()
		await offer.$('button=Apply template').click()

		await expect(
			noticeWith('Templater could not run your template')
		).toBeDisplayed()
		assert.strictEqual(await noteText(today.path), '')
	})

	it('creates the note on a template error, the commands left as written', async function () {
		const today = dayNote(0)
		await writeTemplate('# <% tp.nope.call() %>\n', true)
		await obsidianPage.openFile(SCRATCH)
		await openDailyView('Tracker')

		const offer = strip("Today's note isn't created yet")
		await expect(offer).toBeDisplayed()
		await offer.$('button=Apply template').click()

		await expect(noticeWith('Template parsing error')).toBeDisplayed()
		await waitForNote(today.path, '# <% tp.nope.call() %>\n')
		// After an error the note is no longer pending, so Templater's own
		// trigger runs it again 300 ms after the creation: wait it out, or it
		// lands on the next test's note at the same path.
		await browser.pause(600)
		assert.strictEqual(await noteText(today.path), '# <% tp.nope.call() %>\n')
	})

	describe('with its trigger on new files off', function () {
		const warning = () => noticeWith('Trigger Templater on new file creation')

		it('fills an empty note with the template as written, warning until dismissed', async function () {
			const today = dayNote(0)
			await writeTemplate(PLAN_TEMPLATE, false)
			await obsidianPage.write(today.path, '')
			await obsidianPage.openFile(today.path)
			await openDailyView('Tracker')

			const offer = strip("Today's note is empty")
			await expect(offer).toBeDisplayed()
			await offer.$('button=Apply template').click()

			await waitForNote(today.path, PLAN_TEMPLATE)
			await expect(warning()).toHaveText(
				expect.stringContaining('they were left as written')
			)
			// Other warnings leave after 8 s; this one stays.
			await browser.pause(9000)
			await expect(warning()).toBeDisplayed()
			await clickNoticeButton(warning(), 'Dismiss')
			await browser.waitUntil(async () => !(await warning().isExisting()), {
				timeoutMsg: 'Dismiss left the warning up',
			})
			assert.strictEqual(await warning().isExisting(), false)
		})

		it("creates the note as written, Open settings showing Templater's trigger", async function () {
			const today = dayNote(0)
			await writeTemplate(PLAN_TEMPLATE, false)
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')

			const offer = strip("Today's note isn't created yet")
			await expect(offer).toBeDisplayed()
			await offer.$('button=Apply template').click()
			await waitForNote(today.path, PLAN_TEMPLATE)

			const mainWindow = await browser.getWindowHandle()
			await clickNoticeButton(warning(), 'Open settings')
			// Obsidian 1.15 opens Settings in a window of its own.
			await browser.switchWindow(/^Settings/)
			await hideObsidian()
			const trigger = settingItem('Trigger Templater on new file creation')
			await expect(trigger).toBeDisplayed()
			await expect(trigger).toHaveElementClass(
				'task-time-tracker-setting-highlight'
			)
			await closeSettings(mainWindow)
		})
	})

	describe("the guide's example", function () {
		/** The Templater example of docs/guide/templates.md, as published. */
		const guideTemplate = (() => {
			const guide = readFileSync(resolve('docs/guide/templates.md'), 'utf8')
			const section = guide.slice(guide.indexOf('## With Templater'))
			const block = /```markdown\n([\s\S]*?)```/.exec(section)?.[1]
			if (!block) throw new Error('no Templater example in the guide')
			return block
		})()

		/** The example run by Templater for a note named after the day. */
		async function renderFor(date: string): Promise<string> {
			const path = `Plans/${date}.md`
			await obsidianPage.write(path, '')
			await obsidianPage.write(TEMPLATE, guideTemplate)
			return browser.executeObsidian(
				async ({ app, plugins }, path, templatePath) => {
					const target = app.vault.getFileByPath(path)
					const template = app.vault.getFileByPath(templatePath)
					if (!target || !template) throw new Error('notes missing')
					// 2 is Templater's RunMode.OverwriteFile, as in the plugin.
					return plugins.templaterObsidian.templater.parse_template(
						{ template_file: template, target_file: target, run_mode: 2 },
						await app.vault.read(template)
					)
				},
				path,
				TEMPLATE
			)
		}

		it('plans a Monday', async function () {
			assert.strictEqual(
				await renderFor('2026-12-14'),
				`---
tag_goals:
  - '#work 7h'
  - '#work 35h @week'
  - '#screen <2h'
---

# Monday 14 December

- [ ] Deep work #work
      goal: 3h
      estimate: 4h
- [ ] Email #work
      goal: <30m
      estimate: 20m
- [ ] Run #sport
      goal: distance /5 km
      goal: distance /20 km @week
      estimate: 35m
- [ ] Reading #leisure
      goal: pages /20
      goal: pages /500 @month
      estimate: 45m
`
			)
		})

		it('plans less deep work on a Friday', async function () {
			const note = await renderFor('2026-12-18')
			assert.match(
				note,
				/^- \[ \] Deep work #work\n {6}goal: 3h\n {6}estimate: 3h$/m
			)
		})

		it('adds climbing on a Tuesday', async function () {
			assert.strictEqual(
				await renderFor('2026-12-15'),
				`---
tag_goals:
  - '#work 7h'
  - '#work 35h @week'
  - '#screen <2h'
---

# Tuesday 15 December

- [ ] Deep work #work
      goal: 3h
      estimate: 4h
- [ ] Email #work
      goal: <30m
      estimate: 20m
- [ ] Run #sport
      goal: distance /5 km
      goal: distance /20 km @week
      estimate: 35m
- [ ] Climbing #sport
      goal: 2h
      estimate: 2h
- [ ] Reading #leisure
      goal: pages /20
      goal: pages /500 @month
      estimate: 45m
`
			)
		})

		it('plans a Saturday without work, with its class and groceries', async function () {
			assert.strictEqual(
				await renderFor('2026-12-19'),
				`---
tag_goals:
  - '#work <1h'
  - '#screen <2h'
---

# Saturday 19 December

- [ ] Run #sport
      goal: distance /5 km
      goal: distance /20 km @week
      estimate: 35m
- [ ] Pottery class #hobby
      goal: 2h30m
      estimate: 2h30m
- [ ] Groceries #home
      estimate: 45m
- [ ] Reading #leisure
      goal: pages /50
      goal: pages /500 @month
      estimate: 1h45m
`
			)
		})

		it('plans a Sunday with meal prep and a call', async function () {
			assert.strictEqual(
				await renderFor('2026-12-20'),
				`---
tag_goals:
  - '#work <1h'
  - '#screen <2h'
---

# Sunday 20 December

- [ ] Run #sport
      goal: distance /5 km
      goal: distance /20 km @week
      estimate: 35m
- [ ] Meal prep #home
      goal: 1h30m
      estimate: 1h30m
- [ ] Call the family
- [ ] Reading #leisure
      goal: pages /50
      goal: pages /500 @month
      estimate: 1h45m
`
			)
		})
	})
})
