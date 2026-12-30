import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { selectDailyViewTab } from './support/dailyView'
import { dayNote, isoDateTime } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import {
	closeSettings,
	openSettings,
	resetPluginSettings,
	settingItem,
} from './support/settings'
import { resetVault } from './support/vault'

/**
 * The plan's notices: the day too short for the estimates, and an estimate
 * running out, alone or together with a goal's warning.
 */

const today = dayNote(0)
const pad = (n: number) => String(n).padStart(2, '0')

/** The minute each test starts in: its notes and its clock go by it. */
let start = 0
const from = (minutes: number) => new Date(start + minutes * 60000)
const ago = (minutes: number) => {
	const at = from(-minutes)
	return `${pad(at.getHours())}:${pad(at.getMinutes())}`
}
const note = (minutesLeft: number | null, lines: string[]) =>
	[
		'---',
		`day_start: ${isoDateTime(from(-120))}`,
		...(minutesLeft === null
			? []
			: [`day_end: ${isoDateTime(from(minutesLeft))}`]),
		'---',
		...lines,
	].join('\n')

/**
 * Sets the page's clock this many minutes after the test's start, whatever
 * the test took so far, and lets the plugin look as it does each minute.
 */
async function setMinute(minutes: number) {
	await browser.execute((base) => {
		const known: unknown = Reflect.get(window, 'RealDate')
		const Real = (known ?? Date) as DateConstructor
		Reflect.set(window, 'RealDate', Real)
		const setAt = Real.now()
		const now = () => base + Real.now() - setAt
		const Moved = new Proxy(Real, {
			construct: (target, args: unknown[]) =>
				Reflect.construct(target, args.length ? args : [now()]) as Date,
			get: (target, key): unknown =>
				key === 'now' ? now : Reflect.get(target, key),
		})
		Reflect.set(window, 'Date', Moved)
		window.dispatchEvent(new Event('focus'))
	}, from(minutes).valueOf())
}

/**
 * Only time warns: a note written by a test is a change from outside, as a
 * sync's, and says nothing. A minute at a time, as a longer jump reads as
 * the device waking up, after which the alerts wait for a sync.
 */
async function passTime(after: number, until: number) {
	for (let minute = after + 1; minute <= until; minute++)
		await setMinute(minute)
}

async function restoreTime() {
	await browser.execute(() => {
		const real: unknown = Reflect.get(window, 'RealDate')
		if (real) Reflect.set(window, 'Date', real)
	})
}

/** Writes today's note and opens it, once the alerts have seen it. */
async function openNote(content: string) {
	await browser.executeObsidian(({ plugins }, path) => {
		const { dailyLogs } = plugins.obsidianTaskTimeTracker
		Reflect.set(window, 'noteSeen', false)
		const stop = dailyLogs.onChange((change) => {
			if (change?.path !== path) return
			if (!change.log?.tasks.some((task) => task.estimates.length)) return
			Reflect.set(window, 'noteSeen', true)
			stop()
		})
	}, today.path)
	await obsidianPage.write(today.path, content)
	await obsidianPage.openFile(today.path)
	await browser.waitUntil(
		() =>
			browser.executeObsidian(
				({ plugins }, path) =>
					Reflect.get(window, 'noteSeen') === true &&
					// The wait for sync after a start, which any change prolongs.
					plugins.obsidianTaskTimeTracker.goalWatch.paths.includes(path),
				today.path
			),
		{ timeout: 20000, timeoutMsg: 'the alerts never looked at the note' }
	)
}

/** The sounds asked for, though the specs keep them off. */
async function recordSounds() {
	await browser.executeObsidian(({ plugins }) => {
		const { sounds } = plugins.obsidianTaskTimeTracker
		const played: string[] = []
		Object.assign(window, { playedSounds: played })
		sounds.play = (chain) => {
			if (chain[0]) played.push(chain[0])
		}
	})
}

function playedSounds(): Promise<string[]> {
	return browser.execute(
		() => (window as unknown as { playedSounds: string[] }).playedSounds
	)
}

