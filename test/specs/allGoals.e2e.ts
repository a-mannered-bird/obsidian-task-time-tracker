import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { goalControl } from './support/goalRows'
import { TEST_IDS } from '../../src/app/kit/testIds'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { typeTime } from './support/timePrompt'
import { hoverForTooltip } from './support/tooltip'
import { expectIcon } from './support/icons'
import { resetVault, writeOnDevice } from './support/vault'

/**
 * Reaching the last goal of the day: a banner in the Goals tab after the last
 * click there, confetti once the window has the focus, and a notice leading
 * to the banner when that tab is not in view.
 */

const today = dayNote(0)
const yesterday = dayNote(-1)
const dayBefore = dayNote(-2)
const PLUGIN_ID = 'obsidian-task-time-tracker'

const confetti = () => browser.$(`[data-testid="${TEST_IDS.confetti}"]`)
const status = () => browser.$('[role="tabpanel"] [role="status"]')
const banner = (title: string) => status().$(`span=${title}`)
const increase = (title: string) => goalControl(`Increase ${title}`)
const result = (title: string) =>
	browser.$(`input[aria-label="Result of ${title}"]`)

async function writeToday(lines: string[]) {
	await obsidianPage.write(today.path, `${lines.join('\n')}\n`)
}

/** The change that crosses: made on this device, as a sync would not alert. */
async function changeToday(lines: string[]) {
	await writeOnDevice(today.path, `${lines.join('\n')}\n`)
}

async function setCelebrating(on: boolean) {
	await browser.executeObsidian(async ({ plugins }, value) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.celebrateAllGoals = value
		await plugin.saveSettings()
	}, on)
}

/** The runs differ in whether Obsidian has the focus: the page says not. */
async function leaveWindow() {
	await browser.execute(() => {
		document.hasFocus = () => false
	})
}

async function returnToWindow() {
	await browser.execute(() => {
		Reflect.deleteProperty(document, 'hasFocus')
		window.dispatchEvent(new Event('focus'))
	})
}

/** The first look after a start waits for 5 s of quiet in the vault. */
const FIRST_LOOK = { wait: 20_000 }

/**
 * Close the plugin, last awake at 22:30 yesterday, and start it again with
 * these lines in yesterday's note.
 */
async function restartWithYesterday(lines: string[]) {
	await obsidianPage.disablePlugin(PLUGIN_ID)
	await obsidianPage.write(yesterday.path, `${lines.join('\n')}\n`)
	const lastAwake = new Date(`${yesterday.date}T22:30:00`).valueOf()
	await browser.executeObsidian(({ app }, lastAwake) => {
		app.saveLocalStorage('task-time-tracker-last-awake', lastAwake)
	}, lastAwake)
	await obsidianPage.enablePlugin(PLUGIN_ID)
}

/** The notices on screen holding `text`. */
function countNotices(text: string): Promise<number> {
	return browser.execute(
		(text) =>
			Array.from(document.querySelectorAll('.notice')).filter((notice) =>
				notice.textContent?.includes(text)
			).length,
		text
	)
}

async function endDay() {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:complete-journal-entry'
	)
	const prompt = browser.$('.modal')
	await expect(prompt.$('.modal-title')).toHaveText(
		'When does the tracking period end?'
	)
	await typeTime(prompt, '00:01')
	await prompt.$('button=OK').click()
	await expect(noticeWith('Day ended')).toBeDisplayed()
}

