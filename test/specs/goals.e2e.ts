import assert from 'node:assert'
import process from 'node:process'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView, selectDailyViewTab } from './support/dailyView'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { typeTime } from './support/timePrompt'
import { hoverForTooltip, tap, waitForNoTooltip } from './support/tooltip'
import { expectIcon, pickIconBySearch } from './support/icons'
import { resetVault, writeOnDevice } from './support/vault'

/**
 * The Goals tab: cards with rings over today's note, edited through their
 * steppers, fields and menu, suggested cards, and the Set goal… command.
 * Each test asserts the exact goal lines written.
 */

const today = dayNote(0)
const yesterday = dayNote(-1)

async function writeNote(path: string, lines: string[]): Promise<string> {
	const content = `${lines.join('\n')}\n`
	await obsidianPage.write(path, content)
	return content
}

async function openGoals() {
	await obsidianPage.openFile(today.path)
	await openDailyView('Goals')
}

async function waitForChange(before: string): Promise<string> {
	await browser.waitUntil(
		async () => (await obsidianPage.read(today.path)) !== before,
		{ timeoutMsg: `${today.path} was not rewritten` }
	)
	return obsidianPage.read(today.path)
}

/** The goal lines of the note, in order. */
function goalLines(content: string): string[] {
	return content.split('\n').filter((line) => line.includes(' goal:'))
}

/** Leave the sandbox settings as found: deleting a goal dismisses its suggestion. */
async function clearDismissals() {
	await browser.executeObsidian(async ({ plugins }) => {
		plugins.obsidianTaskTimeTracker.settings.dismissedGoalSuggestions = []
		await plugins.obsidianTaskTimeTracker.saveSettings()
	})
}

const card = (title: string) =>
	browser.$(`[role="listitem"][aria-label="${title}"]`)

const field = (label: string) => browser.$(`input[aria-label="${label}"]`)

/** The texts of the notices on screen. */
function noticeTexts(): Promise<string[]> {
	return browser.execute(() =>
		Array.from(
			document.querySelectorAll('.notice'),
			(notice) => notice.textContent ?? ''
		)
	)
}

/** Type into a card field and commit it with Enter. */
async function typeInto(input: ChainablePromiseElement, value: string) {
	// Through the DOM: WebDriver scrolls a field only to the window's bottom
	// edge, under the status bar, which then takes the click (CI, 2026-12-04).
	await browser.execute(
		(el) => el.scrollIntoView({ block: 'center' }),
		await input.getElement()
	)
	await input.click()
	// One chord only: on Linux, Meta+A types an "a" over the selection that
	// Control+A made. Obsidian runs on this machine, so its platform is ours.
	await browser.keys([process.platform === 'darwin' ? 'Meta' : 'Control', 'a'])
	await browser.keys([...value, 'Enter'])
}

/** toHaveStyle cannot: WebdriverIO reads an opacity as a number, typed a string. */
async function expectOpacity(element: ChainablePromiseElement, opacity: 0 | 1) {
	const read = async () =>
		Number((await element.getCSSProperty('opacity')).value)
	await browser.waitUntil(async () => (await read()) === opacity, {
		timeoutMsg: `the opacity did not become ${opacity}`,
	})
	assert.strictEqual(await read(), opacity)
}