async function waitForNoNotice(text: string) {
	await browser.waitUntil(
		() =>
			browser.execute(
				(text) =>
					!Array.from(document.querySelectorAll('.notice')).some((notice) =>
						notice.textContent?.includes(text)
					),
				text
			),
		{ timeoutMsg: `the notice "${text}" stayed` }
	)
}

async function topModal() {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

describe('plan warnings', function () {
	beforeEach(async function () {
		await browser.executeObsidian(({ app }) => {
			app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
			document
				.querySelectorAll<HTMLElement>('.notice button')
				.forEach((button) => {
					if (button.textContent === 'Dismiss') button.click()
				})
		})
		await resetVault()
		await recordSounds()
		start = Math.floor(Date.now() / 60000) * 60000
	})

	afterEach(async function () {
		await restoreTime()
		await resetPluginSettings()
		await browser.executeObsidian(({ plugins }) => {
			Reflect.deleteProperty(plugins.obsidianTaskTimeTracker.sounds, 'play')
		})
	})

	it('warns of an estimate running out, together with a goal, and raises it', async function () {
		// Without an end of day, which would end the day for limits. The day
		// may then be short, depending on when the test runs.
		await browser.executeObsidian(({ plugins }) => {
			plugins.obsidianTaskTimeTracker.settings.warnDayShort = false
		})
		await openNote(
			note(null, [
				'- [ ] Social media',
				'      goal: <25m',
				'      estimate: 25m',
				`      clock: ${ago(15)} - now`,
			])
		)
		assert.deepStrictEqual(await playedSounds(), [])
		// 80% of 25m leaves 5 minutes, as the warning before the limit does.
		await passTime(0, 5)
		const estimate = noticeWith('5m left of your estimate:')
		await expect(estimate).toBeDisplayed()
		await expect(estimate).toHaveText(expect.stringContaining('20m of 25m.'))
		const goal = noticeWith('20m of at most 25m.')
		await expect(goal).toBeDisplayed()
		// One sound for both, the estimate's.
		assert.deepStrictEqual(await playedSounds(), ['pinch-of-sand'])

		await clickNoticeButton(estimate, 'Raise by 15m')
		await browser.waitUntil(
			async () =>
				(await obsidianPage.read(today.path)).includes('estimate: 40m'),
			{ timeoutMsg: 'the estimate was not raised' }
		)
		await waitForNoNotice('left of your estimate:')
		await expect(goal).toBeDisplayed()

		// The goal's warning follows the time, until its limit is gone over.
		await passTime(5, 7)
		const later = noticeWith('22m of at most 25m.')
		await expect(later).toHaveText(expect.stringContaining('3m left:'))
		await expect(later.$('button=Stop clock')).toBeDisplayed()
		assert.deepStrictEqual(await playedSounds(), ['pinch-of-sand'])
		await passTime(7, 11)
		await expect(noticeWith('Over the limit:')).toHaveText(
			expect.stringContaining('26m for at most 25m.')
		)
		await waitForNoNotice('of at most 25m.')
	})

	it('counts an estimate down in its notice, and past it, until dismissed', async function () {
		await browser.executeObsidian(({ plugins }) => {
			plugins.obsidianTaskTimeTracker.settings.warnDayShort = false
		})
		await openNote(
			note(null, [
				'- [ ] Write report',
				'      estimate: 25m',
				`      clock: ${ago(15)} - now`,
			])
		)
		await passTime(0, 5)
		await expect(noticeWith('5m left of your estimate:')).toHaveText(
			expect.stringContaining('20m of 25m.')
		)
		await passTime(5, 7)
		await expect(noticeWith('3m left of your estimate:')).toHaveText(
			expect.stringContaining('22m of 25m.')
		)
		await passTime(7, 11)
		const reached = noticeWith('Estimate reached:')
		await expect(reached).toHaveText(expect.stringContaining('26m of 25m.'))
		await expect(reached.$('button=Raise by 15m')).toBeDisplayed()
		assert.deepStrictEqual(await playedSounds(), ['pinch-of-sand'])

		await clickNoticeButton(reached, 'Dismiss')
		await waitForNoNotice('Estimate reached:')
		await passTime(11, 12)
		await waitForNoNotice('Estimate reached:')
	})

	it('keeps a notice while the day is too short, until the plan fits', async function () {
		await openNote(note(60, ['- [ ] Write report', '      estimate: 50m']))
		await passTime(0, 20)
		await expect(noticeWith('Your day is 10m too short:')).toHaveText(
			expect.stringContaining('50m left to do, 40m left in the day.')
		)
		assert.deepStrictEqual(await playedSounds(), ['falling-sand'])

		// The next minutes change its figures, without another sound.
		await passTime(20, 25)
		await expect(noticeWith('Your day is 15m too short:')).toBeDisplayed()
		assert.deepStrictEqual(await playedSounds(), ['falling-sand'])

		await obsidianPage.write(
			today.path,
			note(60, ['- [ ] Write report', '      estimate: 30m'])
		)
		await waitForNoNotice('too short:')
	})

	it('opens the plan from the notice of a day too short', async function () {
		await openNote(note(60, ['- [ ] Write report', '      estimate: 50m']))
		await passTime(0, 20)
		await clickNoticeButton(noticeWith('too short:'), 'Open plan')
		await expect(browser.$('.hourglass')).toBeDisplayed()
	})

	it('shortens the estimates from the notice of a day too short', async function () {
		await openNote(
			note(60, [
				'- [ ] Write report',
				'      estimate: 40m',
				'- [ ] Email',
				'      estimate: 20m',
			])
		)
		await passTime(0, 25)
		const notice = noticeWith('Your day is 25m too short:')
		await expect(notice.$('.task-time-tracker-notice-buttons')).toHaveChildren(
			4
		)
		await clickNoticeButton(notice, 'Shorten estimates')
		// 35m left, 5 of them kept free: half of each estimate.
		await expect(
			noticeWith('Shortened 2 estimates by 30m in all.')
		).toBeDisplayed()
		await waitForNoNotice('too short:')
		const lines = (await obsidianPage.read(today.path)).split('\n')
		assert.deepStrictEqual(lines.slice(-4), [
			'- [ ] Write report',
			'      estimate: 20m',
			'- [ ] Email',
			'      estimate: 10m',
		])

		await clickNoticeButton(noticeWith('Shortened 2 estimates'), 'Undo')
		await browser.waitUntil(
			async () =>
				(await obsidianPage.read(today.path)).includes('estimate: 40m'),
			{ timeoutMsg: 'the estimates were not restored' }
		)
	})

	it('ends the day later from the notice of a day too short', async function () {
		await openNote(note(60, ['- [ ] Write report', '      estimate: 50m']))
		const written = await obsidianPage.read(today.path)
		await passTime(0, 20)
		await clickNoticeButton(noticeWith('too short:'), 'End day later')
		// 50m to do and 5 spare, from minute 20.
		await expect(
			noticeWith(`End of day planned at ${ago(-75)}.`)
		).toBeDisplayed()
		await waitForNoNotice('too short:')
		assert.strictEqual(await obsidianPage.read(today.path), written)

		await clickNoticeButton(noticeWith('End of day planned at'), 'Undo')
		await expect(noticeWith('Undid: end of day planned at')).toBeDisplayed()
	})

	it('gives two hours to a day started after its usual end', async function () {
		// Later than any usual end of the vault, whenever the test runs.
		start = new Date(start).setHours(23, 10, 0, 0)
		await setMinute(0)
		await obsidianPage.write(
			today.path,
			[
				'---',
				`day_start: ${isoDateTime(from(-10))}`,
				'---',
				'- [ ] Write report',
				'      estimate: 1h',
			].join('\n')
		)
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:open-plan-tab'
		)
		const field = browser.$('input[aria-label="End of day"]')
		await expect(field).toHaveValue('01:00')
		await expect(browser.$('.hourglass')).toHaveText(
			expect.stringContaining('1h 50m left')
		)

		// Leaving the field as it is sets no end of day.
		await browser.execute(
			(el) => {
				const input = el as unknown as HTMLInputElement
				input.focus()
				input.blur()
				// A window without the focus sends no blur of its own.
				input.dispatchEvent(new FocusEvent('blur'))
			},
			await field.getElement()
		)
		await expect(field).toHaveValue('01:00')
		const ends = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.plannedDayBounds
		)
		assert.deepStrictEqual(ends, [])
	})

	it('gives two hours to a day not begun, or found past the default end', async function () {
		// No note of the vault has an end of day: it is 18:00.
		start = new Date(start).setHours(20, 0, 0, 0)
		await setMinute(0)
		const lines = ['- [ ] Write report', '      estimate: 1h']
		await obsidianPage.write(today.path, lines.join('\n'))
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:open-plan-tab'
		)
		const field = browser.$('input[aria-label="End of day"]')
		const hourglass = browser.$('.hourglass')
		await expect(field).toHaveValue('22:00')
		await expect(hourglass).toHaveText(expect.stringContaining('2h 00m left'))

		// Begun at 14:00, it is past its end too: found so at 20:30.
		await setMinute(30)
		await obsidianPage.write(
			today.path,
			['---', `day_start: ${isoDateTime(from(-360))}`, '---', ...lines].join(
				'\n'
			)
		)
		await expect(browser.$('.plan-bounds')).toHaveText(
			expect.stringContaining('14:00')
		)
		await expect(field).toHaveValue('22:30')

		// Kept: it does not follow the time.
		await setMinute(60)
		await expect(hourglass).toHaveText(expect.stringContaining('1h 30m left'))
		await expect(field).toHaveValue('22:30')
	})

	it('gives a task estimate warnings of its own', async function () {
		await openNote(note(180, ['- [ ] Read papers', '      estimate: 2h']))
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:open-plan-tab'
		)
		await selectDailyViewTab('Plan')
		const actions = browser.$(
			'button[aria-label="Estimate actions for Read papers"]'
		)
		await expect(actions).toBeDisplayed()
		await actions.click()
		const item = browser.$('.menu-item*=Estimate warnings…')
		await expect(item).toBeDisplayed()
		await item.click()
		const modal = await topModal()
		await expect(modal.$('.modal-title')).toHaveText(
			'Estimate warnings of Read papers'
		)
		const mode = modal.$('select[aria-label="Warnings"]')
		await expect(mode.$('option[value="default"]')).toHaveText(
			'Default (at 80%)'
		)
		await expect(modal.$('button*=Pinch of sand')).toHaveText(
			'Default (Pinch of sand)'
		)
		await mode.selectByVisibleText('Custom')
		const first = modal.$('input[aria-label="Warning 1"]')
		await expect(first).toHaveValue('80')
		await modal.$('button[aria-label="Decrease"]').click()
		await expect(first).toHaveValue('75')
		await modal.$('button=Save').click()
		await browser.waitUntil(
			async () => !(await browser.$('.modal').isExisting()),
			{ timeoutMsg: 'the dialog stayed open' }
		)
		const saved = await browser.executeObsidian(
			({ plugins }) =>
				plugins.obsidianTaskTimeTracker.settings.taskEstimateWarnings
		)
		assert.deepStrictEqual(saved, [
			{ name: 'Read papers', thresholds: [{ unit: 'percent', value: 75 }] },
		])
	})

	it('sets the general warnings and the sounds in the settings', async function () {
		await browser.executeObsidian(({ plugins }) => {
			plugins.obsidianTaskTimeTracker.settings.playSounds = true
		})
		const mainWindow = await browser.getWindowHandle()
		try {
			await openSettings()
			await expect(
				settingItem('Day too short').$('button=Falling sand')
			).toBeDisplayed()
			const button = settingItem('Warnings before an estimate runs out').$(
				'button'
			)
			await expect(button).toHaveText('at 80%')
			await button.click()
			const modal = await topModal()
			await expect(modal.$('.modal-title')).toHaveText(
				'Warnings before an estimate runs out'
			)
			await expect(modal.$('button=Pinch of sand')).toBeDisplayed()
			await modal.$('button[aria-label="Increase"]').click()
			await expect(modal.$('input[aria-label="Warning 1"]')).toHaveValue('85')
			await modal.$('button=Save').click()
			await expect(button).toHaveText('at 85%')
		} finally {
			await closeSettings(mainWindow)
		}
	})
})
