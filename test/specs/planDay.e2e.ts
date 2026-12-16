import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { TEST_IDS } from '../../src/app/kit/testIds'
import { restoreTimeOfDay, setTimeOfDay } from './support/clock'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { typeTime } from './support/timePrompt'
import { resetVault } from './support/vault'

/**
 * Plan my day and Replan on the Timeline: the free time until the Plan until
 * line, the proposal and what accepting it writes. Now is 12:02. At 60 px
 * per hour the snap step is 15 minutes, 15 px.
 */

/** Nothing slipped: Report was started, Call is still ahead. */
const TO_PLAN = [
	'- [ ] Report',
	'      plan: 09:00 - 10:30',
	'      clock: 09:20 - 10:05',
	'- [ ] Call',
	'      plan: 13:00 - 13:30',
	'- [ ] Letters',
	'- [ ] Invoices',
	'      goal: 2h',
	'      clock: 08:00 - 08:45',
	'',
].join('\n')

/** Report slipped, Email is partly done, Call is still ahead. */
const SLIPPED = [
	'- [ ] Report',
	'      plan: 09:00 - 10:30',
	'- [ ] Email',
	'      plan: 11:00 - 11:30',
	'      clock: 11:00 - 11:15',
	'- [ ] Call',
	'      plan: 13:00 - 13:30',
	'- [ ] Letters',
	'',
].join('\n')

const labelled = (label: string) => browser.$(`[aria-label="${label}"]`)
const planLane = () => browser.$(`[data-testid="${TEST_IDS.timelinePlanLane}"]`)
const view = (title: string) => browser.$(`section*=${title}`)
const until = (time: string) =>
	labelled(`Plan until ${time}, drag or click to change`)
const summary = (text: string) => browser.$(`span=${text}`)

/** Every row of the selection, in order: what it says, and if it is ticked. */
async function expectRows(title: string, rows: [string, boolean][]) {
	const list = view(title).$('ul')
	await expect(list).toHaveChildren(rows.length)
	for (const [index, [label, ticked]] of rows.entries()) {
		const box = list.$(`li:nth-child(${index + 1}) input`)
		await expect(box).toHaveAttribute('aria-label', label)
		if (ticked) await expect(box).toBeSelected()
		else assert.strictEqual(await box.isSelected(), false, `${label} is ticked`)
	}
}

async function waitForChange(before: string, path: string) {
	await browser.waitUntil(
		async () => (await obsidianPage.read(path)) !== before,
		{ timeoutMsg: `${path} was not rewritten` }
	)
	return obsidianPage.read(path)
}

async function setPlanUntil(minutes: number | null) {
	await browser.executeObsidian(async ({ plugins }, minutes) => {
		const plugin = plugins.obsidianTaskTimeTracker
		plugin.settings.planUntil = minutes
		await plugin.saveSettings()
	}, minutes)
}

/** Open today's note at 60 px per hour, 08:00 at the top of the view. */
async function openToday(content: string) {
	const { path, date } = dayNote(0)
	await obsidianPage.write(path, content)
	await browser.executeObsidian(
		async ({ plugins }, path, date) => {
			const plugin = plugins.obsidianTaskTimeTracker
			const top = new Date(`${date}T08:00:00`).valueOf()
			plugin.settings.timelineViews = { [path]: { zoom: 60, top } }
			await plugin.saveSettings()
		},
		path,
		date
	)
	await obsidianPage.openFile(path)
	await openDailyView('Timeline')
	return path
}

async function drag(label: string, by: number, y = 0) {
	const target = await labelled(label).getElement()
	await browser.execute((el) => el.scrollIntoView({ block: 'center' }), target)
	await browser
		.action('pointer', { parameters: { pointerType: 'mouse' } })
		.move({ origin: target, y })
		.down()
		.move({ origin: 'pointer', y: by })
		.up()
		.perform()
}