describe('all goals reached', function () {
	beforeEach(async function () {
		await resetVault()
		await setCelebrating(true)
		await leaveWindow()
	})

	afterEach(async function () {
		await returnToWindow()
		await confetti().waitForExist({ reverse: true })
		await setCelebrating(false)
	})

	it('celebrates the last goal in the Goals tab, until a limit breaks', async function () {
		await writeToday([
			'---',
			'tag_goals:',
			'  - "#project 30m"',
			'---',
			'- [ ] Snacks',
			'      goal: cookies 2/<2',
			'- [ ] Run',
			'      goal: distance 9/10 km',
			'- [ ] Read',
			'      goal: pages 29/30',
			'- [ ] Write #project',
			'      clock: 00:00 - 00:30',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		// Without headings the three cards fit above Obsidian's status bar.
		const groupBy = browser.$('select[aria-label="Group goals by"]')
		await groupBy.selectByVisibleText('None')
		await expect(groupBy).toHaveValue('none')
		await expect(status()).toHaveText('')

		await (await increase('Run · distance')).click()
		await expect(result('Run · distance')).toHaveValue('10')
		await expect(status()).toHaveText('')

		await (await increase('Read · pages')).click()
		await expect(result('Read · pages')).toHaveValue('30')
		await expect(banner('All 3 goals reached')).toBeDisplayed()
		await expect(
			banner('Just stay under your limit goals for the rest of the day')
		).toBeDisplayed()
		// Run and Read have the default icon: one badge for the two, whose
		// tooltip leaves out the tag goal of the other.
		const shared = status().$('[role="img"][aria-label^="Run"]')
		await expectIcon(shared, 'lucide-target')
		await hoverForTooltip(shared)
		await expect(browser.$('.tooltip')).toHaveText(
			/^Run · distance 10\/10 km\s+Read · pages 30\/30$/
		)
		const tag = status().$('[role="img"][aria-label^="#project"]')
		await expectIcon(tag, 'lucide-star')
		await tag.moveTo()
		await expect(browser.$('.tooltip')).toHaveText('#project · 30m')
		// The banner says it already.
		assert.strictEqual(await countNotices('goals reached'), 0)

		// The confetti waited for the window to be looked at, then goes away.
		assert.strictEqual(await confetti().isExisting(), false)
		await returnToWindow()
		await expect(confetti()).toBeDisplayed()
		await confetti().waitForExist({ reverse: true })

		await (await increase('Snacks · cookies')).click()
		await expect(result('Snacks · cookies')).toHaveValue('3')
		await expect(status()).toHaveText('')
		// The banner's space stays a second past the last click, then closes.
		// The view outlives the vault reset: left open, it would glide the next
		// test's cards from under its first click (seen 2026-12-11).
		await expect(status()).toHaveHeight(0)
	})

	it('celebrates when removing the last target not reached', async function () {
		await writeToday([
			'- [ ] Run',
			'      goal: distance 10/10 km',
			'- [ ] Read',
			'      goal: pages 5/30',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await expect(result('Read · pages')).toHaveValue('5')
		await expect(status()).toHaveText('')

		await (await goalControl('Actions for Read · pages')).click()
		const removeItem = browser.$('.menu-item-title=Remove target')
		await expect(removeItem).toBeDisplayed()
		await removeItem.click()

		// Read is no longer judged: Run is the day's only goal, reached.
		await expect(banner('Goal of the day reached')).toBeDisplayed()
		await returnToWindow()
		await expect(confetti()).toBeDisplayed()
	})

	it('leaves a goal out of all goals reached from its menu', async function () {
		await writeToday([
			'- [ ] Run',
			'      goal: distance 9/10 km',
			'- [ ] Read',
			'      goal: pages 29/30',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await expect(result('Read · pages')).toHaveValue('29')
		await expect(status()).toHaveText('')

		try {
			await (await goalControl('Actions for Read · pages')).click()
			const leaveOut = browser.$('.menu-item-title=Leave out of perfect days')
			await expect(leaveOut).toBeDisplayed()
			await leaveOut.click()
			await leaveOut.waitForExist({ reverse: true })
			await expect(status()).toHaveText('')

			// Run alone makes the day: Read is not waited for.
			await (await increase('Run · distance')).click()
			await expect(result('Run · distance')).toHaveValue('10')
			await expect(banner('Goal of the day reached')).toBeDisplayed()
			await returnToWindow()
			await expect(confetti()).toBeDisplayed()
			await confetti().waitForExist({ reverse: true })

			// Reaching Read counts no further: still one goal, no confetti.
			await (await increase('Read · pages')).click()
			await expect(result('Read · pages')).toHaveValue('30')
			await expect(banner('Goal of the day reached')).toBeDisplayed()
			assert.strictEqual(await confetti().isExisting(), false)
		} finally {
			await browser.executeObsidian(async ({ plugins }) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.allGoalsLeftOut = []
				await plugin.saveSettings()
			})
		}
	})

	it('tells it in a notice when the Goals tab is not shown', async function () {
		await writeToday(['- [ ] Run', '      goal: distance 9/10 km'])
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		await changeToday(['- [ ] Run', '      goal: distance 10/10 km'])
		const notice = noticeWith('Goal of the day reached')
		await expect(notice).toHaveText(
			expect.stringContaining(
				'Goal of the day reached: "Run" · distance 10/10 km.'
			)
		)
		await expectIcon(notice, 'lucide-party-popper')
		await clickNoticeButton(notice, 'See it')
		await notice.waitForExist({ reverse: true })
		await expect(browser.$('button[role="tab"]=Goals')).toHaveAttribute(
			'aria-selected',
			'true'
		)
		await expect(banner('Goal of the day reached')).toBeDisplayedInViewport()
	})

	it('crowns a streak of perfect days longer than any before it', async function () {
		const run = (distance: number) =>
			`- [ ] Run\n      goal: distance ${distance}/10 km\n`
		// 3 perfect days, the best so far, a missed one, then 3 again.
		for (const offset of [-7, -6, -5, -3, -2, -1]) {
			await obsidianPage.write(dayNote(offset).path, run(10))
		}
		await obsidianPage.write(dayNote(-4).path, run(8))
		await obsidianPage.write(today.path, run(9))
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		// Today makes it 4, beating the 3.
		await writeOnDevice(today.path, run(10))
		const notice = noticeWith('Goal of the day reached')
		await expect(notice).toHaveText(
			expect.stringContaining(
				'4 perfect days in a row. A new best, beating 3 days.'
			)
		)
		await clickNoticeButton(notice, 'See it')

		const streak = banner('4 perfect days in a row')
		await expect(streak).toBeDisplayed()
		await expectIcon(streak.parentElement(), 'lucide-crown')
		await expect(banner('Your longest streak')).toBeDisplayed()
	})

	it('shows the streak and the last seven days', async function () {
		const run = (distance: number) =>
			`- [ ] Run\n      goal: distance ${distance}/10 km\n`
		const snacks = '- [ ] Snacks\n      goal: cookies 1/<2\n'
		// Missed four days ago, then two days reached around one without goals.
		await obsidianPage.write(dayNote(-4).path, run(8) + snacks)
		await obsidianPage.write(dayNote(-3).path, run(10))
		await obsidianPage.write(dayNote(-2).path, '- [x] Email\n')
		await obsidianPage.write(dayNote(-1).path, run(12))
		await obsidianPage.write(today.path, run(9) + snacks)
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		await writeOnDevice(today.path, run(10) + snacks)
		const notice = noticeWith('Goal of the day reached')
		await expect(notice).toHaveText(
			expect.stringContaining('3 perfect days in a row.')
		)
		await clickNoticeButton(notice, 'See it')

		await expect(banner('3 perfect days in a row')).toBeDisplayed()
		const week = status().$('[role="list"][aria-label="Last seven days"]')
		await expect(week).toHaveChildren(7)
		const verdicts = [
			'no goals',
			'no goals',
			'1 of 2 goals reached',
			'· 1 goal reached',
			'no goals',
			'· 1 goal reached',
			'limits still to hold',
		]
		for (const [i, verdict] of verdicts.entries()) {
			await expect(
				week.$(`[role="listitem"]:nth-child(${i + 1})`)
			).toHaveAttribute('aria-label', expect.stringContaining(verdict))
		}
		const current = week.$('[aria-current="date"]')
		await hoverForTooltip(current)
		await expect(browser.$('.tooltip')).toHaveText(
			expect.stringContaining('limits still to hold')
		)
	})

	it('celebrates a day with only limits once it is ended', async function () {
		await writeToday([
			'---',
			`day_start: ${today.date}T00:00:00`,
			'---',
			'- [ ] Games',
			'      goal: <1h',
			'      clock: 00:00 - 00:01',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await expect(status()).toHaveText('')

		await endDay()
		await expect(banner('Limit held')).toBeDisplayed()
		await returnToWindow()
		await expect(confetti()).toBeDisplayed()
	})

	it('does not celebrate again when the day ends', async function () {
		await writeToday([
			'---',
			`day_start: ${today.date}T00:00:00`,
			'---',
			'- [ ] Run',
			'      goal: distance 10/10 km',
			'      clock: 00:00 - 00:01',
			'- [ ] Games',
			'      goal: <1h',
			'      clock: 00:00 - 00:01',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		// Reached before the tab opened: shown, not celebrated.
		await expect(banner('Goal of the day reached')).toBeDisplayed()

		await endDay()
		await expect(banner('All 2 goals reached')).toBeDisplayed()
		// Longer than the wait for the last click.
		await browser.pause(1500)
		await returnToWindow()
		assert.strictEqual(await confetti().isExisting(), false)
	})

	it("celebrates yesterday's goals completed by its running clock while closed", async function () {
		await writeToday(['- [ ] Run'])
		// 1h at 23:00, while the plugin was closed.
		await restartWithYesterday([
			'- [ ] Read',
			'      goal: 1h',
			'      clock: 22:00 - now',
		])
		await expect(noticeWith('Goal of the day reached')).toBeDisplayed(
			FIRST_LOOK
		)
		await expect(noticeWith('Goal of the day reached')).toHaveText(
			expect.stringContaining('"Read" · 1h.')
		)
		await returnToWindow()
		await expect(confetti()).toExist()
	})

	it("tells yesterday's limit gone over by its running clock while closed", async function () {
		await writeToday(['- [ ] Run'])
		// Over 1h at 23:01, while the plugin was closed.
		await restartWithYesterday([
			'- [ ] Games',
			'      goal: <1h',
			'      clock: 22:00 - now',
		])
		await expect(noticeWith('Over the limit at 23:01')).toBeDisplayed(
			FIRST_LOOK
		)
	})

	it('tells a goal reached by its running clock while closed, others still open', async function () {
		await writeToday(['- [ ] Run'])
		// 1h at 23:00, while the plugin was closed.
		await restartWithYesterday([
			'- [ ] Read',
			'      goal: 1h',
			'      clock: 22:00 - now',
			'- [ ] Swim',
			'      goal: laps 3/20',
		])
		await expect(noticeWith('Goal reached at 23:00')).toBeDisplayed(FIRST_LOOK)
		await expect(noticeWith('Goal reached at 23:00')).toHaveText(
			expect.stringContaining('"Read" · 1h.')
		)
	})

	it("tells a period's limit gone over while closed, adding its other days", async function () {
		// Only planned, today's note leaves yesterday's day going on.
		await writeToday(['- [ ] Run', '      estimate: 1h'])
		// Both days must be in the period: on 2 January they share only a week.
		const sameYear = dayBefore.date.slice(0, 4) === yesterday.date.slice(0, 4)
		const period = sameYear ? 'year' : 'week'
		await obsidianPage.write(
			dayBefore.path,
			'- [ ] Games\n      clock: 10:00 - 12:00\n'
		)
		// 2h the day before: over 3h at 23:01, while the plugin was closed.
		await restartWithYesterday([
			'- [ ] Games',
			`      goal: <3h @${period}`,
			'      clock: 22:00 - 23:30',
		])
		const notice = noticeWith('limit yesterday at 23:01')
		await expect(notice).toBeDisplayed(FIRST_LOOK)
		await expect(notice).toHaveText(
			expect.stringContaining(
				`Over this ${period}'s limit yesterday at 23:01: "Games" · 3h30m for at most 3h.`
			)
		)
	})

	it('treats the last goal like any other once turned off', async function () {
		const clock = (end: string) => [
			'- [ ] Run',
			'      goal: 1h',
			`      clock: 00:00 - ${end}`,
		]
		await writeToday(clock('00:50'))
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await setCelebrating(false)

		await changeToday(clock('01:00'))
		await expect(noticeWith('Goal reached:')).toBeDisplayed()
		await expect(status()).toHaveText('')
		await returnToWindow()
		assert.strictEqual(await confetti().isExisting(), false)
	})
})