/** The modal on top of the stack, once it holds a picker or prompt. */
async function topModal() {
	await browser.waitUntil(
		async () => (await browser.$$('.modal-container').getElements()).length > 0
	)
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

describe('goals tab', function () {
	beforeEach(async function () {
		await resetVault()
	})

	it('announces a goal reached even with the daily view closed', async function () {
		const openViews = await browser.executeObsidian(({ app }) => {
			app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
			return app.workspace.getLeavesOfType('task-time-tracker-daily-view')
				.length
		})
		assert.strictEqual(openViews, 0)

		await writeNote(today.path, [
			'- [ ] Run',
			'      goal: 1h',
			'      clock: 07:00 - 07:50',
		])
		// The plugin has seen the note at 50m once the metadata cache has it.
		await browser.waitUntil(() =>
			browser.executeObsidian(
				({ app }, path) =>
					(app.metadataCache.getCache(path)?.listItems?.length ?? 0) > 0,
				today.path
			)
		)
		// The clock now ends at 08:00: 1h, the goal is reached.
		await writeOnDevice(
			today.path,
			`${['- [ ] Run', '      goal: 1h', '      clock: 07:00 - 08:00'].join(
				'\n'
			)}\n`
		)
		await expect(noticeWith('Goal reached:')).toBeDisplayed()
		await expect(noticeWith('Goal reached:')).toHaveText(
			expect.stringContaining('Goal reached: "Run" · 1h.')
		)
	})

	it('tells nothing of a goal reached in a note written from outside', async function () {
		await writeNote(today.path, [
			'- [ ] Run',
			'      goal: 1h',
			'      clock: 07:00 - 07:50',
		])
		await openGoals()
		const ring = card('Run · time').$('[role="img"]')
		await expect(ring).toHaveAttribute('aria-label', '83% of the target')

		// A sync bringing the clock to 08:00: reached on another device.
		await writeNote(today.path, [
			'- [ ] Run',
			'      goal: 1h',
			'      clock: 07:00 - 08:00',
		])
		await expect(ring).toHaveAttribute('aria-label', '100% of the target, done')
		const texts = await noticeTexts()
		assert.deepStrictEqual(
			texts.filter((text) => text.includes('Goal reached')),
			[]
		)
	})

	it('records results with the steppers and fields, and edits targets', async function () {
		let content = await writeNote(today.path, [
			'- [ ] Run #sport',
			'      goal: 1h',
			'      goal: distance 8/10 km',
			'      goal: speed /12 km/h',
			'      clock: 07:00 - 07:50',
		])
		await openGoals()

		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(3)
		// The time goal counts the clocks: 50m of 1h, read-only.
		await expect(
			browser.$('[aria-label="Time spent on Run · time"]')
		).toHaveText('50m')
		await expect(field('Result of Run · distance')).toHaveValue('8')
		await expect(card('Run · distance').$('[role="img"]')).toHaveAttribute(
			'aria-label',
			'80% of the target'
		)

		await card('Run · distance')
			.$('button[aria-label="Increase Run · distance"]')
			.click()
		content = await waitForChange(content)
		assert.deepStrictEqual(goalLines(content), [
			'      goal: 1h',
			'      goal: distance 9/10 km',
			'      goal: speed /12 km/h',
		])
		await expect(field('Result of Run · distance')).toHaveValue('9')

		await typeInto(field('Result of Run · distance'), '10')
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[1], '      goal: distance 10/10 km')
		await expect(card('Run · distance').$('[role="img"]')).toHaveAttribute(
			'aria-label',
			'100% of the target, done'
		)

		// A + or - adds to the value instead of replacing it.
		await typeInto(field('Result of Run · distance'), '+2,5')
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[1], '      goal: distance 12.5/10 km')
		await expect(field('Result of Run · distance')).toHaveValue('12.5')

		// Plain numbers open the numeric keyboard, durations the text one.
		await expect(field('Target of Run · speed')).toHaveAttribute(
			'inputmode',
			'decimal'
		)
		await typeInto(field('Target of Run · speed'), '14')
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[2], '      goal: speed /14 km/h')
		await expect(field('Target of Run · speed')).toHaveValue('14')
		await typeInto(field('Target of Run · speed'), '-2')
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[2], '      goal: speed /12 km/h')
		await expect(field('Target of Run · speed')).toHaveValue('12')

		// The arrows step the field; Enter writes what they reached.
		await field('Target of Run · speed').click()
		await browser.keys(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown'])
		await expect(field('Target of Run · speed')).toHaveValue('14')
		await browser.keys(['Enter'])
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[2], '      goal: speed /14 km/h')
		// A result steps by its finest decimal: 12.5 goes down by 0.1.
		await field('Result of Run · distance').click()
		await browser.keys(['ArrowDown'])
		await expect(field('Result of Run · distance')).toHaveValue('12.4')
		await browser.keys(['Enter'])
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[1], '      goal: distance 12.4/10 km')

		await expect(field('Target of Run · time')).toHaveAttribute('type', 'text')
		await typeInto(field('Target of Run · time'), '90')
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[0], '      goal: 1h30m')
		await expect(field('Target of Run · time')).toHaveValue('1h30m')
		await typeInto(field('Target of Run · time'), '+30m')
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[0], '      goal: 2h')
		await expect(field('Target of Run · time')).toHaveValue('2h')
		// The arrows step a time target by 5 minutes.
		await field('Target of Run · time').click()
		await browser.keys(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown'])
		await expect(field('Target of Run · time')).toHaveValue('2h10m')
		await browser.keys(['Enter'])
		content = await waitForChange(content)
		assert.strictEqual(goalLines(content)[0], '      goal: 2h10m')
	})

	it('tells a time limit crossed by a command, not by its card', async function () {
		let content = await writeNote(today.path, [
			'- [ ] Games',
			'      goal: <1h',
			'      clock: 07:00 - 07:50',
		])
		await openGoals()
		const ring = card('Games · time').$('[role="img"]')
		await expect(field('Target of Games · time')).toHaveValue('<1h')

		// 50m spent: the limit goes under it, which the ring shows.
		await typeInto(field('Target of Games · time'), '<30m')
		content = await waitForChange(content)
		assert.deepStrictEqual(goalLines(content), ['      goal: <30m'])
		await expect(ring).toHaveAttribute('aria-label', 'Over the limit')
		// The alerts see a change before the view: a notice would be there.
		const texts = await noticeTexts()
		assert.deepStrictEqual(
			texts.filter((text) => text.includes('Over the limit')),
			[]
		)

		await typeInto(field('Target of Games · time'), '<1h')
		content = await waitForChange(content)
		await expect(field('Target of Games · time')).toHaveValue('<1h')

		await browser.executeObsidianCommand('obsidian-task-time-tracker:set-goal')
		const picker = browser.$('.prompt')
		await expect(picker).toBeDisplayed()
		await browser.keys([...'Games'])
		await expect(picker.$('.suggestion-item.is-selected')).toHaveText(
			expect.stringContaining('Games')
		)
		await browser.keys('Enter')
		await expect(
			browser.$('.prompt input[placeholder^="Which goal for Games?"]')
		).toBeDisplayed()
		await browser.keys([...'Time'])
		await expect(picker.$('.suggestion-item.is-selected')).toHaveText(
			expect.stringContaining('Time')
		)
		await browser.keys('Enter')
		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Time goal for Games')
		await browser.keys([...'<30m', 'Enter'])
		await waitForChange(content)
		await expect(noticeWith('Over the limit:')).toBeDisplayed()
	})

	it('edits an "at most" goal in number fields, its ring emptying', async function () {
		let content = await writeNote(today.path, [
			'- [ ] Snacks',
			'      goal: cookies 1/<4',
		])
		await openGoals()

		const ring = card('Snacks · cookies').$('[role="img"]')
		// 1 cookie of at most 4: three quarters of the limit are left.
		await expect(ring).toHaveAttribute('aria-label', '75% of the limit left')
		await expect(field('Target of Snacks · cookies')).toHaveAttribute(
			'inputmode',
			'decimal'
		)
		await expect(field('Target of Snacks · cookies')).toHaveValue('4')

		// Focusing a field selects its value, so typing replaces it.
		await field('Result of Snacks · cookies').click()
		await browser.keys(['2', 'Enter'])
		content = await waitForChange(content)
		assert.deepStrictEqual(goalLines(content), ['      goal: cookies 2/<4'])
		await expect(ring).toHaveAttribute('aria-label', '50% of the limit left')

		await field('Target of Snacks · cookies').click()
		await browser.keys(['3', 'Enter'])
		content = await waitForChange(content)
		assert.deepStrictEqual(goalLines(content), ['      goal: cookies 2/<3'])
		await expect(ring).toHaveAttribute('aria-label', '33% of the limit left')

		// Raising the limit by 2 keeps it an "at most" one.
		await typeInto(field('Target of Snacks · cookies'), '+2')
		content = await waitForChange(content)
		assert.deepStrictEqual(goalLines(content), ['      goal: cookies 2/<5'])
		await expect(ring).toHaveAttribute('aria-label', '60% of the limit left')
	})

	it('deletes a goal from its menu, with Undo, and suggests it no more', async function () {
		await writeNote(yesterday.path, [
			'- [x] Run',
			'      goal: 1h',
			'      goal: speed /12 km/h',
		])
		const content = await writeNote(today.path, [
			'- [ ] Run',
			'      goal: distance 8/10 km',
			'      goal: speed /12 km/h',
		])
		await openGoals()
		// Two cards and yesterday's time goal, suggested.
		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(3)
		await card('Run · speed')
			.$('button[aria-label="Actions for Run · speed"]')
			.click()
		const deleteItem = browser.$(
			'.menu-item-title=Delete goal (this note only)'
		)
		await expect(deleteItem).toBeDisplayed()
		await deleteItem.click()

		const deleted = await waitForChange(content)
		assert.deepStrictEqual(goalLines(deleted), ['      goal: distance 8/10 km'])
		// Yesterday also had the speed goal: deleting it rejects its
		// suggestion for the day, so only the time goal is still offered.
		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(2)
		await expect(
			browser.$('[role="listitem"][aria-label="Suggested Run · time"]')
		).toBeDisplayed()

		await clickNoticeButton(noticeWith('Deleted the goal'), 'Undo')
		await browser.waitUntil(
			async () => (await obsidianPage.read(today.path)) === content,
			{ timeoutMsg: 'the goal did not come back' }
		)
		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(3)
		await clearDismissals()
	})

	it('removes a target from its menu or its field, and adds the latest back', async function () {
		/** Open the card's menu, holding "Add target" while it has none. */
		async function addTargetItem() {
			await card('Run · distance')
				.$('button[aria-label="Actions for Run · distance"]')
				.click()
			const addItem = browser.$('.menu-item-title=Add target')
			await expect(addItem).toBeDisplayed()
			return addItem
		}

		await writeNote(yesterday.path, [
			'- [x] Run',
			'      goal: distance 9/10 km',
		])
		const content = await writeNote(today.path, [
			'- [ ] Run',
			'      goal: distance 8/12 km',
		])
		await openGoals()
		await expect(field('Target of Run · distance')).toHaveValue('12')

		await card('Run · distance')
			.$('button[aria-label="Actions for Run · distance"]')
			.click()
		const removeItem = browser.$('.menu-item-title=Remove target')
		await expect(removeItem).toBeDisplayed()
		await removeItem.click()
		const removed = await waitForChange(content)
		assert.deepStrictEqual(goalLines(removed), ['      goal: distance 8 km'])
		// Without a target, the menu offers to add one.
		await addTargetItem()
		await browser.keys('Escape')

		await clickNoticeButton(noticeWith('Removed the target'), 'Undo')
		await browser.waitUntil(
			async () => (await obsidianPage.read(today.path)) === content,
			{ timeoutMsg: 'the target did not come back' }
		)
		await expect(field('Target of Run · distance')).toHaveValue('12')

		// A target of 0 is none.
		await typeInto(field('Target of Run · distance'), '0')
		const zeroed = await waitForChange(content)
		assert.deepStrictEqual(goalLines(zeroed), ['      goal: distance 8 km'])

		// "Add target" offers the latest target before today's note, 10; Esc
		// leaves the goal without one.
		await (await addTargetItem()).click()
		const offered = field('Target of Run · distance')
		await expect(offered).toBeFocused()
		await expect(offered).toHaveValue('10')
		await browser.keys('Escape')
		await addTargetItem()
		await browser.keys('Escape')
		assert.strictEqual(await obsidianPage.read(today.path), zeroed)

		await (await addTargetItem()).click()
		await expect(field('Target of Run · distance')).toHaveValue('10')
		await browser.keys('Enter')
		const added = await waitForChange(zeroed)
		assert.deepStrictEqual(goalLines(added), ['      goal: distance 8/10 km'])
		await expect(field('Target of Run · distance')).toHaveValue('10')
	})

	it("suggests a task's last goals the note lacks and adds them", async function () {
		await writeNote(yesterday.path, [
			'- [x] Anki',
			'      goal: cards 140/200',
			'- [x] Run',
			'      goal: 1h',
			'      goal: distance 8/10 km',
			'      goal: distance 20/40 km @week',
		])
		const content = await writeNote(today.path, [
			'- [ ] Anki',
			'- [ ] Email',
			'- [ ] Run',
			'      goal: 45m',
		])
		await openGoals()

		// Suggestions sit under their task: Anki's cards alone, and Run's
		// daily and weekly distances next to its time goal (only they are
		// missing), the weekly one named by its period.
		await expect(browser.$('[role="list"][aria-label="Anki"]')).toHaveChildren(
			1
		)
		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(3)
		await expect(
			browser
				.$('[role="list"][aria-label="Run"]')
				.$('[role="listitem"][aria-label="Suggested Run · distance"]')
		).toBeDisplayed()
		await expect(
			browser.$(
				'[role="listitem"][aria-label="Suggested Run · distance (this week)"]'
			)
		).toHaveText(expect.stringContaining('distance · this week'))
		const suggested = browser.$(
			'[role="listitem"][aria-label="Suggested Anki · cards"]'
		)
		await expect(suggested).toHaveText(expect.stringContaining('/ 200'))
		await suggested.$('button[aria-label="Add Anki · cards to today"]').click()

		const added = await waitForChange(content)
		assert.deepStrictEqual(added.split('\n'), [
			'- [ ] Anki',
			'      goal: cards /200',
			'- [ ] Email',
			'- [ ] Run',
			'      goal: 45m',
			'',
		])
		await expect(field('Result of Anki · cards')).toHaveValue('0')
		// Anki's suggestion became its goal card; Run still offers its distances.
		await expect(browser.$('[role="list"][aria-label="Anki"]')).toHaveChildren(
			1
		)
		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(3)
	})

	it('rejects, brings back and accepts all suggestions from the toolbar and the commands', async function () {
		await writeNote(yesterday.path, [
			'- [x] Anki',
			'      goal: cards 140/200',
			'- [x] Run',
			'      goal: distance 8/10 km',
		])
		const content = await writeNote(today.path, ['- [ ] Anki', '- [ ] Run'])
		await openGoals()

		// The Add goal and Add tag goal cards, a heading and a list per task,
		// then the Tags heading and its list.
		const goals = browser.$('section[aria-label="Goals"]')
		await expect(goals).toHaveChildren(8)
		const toolbar = browser.$('[role="toolbar"][aria-label="Goal suggestions"]')
		const accept = toolbar.$('button=Accept all')
		const reject = toolbar.$('button=Reject all')
		const reset = toolbar.$('button=Reset')
		await expect(accept).toBeEnabled()
		await expect(reject).toBeEnabled()
		// Nothing rejected yet, nothing to reset: the label and two buttons.
		await expect(toolbar).toHaveChildren(3)

		// On a touch screen, a tap on an enabled button only acts.
		await tap(reject)
		await expect(noticeWith('2 goal suggestions rejected')).toBeDisplayed()
		await waitForNoTooltip()
		// Only the two Add cards and the Tags group are left, and the note is
		// untouched.
		await expect(goals).toHaveChildren(4)
		// Nothing left to accept or reject: only the label and Reset remain.
		await expect(toolbar).toHaveChildren(2)
		await expect(reset).toBeEnabled()
		await reset.moveTo()
		await expect(browser.$('.tooltip')).toHaveText(
			'Bring back the suggestions rejected for this day\nNo shortcut yet: set one for "Reset rejected goal suggestions" in Settings → Hotkeys'
		)
		assert.strictEqual(await obsidianPage.read(today.path), content)

		// The command brings them back in the open tab.
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:reset-goal-suggestions'
		)
		await expect(noticeWith('2 goal suggestions brought back')).toBeDisplayed()
		await expect(goals).toHaveChildren(8)
		await expect(accept).toBeEnabled()
		await expect(toolbar).toHaveChildren(3)

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:accept-goal-suggestions'
		)
		const added = await waitForChange(content)
		assert.deepStrictEqual(added.split('\n'), [
			'- [ ] Anki',
			'      goal: cards /200',
			'- [ ] Run',
			'      goal: distance /10 km',
			'',
		])
		await expect(field('Result of Anki · cards')).toHaveValue('0')
		await expect(field('Result of Run · distance')).toHaveValue('0')

		await clearDismissals()
	})

	it('groups the goals by task, by first tag, or not at all', async function () {
		await writeNote(today.path, [
			'---',
			'tag_goals:',
			'  - "#sport 2h"',
			'  - "#work 6h"',
			'---',
			'- [ ] Run #sport',
			'      goal: distance 8/10 km',
			'- [ ] Read',
			'      goal: pages 5/20',
			'- [ ] Swim #sport #water',
			'      goal: laps 10/20',
		])
		await openGoals()
		const groupBy = browser.$('select[aria-label="Group goals by"]')
		await expect(groupBy).toHaveValue('task')
		await expect(browser.$('[role="list"][aria-label="Run"]')).toHaveChildren(1)

		// Swim joins Run under #sport, its first tag; Read has none.
		await expect(browser.$('[role="list"][aria-label="Tags"]')).toHaveChildren(
			2
		)
		await groupBy.selectByAttribute('value', 'tag')
		// The #sport tag goal leads its group; #work has no task goal to join,
		// so it stays apart, among the other tags.
		const sport = browser.$('[role="list"][aria-label="#sport"]')
		await expect(sport).toHaveChildren(3)
		await expect(sport.$('[role="listitem"]:nth-child(1)')).toHaveAttribute(
			'aria-label',
			'#sport'
		)
		await expect(sport.$('[role="listitem"]:nth-child(2)')).toHaveAttribute(
			'aria-label',
			'Run · distance'
		)
		await expect(sport.$('[role="listitem"]:nth-child(3)')).toHaveAttribute(
			'aria-label',
			'Swim · laps'
		)
		// Without the task heading, a card names its task.
		await expect(sport.$('[role="listitem"]:nth-child(3)')).toHaveText(
			expect.stringContaining('Swim · laps')
		)
		await expect(
			browser.$('[role="list"][aria-label="No tag"]')
		).toHaveChildren(1)
		const otherTags = browser.$('[role="list"][aria-label="Other tags"]')
		await expect(otherTags).toHaveChildren(1)
		await expect(otherTags.$('[role="listitem"]')).toHaveAttribute(
			'aria-label',
			'#work'
		)

		// Ungrouped: every task's goals side by side, in note order.
		await groupBy.selectByAttribute('value', 'none')
		const all = browser.$('[role="list"][aria-label="Task goals"]')
		await expect(all).toHaveChildren(3)
		await expect(all.$('[role="listitem"]:nth-child(2)')).toHaveAttribute(
			'aria-label',
			'Read · pages'
		)

		await groupBy.selectByAttribute('value', 'task')
		await expect(groupBy).toHaveValue('task')
	})

	it('filters the goals by task, tag, goal or period', async function () {
		await writeNote(yesterday.path, [
			'- [x] Swim',
			'      goal: laps 10/20',
			'- [x] Read',
			'      goal: chapters 1/2',
		])
		const content = await writeNote(today.path, [
			'---',
			'tag_goals:',
			'  - "#sport 2h"',
			'---',
			'- [ ] Run #sport',
			'      goal: distance 8/10 km',
			'      goal: distance /30 km @week',
			'- [ ] Read',
			'      goal: pages 5/20',
			'- [ ] Swim #sport',
		])
		await openGoals()
		const filter = browser.$('input[aria-label="Filter goals"]')
		const goals = browser.$('section[aria-label="Goals"]')
		const list = (label: string) =>
			browser.$(`[role="list"][aria-label="${label}"]`)
		const toolbar = browser.$('[role="toolbar"][aria-label="Goal suggestions"]')
		const accept = toolbar.$('button=Accept all')
		await expect(filter).toHaveValue('')
		// The two Add cards, then a heading and a list for Run, Read, Swim and
		// Tags.
		await expect(goals).toHaveChildren(10)

		// A task: its goals alone, without the empty Tags group.
		await filter.setValue('read')
		await expect(goals).toHaveChildren(4)
		await expect(list('Read')).toHaveChildren(2)

		// A tag: the goals and suggestions of its tasks, and its own.
		await filter.setValue('#sport')
		await expect(goals).toHaveChildren(8)
		await expect(list('Run')).toHaveChildren(2)
		await expect(list('Swim')).toHaveChildren(1)
		await expect(list('Tags')).toHaveChildren(1)

		// A period, narrowed by a task.
		await filter.setValue('run week')
		await expect(goals).toHaveChildren(4)
		await expect(list('Run')).toHaveChildren(1)
		await expect(card('Run · distance (this week)')).toBeDisplayed()
		await filter.setValue('nothing like it')
		await expect(goals).toHaveChildren(3)
		await expect(goals.$('p')).toHaveText('No goal matches the filter.')

		// Accept all adds every suggestion, Read's included, though hidden.
		await filter.setValue('laps')
		await expect(list('Swim')).toHaveChildren(1)
		await accept.click()
		const added = await waitForChange(content)
		assert.deepStrictEqual(goalLines(added), [
			'      goal: distance 8/10 km',
			'      goal: distance /30 km @week',
			'      goal: pages 5/20',
			'      goal: chapters /2',
			'      goal: laps /20',
		])
		await expect(field('Result of Swim · laps')).toHaveValue('0')

		await browser.$('[aria-label="Clear filter"]').click()
		await expect(filter).toHaveValue('')
		await expect(goals).toHaveChildren(10)
	})

	it('disables the filter of a day without goals, inviting to add one', async function () {
		const content = await writeNote(today.path, ['- [ ] Read'])
		await openGoals()
		const filter = browser.$('input[aria-label="Filter goals"]')
		await expect(filter).toBeDisabled()
		const invitation = 'Nothing to filter yet: add a goal to this note first'
		const tooltip = browser.$('.tooltip')
		const holder = browser.$(`[role="group"][aria-label="${invitation}"]`)
		await holder.moveTo()
		await expect(tooltip).toHaveText(invitation)
		await tap(browser.$('h3=Tags'))
		await waitForNoTooltip()
		await tap(holder)
		await expect(tooltip).toHaveText(invitation)

		await obsidianPage.write(today.path, `${content}      goal: pages 5/20\n`)
		await expect(field('Result of Read · pages')).toHaveValue('5')
		await expect(filter).toBeEnabled()
	})

	it('sets a goal of a new metric from the Add goal card', async function () {
		const content = await writeNote(today.path, [
			'- [ ] Run',
			'      goal: distance 8/10 km',
			'- [ ] Read',
		])
		await openGoals()
		// A filter the new goal does not match, cleared to show its card.
		const filter = browser.$('input[aria-label="Filter goals"]')
		await filter.setValue('run')
		await expect(filter).toHaveValue('run')
		await browser.$('button=Add goal').click()

		const taskPicker = browser.$('.prompt')
		await expect(taskPicker.$('input')).toHaveAttribute(
			'placeholder',
			'Set a goal for which task?'
		)
		await browser.keys([...'Read'])
		await expect(
			taskPicker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Read'))
		await browser.keys('Enter')

		const metricInput = browser.$(
			'.prompt input[placeholder^="Which goal for Read?"]'
		)
		await expect(metricInput).toBeDisplayed()
		// Creating comes first, before anything is typed.
		await expect(browser.$('.prompt .suggestion-item.is-selected')).toHaveText(
			'New goal…'
		)
		await browser.keys([...'pages'])
		await expect(browser.$('.prompt .suggestion-item.is-selected')).toHaveText(
			'New goal "pages"…'
		)
		await browser.keys('Enter')

		const form = await topModal()
		await expect(form.$('.modal-title')).toHaveText('New goal for Read')
		await expect(form.$('input[aria-label="Goal name"]')).toHaveValue('pages')
		await expect(form.$('select[aria-label="Type"]')).toHaveValue('metric')
		const targetUnit = form.$('input[aria-label="Target and unit"]')
		await targetUnit.setValue('20 pages')
		await expect(targetUnit).toHaveValue('20 pages')
		// The default is named after the unit typed so far.
		const totalShows = form.$('button[aria-label="Total shows"]')
		await expect(totalShows).toHaveText('Default (sum)')
		await totalShows.click()
		// The menu's rows carry examples; the button shows the label alone.
		const latest = browser.$('.menu-item-title*=Latest result')
		await expect(latest).toHaveText(
			expect.stringContaining('body weight, the page you are on')
		)
		await latest.click()
		await expect(totalShows).toHaveText('Latest result')
		await form.$('button=Add goal').click()

		try {
			const written = await waitForChange(content)
			assert.deepStrictEqual(written.split('\n'), [
				'- [ ] Run',
				'      goal: distance 8/10 km',
				'- [ ] Read',
				'      goal: pages /20 pages',
				'',
			])
			assert.deepStrictEqual(
				await browser.executeObsidian(
					({ plugins }) =>
						plugins.obsidianTaskTimeTracker.settings.metricSettings.pages
				),
				{ rule: 'last' }
			)
		} finally {
			await browser.executeObsidian(async ({ plugins }) => {
				const plugin = plugins.obsidianTaskTimeTracker
				const others = { ...plugin.settings.metricSettings }
				delete others.pages
				plugin.settings.metricSettings = others
				await plugin.saveSettings()
			})
		}
		await expect(field('Target of Read · pages')).toHaveValue('20')
		await expect(filter).toHaveValue('')
		// The new card is brought into view, marked, and its field focused.
		const added = browser.$('[role="listitem"][aria-label="Read · pages"]')
		await expect(added).toHaveAttribute('aria-current', 'true')
		await expect(added.$('input')).toBeFocused()
	})

	it('records a result typed or stepped in the command prompt', async function () {
		const content = await writeNote(today.path, [
			'- [ ] Weight',
			'      goal: weight 81,4/<80 kg',
		])
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:record-goal-result'
		)
		const taskPicker = browser.$('.prompt')
		await expect(taskPicker.$('.suggestion-item')).toHaveText('Weight')
		await browser.keys('Enter')

		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Weight · weight')
		const input = prompt.$('input')
		await expect(input).toHaveAttribute('inputmode', 'decimal')
		await expect(input).toHaveValue('81.4')

		// The value is selected on opening, so typing replaces it.
		await browser.keys([...'80.9'])
		await expect(input).toHaveValue('80.9')
		// The steppers move the typed value by its finest decimal.
		await prompt.$('button[aria-label="Decrease Result (kg)"]').click()
		await expect(input).toHaveValue('80.8')
		const increase = prompt.$('button[aria-label="Increase Result (kg)"]')
		await increase.click()
		await expect(input).toHaveValue('80.9')
		// So do the up and down arrows.
		await input.click()
		await browser.keys(['ArrowUp'])
		await expect(input).toHaveValue('81')
		await prompt.$('button=OK').click()
		const recorded = await waitForChange(content)
		assert.deepStrictEqual(goalLines(recorded), [
			'      goal: weight 81/<80 kg',
		])
		await expect(noticeWith('Recorded')).toBeDisplayed()

		// A - takes the typed amount off the recorded result.
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:record-goal-result'
		)
		await expect(taskPicker.$('.suggestion-item')).toHaveText('Weight')
		await browser.keys('Enter')
		const again = await topModal()
		await expect(again.$('input')).toHaveValue('81')
		await browser.keys([...'-1.5', 'Enter'])
		const lowered = await waitForChange(recorded)
		assert.deepStrictEqual(goalLines(lowered), [
			'      goal: weight 79.5/<80 kg',
		])

		// The target is edited in the same prompt, its < kept by the steppers.
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:record-goal-result'
		)
		await expect(taskPicker.$('.suggestion-item')).toHaveText('Weight')
		await browser.keys('Enter')
		const third = await topModal()
		const target = third.$('input[aria-label="Target (kg)"]')
		await expect(target).toHaveValue('<80')
		await third.$('button[aria-label="Decrease Target (kg)"]').click()
		await expect(target).toHaveValue('<79.9')
		await typeInto(target, '<78')
		const retargeted = await waitForChange(lowered)
		assert.deepStrictEqual(goalLines(retargeted), [
			'      goal: weight 79.5/<78 kg',
		])
	})

	it('keeps a card quiet until the mouse is over it', async function () {
		await writeNote(today.path, [
			'- [ ] Run',
			'      goal: distance 8/10 km',
			'      goal: distance /30 km @week',
			'      goal: stretched /yes',
			'      clock: 08:00 - 09:00',
		])
		await openGoals()
		const daily = card('Run · distance')
		const weekly = card('Run · distance (this week)')
		const dayResult = field('Result of Run · distance (this week)')
		const increase = (name: string) =>
			browser.$(`button[aria-label="Increase ${name}"]`)
		await browser.$('[placeholder^="Filter by task"]').moveTo()
		await expectOpacity(increase('Run · distance'), 0)
		// The day's result shows beside the week's, hovered or not.
		await expect(weekly.$('.counter-day')).toHaveText('km')
		await expect(dayResult).toBeDisplayed()
		await expect(daily.$('.speed')).toHaveStyle({ display: 'none' })
		// Answering is all an open yes/no goal is for.
		await expectOpacity(
			card('Run · stretched').$('button[aria-label="Done"]'),
			1
		)
		// Both lines are centered on the card.
		const offCenter = await browser.execute(
			(el) => {
				const middle = (box: DOMRect) => box.left + box.width / 2
				return Array.from(el.querySelectorAll('.counter-line'), (line) =>
					Math.round(
						middle(line.getBoundingClientRect()) -
							middle(el.getBoundingClientRect())
					)
				)
			},
			await weekly.getElement()
		)
		assert.deepStrictEqual(offCenter, [0, 0])
		const { height } = await weekly.getSize()
		const { y } = await dayResult.getLocation()

		await weekly.$('.title').moveTo()
		await expectOpacity(increase('Run · distance (this week)'), 1)
		await expect(weekly.$('.speed')).toHaveText('8/h')
		await expect(weekly).toHaveHeight(height)
		assert.strictEqual((await dayResult.getLocation()).y, y)
		await expectOpacity(increase('Run · distance'), 0)
	})

	it('shows − and + on touch screens, and the details once tapped', async function () {
		await writeNote(today.path, [
			'- [ ] Run',
			'      goal: distance 8/30 km @week',
			'      clock: 08:00 - 09:00',
		])
		await openGoals()
		// In the main area: a phone's sidebars are drawers, closed here.
		await browser.executeObsidian(async ({ app }) => {
			const sidebar = app.workspace.rightSplit
			const leaf = app.workspace
				.getLeavesOfType('task-time-tracker-daily-view')
				.find((candidate) => candidate.getRoot() === sidebar)
			const state = leaf?.getViewState()
			leaf?.detach()
			if (state) await app.workspace.getLeaf('tab').setViewState(state)
			document.body.classList.add('is-mobile')
		})
		try {
			await selectDailyViewTab('Goals')
			const weekly = card('Run · distance (this week)')
			await expectOpacity(weekly.$('button[aria-label^="Increase"]'), 1)
			await expect(weekly.$('.speed')).toHaveStyle({ display: 'none' })

			await weekly.$('.title').click()
			await expect(weekly.$('.speed')).toHaveText('8/h')

			await browser.$('h3=Tags').click()
			await expect(weekly.$('.speed')).toHaveStyle({ display: 'none' })
		} finally {
			await browser.executeObsidian(({ app }) => {
				document.body.classList.remove('is-mobile')
				app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
			})
		}
	})

	it("shows a goal's speed in the notice, on its card and its bar, by what ran alongside", async function () {
		const twoDaysAgo = dayNote(-2)
		await writeNote(twoDaysAgo.path, [
			'- [ ] Anki',
			'      goal: cards 25/100',
			'      clock: 08:00 - 09:00',
			'- [ ] Walk dog',
			'      clock: 08:00 - 09:00',
		])
		await writeNote(yesterday.path, [
			'- [ ] Anki',
			'      goal: cards 100/100',
			'      clock: 08:00 - 09:00',
		])
		const content = await writeNote(today.path, [
			'- [ ] Anki',
			'      goal: cards /100',
			'      clock: 08:00 - 09:00',
			'- [ ] Walk dog',
			'      clock: 08:40 - 09:00',
		])
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:record-goal-result'
		)
		await expect(browser.$('.prompt .suggestion-item')).toHaveText('Anki')
		await browser.keys('Enter')
		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Anki · cards')
		await browser.keys([...'60', 'Enter'])
		const recorded = await waitForChange(content)
		assert.deepStrictEqual(goalLines(recorded), ['      goal: cards 60/100'])
		// 60 cards in the hour Anki ran.
		await expect(noticeWith('Recorded')).toHaveText(
			expect.stringContaining('cards 60/100 · 60 cards/h.')
		)

		await openDailyView('Goals')
		await browser.waitUntil(
			() =>
				browser.executeObsidian(
					({ plugins }, paths) =>
						paths.every((path) =>
							plugins.obsidianTaskTimeTracker.vaultTasks
								.notes()
								.some((note) => note.path === path)
						),
					[twoDaysAgo.path, yesterday.path]
				),
			{ timeoutMsg: 'the index did not pick the earlier days up' }
		)
		await card('Anki · cards').$('.title').moveTo()
		const speed = card('Anki · cards').$('[aria-label="Speed of Anki · cards"]')
		await expect(speed).toHaveText('60/h')
		// Each earlier day was spent one way all along: 100 cards alone, 25
		// while walking the dog.
		await hoverForTooltip(speed)
		await expect(browser.$('.tooltip')).toHaveText(
			/^60 cards in 1h 00m of tracked time\s+Today:\s+40m alone\s+20m alongside "Walk dog"\s+Last 30 days:\s+100 cards\/h on days you focused on this task alone \(1 day\)\s+25 cards\/h on days you mainly did it alongside "Walk dog" \(1 day\)$/
		)
		await expect(browser.$('.tooltip u')).toHaveText('Today')

		await openDailyView('Tracker')
		const bar = browser.$('button[aria-label="cards · 60 / 100 · 60%"]')
		await hoverForTooltip(bar)
		await expect(browser.$('.tooltip')).toHaveText(
			/^cards · 60 \/ 100 · 60%\s+60 cards\/h\s+Click to record the result$/
		)
	})

	it('asks for the unmet results when the day ends, then warns of those still missing', async function () {
		const content = await writeNote(today.path, [
			'---',
			`day_start: ${today.date}T08:00:00`,
			'---',
			'- [ ] Run',
			'      goal: 1h',
			'      goal: distance /10 km',
			'      clock: 07:00 - 07:50',
			'- [ ] Swim',
			'      goal: laps 20/20',
			'      clock: 08:00 - 08:30',
		])
		await openGoals()
		await expect(field('Result of Run · distance')).toHaveValue('0')

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:complete-journal-entry'
		)
		const setEnd = await topModal()
		await expect(setEnd.$('.modal-title')).toHaveText(
			'When does the tracking period end?'
		)
		await typeTime(setEnd, '22:00')
		await setEnd.$('button=OK').click()

		// Only Run's distance is asked: Swim reached its laps and the time
		// goal comes from the clocks. Dismissed, it is left without a result.
		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Run · distance')
		const skip = prompt.$(
			"label=Don't ask for goal results or notes when ending a day"
		)
		assert.strictEqual(await skip.$('input').isSelected(), false)
		await browser.keys('Escape')

		// The confirmation opens to warn of the missing result.
		const confirmation = await topModal()
		await expect(confirmation.$('.modal-title')).toHaveText('End day')
		await expect(
			confirmation.$('p=No results entered for the following goals:')
		).toBeDisplayed()
		await expect(confirmation.$('li=Run · distance')).toBeDisplayed()
		await confirmation.$('button=End day').click()
		await waitForChange(content)
		await expect(noticeWith('Day ended')).toBeDisplayed()
	})

	it('stops asking for results at the end of the day once told so', async function () {
		const content = await writeNote(today.path, [
			'---',
			`day_start: ${today.date}T08:00:00`,
			'---',
			'- [ ] Run',
			'      goal: distance /10 km',
			'      goal: pace /6 min/km',
			'      clock: 07:00 - 07:50',
		])
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:complete-journal-entry'
		)
		const setEnd = await topModal()
		await typeTime(setEnd, '22:00')
		await setEnd.$('button=OK').click()

		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Run · distance')
		const skip = prompt
			.$("label=Don't ask for goal results or notes when ending a day")
			.$('input')
		await skip.click()
		await expect(skip).toBeSelected()
		// The checkbox took the focus: back to the field to type the result.
		const result = prompt.$('input[inputmode="decimal"]')
		await result.click()
		await expect(result).toBeFocused()
		await browser.keys([...'9', 'Enter'])

		// The distance is written; the pace is not asked any more.
		const confirmation = await topModal()
		await expect(confirmation.$('.modal-title')).toHaveText('End day')
		await expect(confirmation.$('li=Run · pace')).toBeDisplayed()
		const asks = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.askOnEndDay
		)
		assert.strictEqual(asks, false)
		await confirmation.$('button=End day').click()
		const ended = await waitForChange(content)
		assert.deepStrictEqual(goalLines(ended), [
			'      goal: distance 9/10 km',
			'      goal: pace /6 min/km',
		])

		await browser.executeObsidian(async ({ plugins }) => {
			plugins.obsidianTaskTimeTracker.settings.askOnEndDay = true
			await plugins.obsidianTaskTimeTracker.saveSettings()
		})
	})

	it('asks for the result of an unmet goal when its task is ticked', async function () {
		await writeNote(today.path, [
			'- [ ] Read',
			'      goal: pages 5/20',
			'      goal: 30m',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		await browser.$('input[aria-label="Mark Read done"]').click()

		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Read · pages')
		await expect(prompt.$('input')).toHaveValue('5')
		await browser.keys([...'20', 'Enter'])
		await browser.waitUntil(
			async () => (await obsidianPage.read(today.path)).includes('pages 20/20'),
			{ timeoutMsg: 'the result was not written' }
		)
		const after = await obsidianPage.read(today.path)
		assert.deepStrictEqual(after.split('\n'), [
			'- [x] Read',
			'      goal: pages 20/20',
			'      goal: 30m',
			'',
		])
	})

	it('asks once for the result of a goal without a target when its task is ticked', async function () {
		await writeNote(today.path, [
			'- [ ] Read',
			'      goal: pages / pages',
			'      goal: words 300',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		// Goals without a target have no bar in the tracker.
		const checkbox = browser.$('input[aria-label="Mark Read done"]')
		await expect(checkbox).toBeDisplayed()
		await checkbox.click()

		// Words already has a result: only pages is asked.
		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Read · pages')
		await browser.keys([...'25', 'Enter'])
		await browser.waitUntil(
			async () => (await obsidianPage.read(today.path)).includes('pages 25'),
			{ timeoutMsg: 'the result was not written' }
		)
		const after = await obsidianPage.read(today.path)
		assert.deepStrictEqual(after.split('\n'), [
			'- [x] Read',
			'      goal: pages 25 pages',
			'      goal: words 300',
			'',
		])
		await expect(
			browser.$('input[aria-label="Mark Read not done"]')
		).toBeChecked()
		const modals = await browser.$$('.modal-container').getElements()
		assert.strictEqual(modals.length, 0)
	})

	it('shows goal bars on tracker rows, recording a result from a bar', async function () {
		const content = await writeNote(today.path, [
			'- [ ] Run #sport',
			'      goal: 1h',
			'      goal: distance 8/10 km',
			'      goal: speed /12 km/h',
			'      goal: cadence /170 spm',
			'      clock: 07:00 - 07:50',
			'- [ ] Email',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')

		// A bar for every goal; Email has none.
		const bars = browser.$('ul[aria-label="Goals"]')
		await expect(bars).toHaveChildren(4)
		await expect(
			bars.$('button[aria-label="distance · 8 / 10 km · 80%"]')
		).toBeDisplayed()
		await expect(
			bars.$('button[aria-label="cadence · 0 / 170 spm · 0%"]')
		).toBeDisplayed()

		// A metric bar opens the result prompt; the result is written.
		await bars.$('button[aria-label="distance · 8 / 10 km · 80%"]').click()
		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Run · distance')
		await expect(prompt.$('input')).toHaveValue('8')
		await browser.keys([...'9', 'Enter'])
		const recorded = await waitForChange(content)
		assert.deepStrictEqual(goalLines(recorded), [
			'      goal: 1h',
			'      goal: distance 9/10 km',
			'      goal: speed /12 km/h',
			'      goal: cadence /170 spm',
		])
		// The bar tells it, without a notice; the history has it all the same.
		await expect(
			bars.$('button[aria-label="distance · 9 / 10 km · 90%"]')
		).toBeDisplayed()
		await expect(
			browser.$('button[aria-label^="Undo: recorded"]')
		).toBeEnabled()
		const texts = await noticeTexts()
		assert.deepStrictEqual(
			texts.filter((text) => text.includes('Recorded')),
			[]
		)

		// A time goal has no result to type: its bar opens the Goals tab.
		await bars.$('button[aria-label^="time ·"]').click()
		await expect(browser.$('button[role="tab"]=Goals')).toHaveAttribute(
			'aria-selected',
			'true'
		)
		// Its card is marked, the eye having no result field to land on.
		await expect(card('Run · time')).toHaveAttribute('aria-current', 'true')

		// A metric bar's icon opens its goal too, its result focused.
		await openDailyView('Tracker')
		await bars
			.$('button[aria-label="Open Run · distance in the Goals tab"]')
			.click()
		await expect(browser.$('button[role="tab"]=Goals')).toHaveAttribute(
			'aria-selected',
			'true'
		)
		await expect(field('Result of Run · distance')).toBeFocused()
	})

	it("hides a goal's bar from the tracker through its menu", async function () {
		const saved = await browser.executeObsidian(({ plugins }) => {
			const { goalBarChoices, metricSettings } =
				plugins.obsidianTaskTimeTracker.settings
			return { goalBarChoices, metricSettings }
		})
		// A latest result fills nothing up: its bar starts hidden.
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.metricSettings = { weight: { rule: 'last' } }
			await plugin.refreshViews()
		})
		try {
			await writeNote(today.path, [
				'- [ ] Run #sport',
				'      goal: distance 8/10 km',
				'      goal: speed /12 km/h',
				'      goal: weight 80/<78 kg',
			])
			await openGoals()
			await card('Run · speed')
				.$('button[aria-label="Actions for Run · speed"]')
				.click()
			const hide = browser.$('.menu-item-title=Hide goal bar in tracker')
			await expect(hide).toBeDisplayed()
			await hide.click()

			await openDailyView('Tracker')
			const bars = browser.$('ul[aria-label="Goals"]')
			await expect(bars).toHaveChildren(1)
			await expect(
				bars.$('button[aria-label="distance · 8 / 10 km · 80%"]')
			).toBeDisplayed()

			// Unchecking the entry brings the bar back.
			await openDailyView('Goals')
			await card('Run · weight')
				.$('button[aria-label="Actions for Run · weight"]')
				.click()
			await expect(hide).toBeDisplayed()
			await hide.click()
			await openDailyView('Tracker')
			await expect(bars).toHaveChildren(2)
		} finally {
			await browser.executeObsidian(async ({ plugins }, settings) => {
				const plugin = plugins.obsidianTaskTimeTracker
				Object.assign(plugin.settings, settings)
				await plugin.saveSettings()
				await plugin.refreshViews()
			}, saved)
		}
	})

	it('styles goals from the metric settings and stamps a streak on done cards', async function () {
		const saved = await browser.executeObsidian(({ plugins }) => {
			const { settings } = plugins.obsidianTaskTimeTracker
			return {
				doneBadge: settings.doneBadge,
				metricSettings: settings.metricSettings,
			}
		})
		// The views read these settings when they mount: reload them.
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.doneBadge = 'flame'
			plugin.settings.metricSettings = { cards: { icon: 'lucide-layers' } }
			await plugin.refreshViews()
		})
		try {
			await writeNote(dayNote(-2).path, [
				'- [x] Anki',
				'      goal: cards 210/200',
			])
			await writeNote(yesterday.path, [
				'- [x] Anki',
				'      goal: cards 200/200',
			])
			await writeNote(today.path, ['- [ ] Anki', '      goal: cards 230/200'])
			await openGoals()

			const cards = card('Anki · cards')
			await expectIcon(
				cards.$('button[aria-label^="Icon of"]'),
				'lucide-layers'
			)
			// Met today, yesterday and the day before.
			await expect(
				cards.$('[role="img"][aria-label="Met 3 days in a row"]')
			).toHaveText('3')
		} finally {
			await browser.executeObsidian(async ({ plugins }, values) => {
				const plugin = plugins.obsidianTaskTimeTracker
				Object.assign(plugin.settings, values)
				await plugin.refreshViews()
			}, saved)
		}
	})

	it("lets a goal's streak skip the days without it", async function () {
		const saved = await browser.executeObsidian(({ plugins }) => {
			const { settings } = plugins.obsidianTaskTimeTracker
			return {
				doneBadge: settings.doneBadge,
				streakSkipsMissingDays: settings.streakSkipsMissingDays,
			}
		})
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.doneBadge = 'flame'
			plugin.settings.streakSkipsMissingDays = []
			await plugin.refreshViews()
		})
		try {
			await writeNote(dayNote(-3).path, [
				'- [x] Anki',
				'      goal: cards 200/200',
			])
			await writeNote(dayNote(-2).path, ['- [x] Email'])
			await writeNote(yesterday.path, [
				'- [x] Anki',
				'      goal: cards 200/200',
			])
			await writeNote(today.path, ['- [ ] Anki', '      goal: cards 230/200'])
			await openGoals()

			// The day before yesterday has no Anki: the streak stops there.
			const flame = card('Anki · cards').$('[aria-label$="days in a row"]')
			await expect(flame).toHaveText('2')

			await card('Anki · cards')
				.$('button[aria-label="Actions for Anki · cards"]')
				.click()
			const skip = browser.$(
				'.menu-item-title=Skip days without goal in streaks'
			)
			await expect(skip).toBeDisplayed()
			await skip.click()
			// Skipping that day, the streak reaches back three days earlier.
			await expect(flame).toHaveText('3')
			await expect(flame).toHaveAttribute('aria-label', 'Met 3 days in a row')
		} finally {
			await browser.executeObsidian(async ({ plugins }, values) => {
				const plugin = plugins.obsidianTaskTimeTracker
				Object.assign(plugin.settings, values)
				await plugin.saveSettings()
				await plugin.refreshViews()
			}, saved)
		}
	})

	it("replaces a goal's icon from its card", async function () {
		const saved = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.metricSettings
		)
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.metricSettings = {}
			await plugin.refreshViews()
		})
		try {
			await writeNote(today.path, [
				'- [ ] Read',
				'      goal: pages 10/20',
				'- [ ] Write',
				'      goal: pages 1/2',
			])
			await openGoals()
			const readIcon = card('Read · pages').$(
				'button[aria-label="Icon of Read · pages"]'
			)
			await expectIcon(readIcon, 'lucide-target')
			await readIcon.click()

			const picker = await topModal()
			await expect(picker.$('.modal-title')).toHaveText('Icon of pages')
			// None brings the default back, so it shows the default.
			await expectIcon(
				picker.$('button[aria-label="Default"]'),
				'lucide-target'
			)
			await pickIconBySearch(picker, 'pencil', 'pencil')

			// The icon is the metric's: every pages goal shows it.
			await expectIcon(readIcon, 'lucide-pencil')
			await expectIcon(
				card('Write · pages').$('button[aria-label="Icon of Write · pages"]'),
				'lucide-pencil'
			)
			const icon = await browser.executeObsidian(
				({ plugins }) =>
					plugins.obsidianTaskTimeTracker.settings.metricSettings.pages?.icon
			)
			assert.strictEqual(icon, 'lucide-pencil')
		} finally {
			await browser.executeObsidian(async ({ plugins }, metricSettings) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.metricSettings = metricSettings
				await plugin.saveSettings()
				await plugin.refreshViews()
			}, saved)
		}
	})

	it("changes the color of a metric's goals from a card", async function () {
		const saved = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.metricSettings
		)
		const setMetrics = (values: typeof saved) =>
			browser.executeObsidian(async ({ plugins }, values) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.metricSettings = values
				await plugin.saveSettings()
			}, values)
		await setMetrics({ pages: { color: 'rgb(18, 52, 86)' } })
		try {
			await writeNote(today.path, [
				'- [ ] Read',
				'      goal: pages 10/20',
				'- [ ] Write',
				'      goal: pages 1/2',
			])
			await openGoals()
			const pick = async (choice: string) => {
				await card('Read · pages')
					.$('button[aria-label="Actions for Read · pages"]')
					.click()
				const item = browser.$('.menu-item-title=Color of pages goals…')
				await expect(item).toBeDisplayed()
				await item.click()
				const entry = browser.$(`.menu-item-title=${choice}`)
				await expect(entry).toBeDisplayed()
				await entry.click()
			}

			// The color is the metric's: the other task's goal follows.
			await pick('Pink')
			await expect(card('Write · pages')).toHaveAttribute(
				'style',
				expect.stringContaining('--goal-color: var(--color-pink)')
			)
			await pick('Use default color')
			await browser.waitUntil(() =>
				browser.executeObsidian(
					({ plugins }) =>
						plugins.obsidianTaskTimeTracker.settings.metricSettings.pages ===
						undefined
				)
			)
		} finally {
			await setMetrics(saved)
		}
	})

	it('changes the unit of a metric in every note from a card', async function () {
		const before = await writeNote(yesterday.path, [
			'- [x] Bike',
			'      goal: distance 20/25 km',
		])
		const content = await writeNote(today.path, [
			'- [ ] Run',
			'      goal: distance 8/10 km',
		])
		await openGoals()
		await browser.waitUntil(
			() =>
				browser.executeObsidian(
					({ plugins }, paths) =>
						paths.every((path) =>
							plugins.obsidianTaskTimeTracker.vaultTasks
								.notes()
								.some(
									(note) =>
										note.path === path &&
										note.tasks.some((task) => task.goals.length > 0)
								)
						),
					[yesterday.path, today.path]
				),
			{ timeoutMsg: 'the index did not pick the goals up' }
		)
		await card('Run · distance')
			.$('button[aria-label="Actions for Run · distance"]')
			.click()
		const item = browser.$('.menu-item-title=Change unit of distance goals…')
		await expect(item).toBeDisplayed()
		await item.click()

		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Change unit of distance')
		const input = prompt.$('input[type="text"]')
		await expect(input).toHaveValue('km')
		await input.setValue('mi')
		await expect(input).toHaveValue('mi')
		await prompt.$('button=Next').click()

		const change = browser.$('button=Change unit')
		await expect(change).toBeDisplayed()
		await expect(await topModal()).toHaveText(
			expect.stringContaining('on 2 goal lines across 2 notes')
		)
		await change.click()

		assert.strictEqual(
			await waitForChange(content),
			content.replace('km', 'mi')
		)
		await browser.waitUntil(
			async () => (await obsidianPage.read(yesterday.path)) !== before,
			{ timeoutMsg: `${yesterday.path} was not rewritten` }
		)
		assert.strictEqual(
			await obsidianPage.read(yesterday.path),
			before.replace('km', 'mi')
		)
	})

	it('gives a goal a done badge of its own', async function () {
		const saved = await browser.executeObsidian(({ plugins }) => {
			const { settings } = plugins.obsidianTaskTimeTracker
			return { doneBadge: settings.doneBadge, goalBadges: settings.goalBadges }
		})
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.doneBadge = 'tick'
			plugin.settings.goalBadges = []
			await plugin.refreshViews()
		})
		try {
			await writeNote(today.path, [
				'- [ ] Anki',
				'      goal: cards 230/200',
				'- [ ] Read',
				'      goal: pages 30/20',
			])
			await openGoals()
			const ankiBadge = card('Anki · cards').$(
				'[role="img"][aria-label="Done"]'
			)
			const readBadge = card('Read · pages').$(
				'[role="img"][aria-label="Done"]'
			)
			await expectIcon(ankiBadge, 'lucide-check')

			await card('Anki · cards')
				.$('button[aria-label="Actions for Anki · cards"]')
				.click()
			const item = browser.$('.menu-item-title=Goal done badge…')
			await expect(item).toBeDisplayed()
			await item.click()
			const picker = browser.$('.prompt')
			await expect(picker.$('.suggestion-item.is-selected')).toHaveText(
				'Default (Tick)Current'
			)
			await browser.keys([...'troph'])
			await expect(picker.$('.suggestion-item.is-selected')).toHaveText(
				'Trophy'
			)
			await browser.keys(['Enter'])

			// Only that goal changes; the other one keeps the setting's badge.
			await expectIcon(ankiBadge, 'lucide-trophy')
			await expectIcon(readBadge, 'lucide-check')
		} finally {
			await browser.executeObsidian(async ({ plugins }, values) => {
				const plugin = plugins.obsidianTaskTimeTracker
				Object.assign(plugin.settings, values)
				await plugin.saveSettings()
				await plugin.refreshViews()
			}, saved)
		}
	})

	it('sets, edits and deletes a tag goal measured by covered time', async function () {
		let content = await writeNote(today.path, [
			'- [ ] Write #work',
			'      clock: 08:00 - 11:00',
			'- [ ] Email #work',
			'      clock: 10:00 - 12:00',
		])
		await openGoals()
		await browser.$('button=Add tag goal').click()

		const tagInput = browser.$(
			'.prompt input[placeholder="Set a time goal for which tag?"]'
		)
		await expect(tagInput).toBeDisplayed()
		await browser.keys([...'#work'])
		await expect(browser.$('.prompt .suggestion-item.is-selected')).toHaveText(
			'#work'
		)
		await browser.keys('Enter')
		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Time goal for #work')
		await prompt.$('input[type="text"]').setValue('6h')
		await expect(prompt.$('input[type="text"]')).toHaveValue('6h')
		await prompt.$('button=OK').click()

		content = await waitForChange(content)
		assert.deepStrictEqual(content.split('\n').slice(0, 4), [
			'---',
			'tag_goals:',
			'  - "#work 6h"',
			'---',
		])
		const tags = browser.$('[role="list"][aria-label="Tags"]')
		await expect(tags).toHaveChildren(1)
		// 08:00–11:00 and 10:00–12:00 overlap: 4h covered, not 5h.
		await expect(browser.$('[aria-label="Time spent on #work"]')).toHaveText(
			'4h'
		)

		await typeInto(field('Target of #work'), '<5h')
		content = await waitForChange(content)
		assert.strictEqual(content.split('\n')[2], '  - "#work <5h"')
		await expect(field('Target of #work')).toHaveValue('<5h')

		await card('#work').$('button[aria-label="Actions for #work"]').click()
		const deleteItem = browser.$(
			'.menu-item-title=Delete goal (this note only)'
		)
		await expect(deleteItem).toBeDisplayed()
		await deleteItem.click()
		content = await waitForChange(content)
		assert.strictEqual(content.startsWith('---'), false)
		await expect(noticeWith('Deleted the tag goal #work <5h')).toBeDisplayed()
		await clearDismissals()
	})

	it("suggests the latest day's tag goals and adds them", async function () {
		await writeNote(yesterday.path, [
			'---',
			'tag_goals:',
			'  - "#work 6h"',
			'---',
			'- [x] Write #work',
		])
		const content = await writeNote(today.path, ['- [ ] Write #work'])
		await openGoals()

		const suggested = browser.$(
			'[role="listitem"][aria-label="Suggested #work"]'
		)
		await expect(suggested).toHaveText(expect.stringContaining('6h'))
		await suggested.$('button[aria-label="Add #work to today"]').click()
		const added = await waitForChange(content)
		assert.deepStrictEqual(added.split('\n'), [
			'---',
			'tag_goals:',
			'  - "#work 6h"',
			'---',
			'- [ ] Write #work',
			'',
		])
		await expect(browser.$('[role="list"][aria-label="Tags"]')).toHaveChildren(
			1
		)
	})

	it("colors a tag's goals, and its tasks without a color, from the tag mapping", async function () {
		const saved = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.tagMappings
		)
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.tagMappings = [
				{ tag: '#work', icon: 'lucide-briefcase', color: 'rgb(18, 52, 86)' },
			]
			await plugin.refreshViews()
		})
		try {
			await writeNote(today.path, [
				'---',
				'tag_goals:',
				'  - "#work 6h"',
				'---',
				'- [ ] Write #work',
				'      clock: 08:00 - 09:00',
			])
			await openGoals()
			const work = card('#work')
			await expect(work).toHaveAttribute(
				'style',
				expect.stringContaining('--goal-color: rgb(18, 52, 86)')
			)
			await expectIcon(
				work.$('button[aria-label^="Icon of"]'),
				'lucide-briefcase'
			)

			await openDailyView('Timeline')
			await expect(
				browser.$('[aria-label^="Write, 08:00 to 09:00"]')
			).toHaveAttribute(
				'style',
				expect.stringContaining('--block-color: rgb(18, 52, 86)')
			)
		} finally {
			await browser.executeObsidian(async ({ plugins }, values) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.tagMappings = values
				await plugin.refreshViews()
			}, saved)
		}
	})
})