describe('planning my day and replanning', function () {
	beforeEach(async function () {
		await resetVault()
		await browser.executeObsidian(({ app }) => {
			// A fresh view: an open one keeps its scroll and its layout.
			app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
			app.saveLocalStorage('task-time-tracker-timeline-layout', null)
			app.saveLocalStorage('task-time-tracker-timeline-layer', null)
		})
		await setPlanUntil(20 * 60)
		await setTimeOfDay('12:02')
	})

	afterEach(async function () {
		await restoreTimeOfDay()
		await setPlanUntil(null)
	})

	it('plans the tasks not scheduled in the free gaps, as one undoable write', async function () {
		const path = await openToday(TO_PLAN)
		// 12:02 to 20:00 without the 30 minutes of Call.
		await expect(
			summary('7h 28m free until 20:00 · 2h 00m planned')
		).toBeDisplayed()
		await browser.$('button=Plan my day').click()
		// Call leaves 55 minutes before it: enough for Letters alone.
		await expectRows('Plan my day', [
			['Letters · 30m → 12:05–12:35', true],
			['Invoices · 1h 15m → 13:30–14:45', true],
		])
		await expect(labelled('Proposed: Letters, 12:05 to 12:35')).toBeDisplayed()
		await expect(labelled('Proposed: Invoices, 13:30 to 14:45')).toBeDisplayed()
		// 30 minutes and 1h 15m less.
		await expect(
			summary('5h 43m free until 20:00 · 3h 45m planned')
		).toBeDisplayed()
		assert.strictEqual(await obsidianPage.read(path), TO_PLAN)

		await browser.$('button=Accept').click()
		await expect(labelled('Planned: Letters, 12:05 to 12:35')).toBeDisplayed()
		await view('Plan my day').waitForExist({ reverse: true })
		const planned = await waitForChange(TO_PLAN, path)
		assert.strictEqual(
			planned,
			TO_PLAN.replace(
				'- [ ] Letters',
				'- [ ] Letters\n      plan: 12:05 - 12:35'
			).replace(
				'      clock: 08:00',
				'      plan: 13:30 - 14:45\n      clock: 08:00'
			)
		)

		await clickNoticeButton(noticeWith('Planned 2 tasks'), 'Undo')
		await expect(browser.$('button=Plan my day')).toBeDisplayed()
		assert.strictEqual(await waitForChange(planned, path), TO_PLAN)
	})

	it('replans the slots that slipped, following the selection', async function () {
		const path = await openToday(SLIPPED)
		await browser.$('button=Replan').click()
		await expectRows('Replan', [
			['Report · 09:00–10:30 → 13:30–15:00', true],
			['Call · 13:00–13:30', false],
			['Letters · new', false],
		])
		await expect(labelled('Proposed: Report, 13:30 to 15:00')).toBeDisplayed()
		await expect(labelled('Planned: Call, 13:00 to 13:30')).toBeDisplayed()

		await browser.$('button=Select all').click()
		await expectRows('Replan', [
			['Report · 09:00–10:30 → 12:05–13:35', true],
			['Call · 13:00–13:30 → 13:35–14:05', true],
			['Letters · 30m → 14:05–14:35', true],
		])
		await browser.$('button=Deselect all').click()
		await expect(labelled('Planned: Report, 09:00 to 10:30')).toBeDisplayed()
		await expect(browser.$('button=Accept')).toBeDisabled()

		await labelled('Report · 09:00–10:30').click()
		await labelled('Letters · new').click()
		await expectRows('Replan', [
			['Report · 09:00–10:30 → 13:30–15:00', true],
			['Call · 13:00–13:30', false],
			['Letters · 30m → 12:05–12:35', true],
		])
		await browser.$('button=Accept').click()
		await expect(labelled('Planned: Report, 13:30 to 15:00')).toBeDisplayed()
		const replanned = await waitForChange(SLIPPED, path)
		assert.strictEqual(
			replanned,
			SLIPPED.replace('plan: 09:00 - 10:30', 'plan: 13:30 - 15:00').replace(
				'- [ ] Letters',
				'- [ ] Letters\n      plan: 12:05 - 12:35'
			)
		)
		await clickNoticeButton(
			noticeWith('Planned 1 task, moved 1 planned slot'),
			'Undo'
		)
		await expect(browser.$('button=Replan')).toBeDisplayed()
		assert.strictEqual(await waitForChange(replanned, path), SLIPPED)
	})

	it('moves, resizes and removes a proposed slot without writing it', async function () {
		const path = await openToday(TO_PLAN)
		await browser.$('button=Plan my day').click()
		const proposed = 'Proposed: Letters, 12:05 to 12:35'
		await expect(labelled(proposed)).toBeDisplayed()
		// 15:05 snaps to the quarter. Invoices needs more than the 55 minutes
		// left before Call, and stays after it.
		await drag(proposed, 180)
		const moved = 'Proposed: Letters, 15:00 to 15:30'
		await expect(labelled(moved)).toBeDisplayed()
		// 13 px below the middle of 30 px is its bottom edge.
		await drag(moved, 30, 13)
		await expectRows('Plan my day', [
			['Letters · 30m → 15:00–16:00', true],
			['Invoices · 1h 15m → 13:30–14:45', true],
		])

		await labelled('Proposed: Invoices, 13:30 to 14:45').click()
		await browser.$('.menu').$('.menu-item*=Remove from the plan').click()
		await expectRows('Plan my day', [
			['Letters · 30m → 15:00–16:00', true],
			['Invoices · 1h 15m left of its goal · new', false],
		])
		// Report, Call and Letters.
		await expect(planLane()).toHaveChildren(3)
		assert.strictEqual(await obsidianPage.read(path), TO_PLAN)

		await browser.$('button=Accept').click()
		await expect(labelled('Planned: Letters, 15:00 to 16:00')).toBeDisplayed()
		assert.strictEqual(
			await waitForChange(TO_PLAN, path),
			TO_PLAN.replace(
				'- [ ] Letters',
				'- [ ] Letters\n      plan: 15:00 - 16:00'
			)
		)
	})

	it('moves a proposed slot with the keyboard, then cancels', async function () {
		const path = await openToday(TO_PLAN)
		await browser.$('button=Plan my day').click()
		const slot = await labelled(
			'Proposed: Letters, 12:05 to 12:35'
		).getElement()
		await browser.execute((el) => el.focus(), slot)
		await browser.keys('ArrowDown')
		const moved = 'Proposed: Letters, 12:15 to 12:45'
		await expect(labelled(moved)).toBeFocused()
		await expect(labelled('Letters · 30m → 12:15–12:45')).toBeDisplayed()

		await browser.$('button=Cancel').click()
		await expect(browser.$('button=Plan my day')).toBeDisplayed()
		await expect(view('Not scheduled')).toBeDisplayed()
		// Report and Call alone.
		await expect(planLane()).toHaveChildren(2)
		assert.strictEqual(await obsidianPage.read(path), TO_PLAN)
	})

	it('says what does not fit before the Plan until line, dragged or typed', async function () {
		await setPlanUntil(15 * 60)
		const path = await openToday(TO_PLAN)
		await browser.$('button=Plan my day').click()
		await expect(labelled('Proposed: Invoices, 13:30 to 14:45')).toBeDisplayed()
		// One hour earlier, only Letters fits.
		await drag('Plan until 15:00, drag or click to change', -60)
		await expect(until('14:00')).toBeDisplayed()
		await expectRows('Plan my day', [
			['Letters · 30m → 12:05–12:35', true],
			['Invoices · 1h 15m · does not fit', true],
		])
		await expect(view('Plan my day').$('[role="status"]')).toHaveText(
			'1 does not fit before 14:00 and stays as it is'
		)

		await until('14:00').click()
		const modal = browser.$('.modal')
		await expect(modal.$('.modal-title')).toHaveText('Until when to plan?')
		await typeTime(modal, '18:30')
		await modal.$('button=OK').click()
		await expect(until('18:30')).toBeExisting()
		await expect(labelled('Proposed: Invoices, 13:30 to 14:45')).toBeDisplayed()
		// It is no end of day, and the note does not hold it.
		assert.strictEqual(await obsidianPage.read(path), TO_PLAN)

		// Kept for another day, which is planned from 09:00.
		const tomorrow = dayNote(1)
		await obsidianPage.write(tomorrow.path, '- [ ] Letters\n')
		await obsidianPage.openFile(tomorrow.path)
		await expect(summary('9h 30m free until 18:30')).toBeDisplayed()
		await browser.$('button=Plan my day').click()
		await expect(labelled('Proposed: Letters, 09:00 to 09:30')).toBeDisplayed()
	})

	it('starts from the usual end of day', async function () {
		await setPlanUntil(null)
		// The median of 18:00, 19:00 and 21:30.
		for (const [index, end] of ['18:00', '21:30', '19:00'].entries()) {
			const { path, date } = dayNote(index - 3)
			await obsidianPage.write(
				path,
				`---\nday_end: ${date}T${end}:00\n---\n- [x] Walk\n`
			)
		}
		await openToday(TO_PLAN)
		await expect(until('19:00')).toBeExisting()
		await expect(
			summary('6h 28m free until 19:00 · 2h 00m planned')
		).toBeDisplayed()
	})
})
