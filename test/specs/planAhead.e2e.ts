import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { restoreTimeOfDay, setTimeOfDay } from './support/clock'
import { openDailyView, selectDailyViewTab } from './support/dailyView'
import { dayNote } from './support/days'
import { setSidebarWidth } from './support/goalRows'
import { clickNoticeButton, noticeWith } from './support/notices'
import { setTimeField } from './support/timeField'
import { hoverForTooltip } from './support/tooltip'
import { resetVault } from './support/vault'

/**
 * Planning the days to come in their own notes: creating them one after the
 * other, what is left of the day before, moving a task to the next day,
 * clocks started meanwhile, and the day before going on past midnight.
 */

/** A note that is not a daily note, so nothing pins the view to a day. */
const SCRATCH = 'Scratch.md'

const TEMPLATE = `# {{date:YYYY-MM-DD}}

- [ ] Deep work #work
      goal: 3h
      estimate: 3h
`

const fromTemplate = (date: string) =>
	TEMPLATE.replace('{{date:YYYY-MM-DD}}', date)

const atNoon = (date: string, lines: string[]) =>
	[
		'---',
		`day_start: ${date}T09:00:00`,
		`day_end: ${date}T18:00:00`,
		'---',
		...lines,
		'',
	].join('\n')

const labelled = (label: string) => browser.$(`button[aria-label="${label}"]`)
const strip = () => browser.$('.other-day')
/** The daily view header shows a note's `YYYY-MM-DD` date as `MM-DD`. */
const headerDate = (date: string) => browser.$(`span=${date.slice(5)}`)

/** A day from today, `en-US` parts as the view writes them. */
function dayParts(offset: number) {
	const date = new Date()
	date.setDate(date.getDate() + offset)
	const part = (options: Intl.DateTimeFormatOptions) =>
		date.toLocaleDateString('en-US', options)
	return {
		weekday: part({ weekday: 'long' }),
		short: part({ weekday: 'short' }),
		date: `${date.getDate()} ${part({ month: 'short' })}`,
	}
}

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

async function waitForNote(path: string, expected: string) {
	await browser
		.waitUntil(async () => (await noteText(path)) === expected)
		// The assertion then says what the note held instead.
		.catch(() => undefined)
	assert.strictEqual(await noteText(path), expected)
}

/** Open the menu of a task's layer and pick the entry. */
async function chooseFromLayerMenu(task: string, choice: string) {
	const actions = labelled(`Estimate actions for ${task}`)
	await expect(actions).toBeDisplayed()
	await actions.click()
	const item = browser.$('.menu').$(`.menu-item*=${choice}`)
	await expect(item).toBeDisplayed()
	await item.click()
}

async function openPlan(path: string) {
	await obsidianPage.openFile(path)
	await openDailyView('Plan')
	await expect(browser.$('.hourglass')).toBeDisplayed()
}

