import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { TEST_IDS } from '../../src/app/kit/testIds'
import { openDailyView, selectDailyViewTab } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { typeTime } from './support/timePrompt'
import { resetVault } from './support/vault'

/**
 * Reaching the last goal of the day: confetti once the window has the focus,
 * a notice unless the Goals tab shows the day, and a line in that tab.
 */

const today = dayNote(0)

const confetti = () => browser.$(`[data-testid="${TEST_IDS.confetti}"]`)
const status = () => browser.$('[role="tabpanel"] [role="status"]')
const increase = (title: string) =>
	browser.$(`button[aria-label="Increase ${title}"]`)
const result = (title: string) =>
	browser.$(`input[aria-label="Result of ${title}"]`)

async function writeToday(lines: string[]) {
	await obsidianPage.write(today.path, `${lines.join('\n')}\n`)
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
			'- [ ] Snacks',
			'      [goal::cookies 2/<2]',
			'- [ ] Run',
			'      [goal::distance 9/10 km]',
			'- [ ] Read',
			'      [goal::pages 29/30]',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		// Without headings the three cards fit above Obsidian's status bar.
		const groupBy = browser.$('select[aria-label="Group goals by"]')
		await groupBy.selectByVisibleText('None')
		await expect(groupBy).toHaveValue('none')
		await expect(status()).toHaveText('')

		await increase('Run · distance').click()
		await expect(result('Run · distance')).toHaveValue('10')
		await expect(status()).toHaveText('')

		await increase('Read · pages').click()
		await expect(result('Read · pages')).toHaveValue('30')
		await expect(status()).toHaveText(
			/^🎉 All 2 goals reached\s+Stay under your limit$/
		)
		// The line says it already.
		assert.strictEqual(await countNotices('goals reached'), 0)

		// The confetti waited for the window to be looked at, then goes away.
		assert.strictEqual(await confetti().isExisting(), false)
		await returnToWindow()
		await expect(confetti()).toBeDisplayed()
		await confetti().waitForExist({ reverse: true })

		await increase('Snacks · cookies').click()
		await expect(result('Snacks · cookies')).toHaveValue('3')
		await expect(status()).toHaveText('')
	})

	it('tells it in a notice when the Goals tab is not shown', async function () {
		await writeToday(['- [ ] Run', '      [goal::distance 9/10 km]'])
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		await writeToday(['- [ ] Run', '      [goal::distance 10/10 km]'])
		const notice = noticeWith('Goal of the day reached')
		await expect(notice).toHaveText(
			expect.stringContaining(
				'🎉 Goal of the day reached: "Run" · distance 10/10 km.'
			)
		)
		await clickNoticeButton(notice, 'Dismiss')
		await notice.waitForExist({ reverse: true })

		await selectDailyViewTab('Goals')
		await expect(status()).toHaveText('🎉 Goal of the day reached')
	})

	it('celebrates a day with only limits once it is ended', async function () {
		await writeToday([
			'---',
			`day_start: ${today.date}T00:00:00`,
			'---',
			'- [ ] Games',
			'      [goal::<1h]',
			`      [clock::${today.date}T00:00:00--${today.date}T00:01:00]`,
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await expect(status()).toHaveText('')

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
		await expect(status()).toHaveText('🎉 Limit held')
		await returnToWindow()
		await expect(confetti()).toBeDisplayed()
	})

	it('treats the last goal like any other once turned off', async function () {
		const clock = (end: string) => [
			'- [ ] Run',
			'      [goal::1h]',
			`      [clock::${today.date}T00:00:00--${today.date}T${end}:00]`,
		]
		await writeToday(clock('00:50'))
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await setCelebrating(false)

		await writeToday(clock('01:00'))
		await expect(noticeWith('Goal reached:')).toBeDisplayed()
		await expect(status()).toHaveText('')
		await returnToWindow()
		assert.strictEqual(await confetti().isExisting(), false)
	})
})