describe('planning the days ahead', function () {
	const today = dayNote(0)
	const tomorrow = dayNote(1)

	beforeEach(async function () {
		await resetVault()
		await browser.executeObsidian(({ app }) => {
			app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
		})
		await obsidianPage.write(SCRATCH, 'Not a daily note.\n')
		await setTimeOfDay('12:00')
	})

	afterEach(async function () {
		await restoreTimeOfDay()
		await setDailyNotesTemplate('')
	})

	it('shows the tooltip of the button above the bottom bar, not over it', async function () {
		await obsidianPage.write(today.path, atNoon(today.date, ['- [ ] Email']))
		await openPlan(today.path)
		const button = labelled('Plan tomorrow')
		await hoverForTooltip(button)
		const tooltip = browser.$('.tooltip')
		await expect(tooltip).toHaveText(/^Plan tomorrow/)
		const bottom =
			(await tooltip.getLocation('y')) + (await tooltip.getSize('height'))
		const top = await button.getLocation('y')
		assert.ok(bottom <= top, `tooltip down to ${bottom}, button from ${top}`)
	})

	it('creates the next day from the template, then the day after, and comes back', async function () {
		const content = atNoon(today.date, ['- [ ] Email'])
		const after = dayNote(2)
		await obsidianPage.write('Templates/Daily.md', TEMPLATE)
		await setDailyNotesTemplate('Templates/Daily')
		await obsidianPage.write(today.path, content)
		await openPlan(today.path)
		// The arrow only goes to notes that exist.
		await expect(labelled('Next note')).toBeDisabled()

		await labelled('Plan tomorrow').click()
		await expect(headerDate(tomorrow.date)).toBeDisplayed()
		const next = dayParts(1)
		await expect(strip().$('span')).toHaveText(
			`Planning tomorrow, ${next.short} ${next.date}`
		)
		await waitForNote(tomorrow.path, fromTemplate(tomorrow.date))
		// Its whole day, 09:00 to 18:00: no now line, nothing spent.
		await expect(browser.$('.hourglass .time-left')).toHaveText('9h 00m left')
		await expect(browser.$('.glass .free')).toHaveText('6h 00m free')
		await expect(browser.$('.hourglass .marks')).toHaveChildren(0)
		// Compressed too: the free time is the first row of the glass.
		await labelled('Compress empty space').click()
		await expect(browser.$('.glass .free')).toHaveHeight(26)
		await expect(browser.$('.glass .free')).toHaveText('6h 00m free')
		assert.strictEqual(
			await browser
				.$('.glass .free')
				.getCSSProperty('top')
				.then((p) => p.value),
			'0px'
		)
		await labelled('Show empty space to scale').click()

		const second = dayParts(2)
		await expect(labelled('Next note')).toBeDisabled()
		await labelled(`Plan ${second.weekday}`).click()
		await expect(headerDate(after.date)).toBeDisplayed()
		await expect(strip().$('span')).toHaveText(
			`Planning ${second.weekday}, ${second.date}`
		)
		await waitForNote(after.path, fromTemplate(after.date))
		await expect(labelled(`Plan ${dayParts(3).weekday}`)).toBeDisplayed()

		await strip().$('button=Back to today').click()
		await expect(headerDate(today.date)).toBeDisplayed()
		await expect(labelled('Plan tomorrow')).toBeDisplayed()
		assert.strictEqual(await noteText(today.path), content)
	})

	it('holds the sand of a day to come until the start of day set for it', async function () {
		await obsidianPage.write(today.path, atNoon(today.date, ['- [ ] Email']))
		await obsidianPage.write(tomorrow.path, '- [ ] Call\n      estimate: 3h\n')
		await openPlan(tomorrow.path)
		const collar = browser.$('.hourglass .collar .day-mark')
		const left = browser.$('.hourglass .time-left')
		await expect(collar).toHaveText('Day will start at 09:00')
		await expect(left).toHaveText('9h 00m left')
		// Nothing of that day can be completed yet.
		await labelled('Estimate actions for Call').click()
		await expect(browser.$('.menu .menu-item')).toHaveText('Show task tracker')
		await browser.keys('Escape')
		await browser.$('.menu').waitForExist({ reverse: true })
		await setSidebarWidth(300)
		const start = browser.$('input[aria-label="Start of day"]')
		await expect(start).toHaveValue('09:00')

		await setTimeField(start, '10:30')
		await expect(start).toHaveValue('10:30')
		await expect(collar).toHaveText('Day will start at 10:30')
		await expect(left).toHaveText('7h 30m left')
		// In the tab only.
		assert.strictEqual(
			await noteText(tomorrow.path),
			'- [ ] Call\n      estimate: 3h\n'
		)
		const end = browser.$('input[aria-label="End of day"]')
		await setTimeField(end, '17:00')
		await expect(left).toHaveText('6h 30m left')
		await expect(labelled('Reset the end of day')).toBeDisplayed()
		// Not from its end on.
		await setTimeField(start, '17:30')
		await expect(noticeWith('start after its end, 17:00.')).toBeDisplayed()
		await expect(start).toHaveValue('10:30')

		await labelled('Reset the start of day').click()
		await expect(start).toHaveValue('09:00')
		await expect(collar).toHaveText('Day will start at 09:00')
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:undo-tracking-change'
		)
		await expect(start).toHaveValue('10:30')
		await expect(left).toHaveText('6h 30m left')
	})

	it('opens the next day by command as it is, from any tab', async function () {
		const prepared = '- [ ] Call\n      estimate: 3h\n'
		await obsidianPage.write(today.path, '- [ ] Email\n')
		await obsidianPage.write(tomorrow.path, prepared)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:plan-next-day'
		)
		await expect(browser.$('button[role="tab"]=Plan')).toHaveAttribute(
			'aria-selected',
			'true'
		)
		await expect(headerDate(tomorrow.date)).toBeDisplayed()
		await expect(labelled('Estimate actions for Call')).toBeDisplayed()
		assert.strictEqual(await noteText(tomorrow.path), prepared)
	})

	it('keeps its buttons on the bottom bar in a sidebar of the default width', async function () {
		await obsidianPage.write(
			today.path,
			atNoon(today.date, ['- [ ] Report', '      estimate: 1h'])
		)
		await openPlan(today.path)
		await setSidebarWidth(300)
		const bar = browser.$('.plan-bar')
		await expect(bar).toHaveChildren(3)
		await expect(bar.$('button:nth-child(2)')).toHaveText('No suggestions')
		// How far each button, and its text, goes past the room it has.
		const overflows = await browser.execute(
			(el) => {
				const bar = el as unknown as HTMLElement
				const { right } = bar.getBoundingClientRect()
				return Array.from(bar.children).map((button) => [
					Math.max(0, button.getBoundingClientRect().right - right),
					button.scrollWidth - button.clientWidth,
				])
			},
			await bar.getElement()
		)
		assert.deepStrictEqual(overflows, [
			[0, 0],
			[0, 0],
			[0, 0],
		])
	})

	it('offers the next day in full once the day has ended', async function () {
		await obsidianPage.write(
			today.path,
			atNoon(today.date, [
				'- [ ] Report',
				'      estimate: 1h',
				'      clock: 09:00 - 09:20',
			]).replace('T18:00:00', 'T11:00:00')
		)
		await openPlan(today.path)
		const bar = browser.$('.plan-bar')
		await expect(bar).toHaveChildren(1)
		await expect(bar.$('button')).toHaveText('Plan tomorrow')
		await bar.$('button').click()
		await expect(headerDate(tomorrow.date)).toBeDisplayed()
		await waitForNote(tomorrow.path, '')
		await expect(browser.$('button=1 suggestion')).toBeDisplayed()
	})

	it('suggests what is left of the day before first, and leaves its note alone', async function () {
		const content = atNoon(today.date, [
			'- [ ] Report #work',
			'      goal: 3h',
			'      estimate: 2h30m',
			'      clock: 09:00 - 10:30',
			'- [ ] Groceries',
			'      estimate: 45m',
			'- [x] Email',
			'      estimate: 1h',
			'- [ ] Call',
		])
		await obsidianPage.write(today.path, content)
		await obsidianPage.write(
			tomorrow.path,
			'- [ ] Laundry\n- [ ] Groceries #home\n'
		)
		await openPlan(tomorrow.path)

		await browser.$('button=3 suggestions').click()
		const cards = browser.$$('.plan-suggestion')
		await expect(cards[0]!.$('.text > div')).toHaveText('Report')
		await expect(cards[0]!.$('.detail')).toHaveText(
			'Not done today · left of 2h30m'
		)
		await expect(cards[0]!.$('input')).toHaveValue('1h')
		await expect(cards[1]!.$('.text > div')).toHaveText('Groceries')
		await expect(cards[1]!.$('.detail')).toHaveText('Not done today')
		await expect(cards[2]!.$('.text > div')).toHaveText('Laundry')

		await labelled('Add Report').click()
		await expect(labelled('Estimate actions for Report')).toBeExisting()
		await labelled('Add Groceries').click()
		await waitForNote(
			tomorrow.path,
			[
				'- [ ] Laundry',
				'- [ ] Groceries #home',
				'      estimate: 45m',
				'- [ ] Report #work',
				'      goal: 3h',
				'      estimate: 1h',
				'',
			].join('\n')
		)
		assert.strictEqual(await noteText(today.path), content)
	})

	it('counts the time still planned today towards a goal of the days ahead', async function () {
		// A period holding both days, whatever the day the test runs.
		const nextDay = new Date(`${tomorrow.date}T12:00`)
		const newYear = nextDay.getDate() === 1 && nextDay.getMonth() === 0
		const period = nextDay.getDate() > 1 ? 'month' : newYear ? 'week' : 'year'
		const atlas = (estimate: string) =>
			atNoon(today.date, [
				'- [ ] Read atlas',
				`      goal: 6h @${period}`,
				`      estimate: ${estimate}`,
				'      clock: 09:00 - 11:00',
			])
		const planned = (estimate: string) =>
			`- [ ] Read atlas\n      goal: 6h @${period}\n      estimate: ${estimate}\n`
		await obsidianPage.write(today.path, atlas('2h'))
		await obsidianPage.write(tomorrow.path, planned('30m'))
		await openPlan(tomorrow.path)

		// 6h less the 2h done, all for the one usual day left.
		const warnings = browser.$('button*=warning')
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await warnings.click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await expect(sheet.$('button=Top up to 4h 00m')).toBeDisplayed()

		// 3 more hours planned today: 1 hour is left to find.
		await obsidianPage.write(today.path, atlas('5h'))
		const fix = sheet.$('button=Top up to 1h 00m')
		await expect(fix).toBeDisplayed()
		await fix.click()
		await waitForNote(tomorrow.path, planned('1h'))
		await expect(warnings).toHaveText(expect.stringContaining('No warnings'))
	})

	it('moves what is left of a task to the next day, and undoes it in both notes', async function () {
		const lines = [
			'- [ ] Report #work',
			'      estimate: 4h30m',
			'      clock: 09:00 - 10:30',
			'- [ ] Groceries',
			'      estimate: 2h',
		]
		const content = atNoon(today.date, lines)
		await obsidianPage.write('Templates/Daily.md', TEMPLATE)
		await setDailyNotesTemplate('Templates/Daily')
		await obsidianPage.write(today.path, content)
		await openPlan(today.path)

		// 1h30m of the 4h30m went by: it stays, and the 3 hours left go.
		await chooseFromLayerMenu('Report', 'Move to tomorrow')
		const notice = noticeWith('Moved 3h 00m of "Report" to tomorrow.')
		await expect(notice).toBeDisplayed()
		const moved = content.replace('4h30m', '1h30m')
		await waitForNote(today.path, moved)
		const added = `${fromTemplate(tomorrow.date)}- [ ] Report #work\n      estimate: 3h\n`
		await waitForNote(tomorrow.path, added)

		// The note it created stays, as the template made it.
		await clickNoticeButton(notice, 'Undo')
		await waitForNote(today.path, content)
		await waitForNote(tomorrow.path, fromTemplate(tomorrow.date))

		// Without any time spent, the whole estimate goes; one there is raised.
		await obsidianPage.write(
			tomorrow.path,
			'- [ ] Groceries\n      estimate: 15m\n'
		)
		await chooseFromLayerMenu('Groceries', 'Move to tomorrow')
		await expect(
			noticeWith('Moved 2h 00m of "Groceries" to tomorrow, now 2h 15m.')
		).toBeDisplayed()
		await waitForNote(today.path, content.replace('      estimate: 2h\n', ''))
		await waitForNote(tomorrow.path, '- [ ] Groceries\n      estimate: 2h15m\n')
	})

	it('only plans in the Tracker tab of a day ahead', async function () {
		const planned = '- [ ] Report #work\n      estimate: 2h\n'
		await obsidianPage.write(
			today.path,
			atNoon(today.date, ['- [ ] Email', '      clock: 11:00 - now'])
		)
		await obsidianPage.write(tomorrow.path, planned)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		await expect(headerDate(today.date)).toBeDisplayed()
		await expect(browser.$('button*=End day')).toBeDisplayed()
		await expect(labelled('Plan mode')).toBeDisplayed()

		await obsidianPage.openFile(tomorrow.path)
		await expect(headerDate(tomorrow.date)).toBeDisplayed()
		await expect(labelled('Set start of day')).toBeDisabled()
		await expect(labelled('Set end of day')).toBeDisabled()
		const done = browser.$('input[aria-label="Mark Report done"]')
		await expect(done).toBeDisabled()
		// Every button left in the tab: the row's tags and menu.
		const buttons = await browser.execute(() =>
			Array.from(
				document.querySelectorAll('[role="tabpanel"] button'),
				(button) => button.getAttribute('aria-label') ?? button.textContent
			)
		)
		assert.strictEqual(buttons.length, 2, buttons.join(', '))
		assert.strictEqual(buttons[1], 'More actions for Report')

		// Its menu starts nothing either.
		await labelled('More actions for Report').click()
		await expect(browser.$('.menu .menu-item')).toHaveText('Add note')
		await browser.keys('Escape')
		await browser.$('.menu').waitForExist({ reverse: true })

		const field = browser.$('input[aria-label="Task to plan"]')
		await expect(field).toHaveAttribute(
			'placeholder',
			'Plan a task for tomorrow'
		)
		await field.click()
		await field.setValue('Groceries')
		await expect(browser.$('.option*=Groceries')).toBeDisplayed()
		await browser.keys('Enter')
		await waitForNote(tomorrow.path, `${planned}- [ ] Groceries\n`)
		await expect(labelled('More actions for Groceries')).toBeDisplayed()
	})

	it("starts clocks in today's note by command while a day ahead is planned", async function () {
		const content = atNoon(today.date, [
			'- [ ] Email',
			'      clock: 11:00 - now',
		])
		const planned = '- [ ] Report #work\n      estimate: 2h\n'
		await obsidianPage.write(today.path, content)
		await obsidianPage.write(tomorrow.path, planned)
		await obsidianPage.openFile(tomorrow.path)
		await openDailyView('Tracker')
		await expect(headerDate(tomorrow.date)).toBeDisplayed()

		// Email runs in today's note: starting another one switches from it.
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:switch-task'
		)
		const prompt = browser.$('.prompt-input')
		await expect(prompt).toBeDisplayed()
		await prompt.setValue('Report')
		await expect(browser.$('.suggestion-item.is-selected')).toHaveText(
			expect.stringContaining('Report')
		)
		await browser.keys('Enter')
		await expect(noticeWith('Report')).toBeDisplayed()
		await waitForNote(
			today.path,
			content.replace(
				'11:00 - now\n',
				'11:00 - 12:00\n- [ ] Report #work\n      clock: 12:00 - now\n'
			)
		)
		assert.strictEqual(await noteText(tomorrow.path), planned)
		await expect(headerDate(tomorrow.date)).toBeDisplayed()

		// Planning goes on in the note shown.
		await selectDailyViewTab('Plan')
		await chooseFromLayerMenu('Report', 'Delete estimate')
		await waitForNote(tomorrow.path, '- [ ] Report #work\n')
	})

	describe('past midnight', function () {
		const yesterday = dayNote(-1)
		const TRACKED = [
			'- [ ] Write blog post',
			'      estimate: 3h',
			'      clock: 22:40 - now',
			'',
		].join('\n')
		const PLANNED = '- [ ] Deep work #work\n      estimate: 3h\n'
		const viewing = () => browser.$('[role="status"]*=You\'re viewing')

		beforeEach(async function () {
			await obsidianPage.write(yesterday.path, TRACKED)
			await setTimeOfDay('00:30')
		})

		it("stays on yesterday while today's note is only planned, until something happens there", async function () {
			await obsidianPage.write(today.path, PLANNED)
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Tracker')
			await expect(viewing()).toHaveText(
				expect.stringContaining("You're viewing yesterday")
			)
			// Its clock still runs, rather than being left running.
			await expect(browser.$('h2*=Now')).toBeDisplayed()
			await labelled('Stop Write blog post').click()
			await waitForNote(
				yesterday.path,
				TRACKED.replace('22:40 - now', '22:40 - 00:30')
			)
			assert.strictEqual(await noteText(today.path), PLANNED)

			// The first clock of today's note ends the day before.
			await obsidianPage.write(
				today.path,
				`${PLANNED}      clock: 00:20 - 00:25\n`
			)
			await expect(headerDate(today.date)).toBeDisplayed()
			await obsidianPage.openFile(yesterday.path)
			await expect(headerDate(yesterday.date)).toBeDisplayed()
			await expect(labelled('Add a clock to Write blog post')).toBeExisting()
		})

		it('plans the day just begun as tomorrow, then goes back to yesterday', async function () {
			await obsidianPage.openFile(SCRATCH)
			await openDailyView('Plan')
			await expect(headerDate(yesterday.date)).toBeDisplayed()
			await labelled('Plan tomorrow').click()
			await expect(headerDate(today.date)).toBeDisplayed()
			await waitForNote(today.path, '')
			// 1h10m of 3h left. Without an estimate yet, the note has nothing of
			// a plan: it ends the day before, which the first one takes back.
			await browser.$('button=1 suggestion').click()
			await expect(browser.$('.plan-suggestion .detail')).toHaveText(
				'Not done yesterday · left of 3h'
			)
			await labelled('Add Write blog post').click()
			await waitForNote(
				today.path,
				'- [ ] Write blog post\n      estimate: 1h10m\n'
			)

			await labelled(`Plan ${dayParts(1).weekday}`).click()
			await expect(headerDate(tomorrow.date)).toBeDisplayed()
			// The notice of the task added covers the strip.
			await browser.execute(() => {
				document.querySelectorAll('.notice').forEach((el) => el.remove())
			})
			await strip().$('button=Back to today').click()
			await expect(headerDate(yesterday.date)).toBeDisplayed()
		})
	})
})
