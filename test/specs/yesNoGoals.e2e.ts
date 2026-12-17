import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { showControls } from './support/goalRows'
import { openDailyView } from './support/dailyView'
import { dayNote } from './support/days'
import { resetVault } from './support/vault'

/**
 * Yes/no goals: answered on their card, by the prompt of a ticked task,
 * added from the Add goal card, and merged in Manage goals. Each test
 * asserts the exact goal lines written.
 */

const today = dayNote(0)

async function writeNote(path: string, lines: string[]): Promise<string> {
	const content = `${lines.join('\n')}\n`
	await obsidianPage.write(path, content)
	return content
}

async function waitForChange(path: string, before: string): Promise<string> {
	await browser.waitUntil(
		async () => (await obsidianPage.read(path)) !== before,
		{ timeoutMsg: `${path} was not rewritten` }
	)
	return obsidianPage.read(path)
}

const card = (title: string) =>
	browser.$(`[role="listitem"][aria-label="${title}"]`)

const answerButton = (label: string, title: string) =>
	card(title).$(`button[aria-label="${label}"]`)

/** The modal on top of the stack, once it holds a picker or prompt. */
async function topModal() {
	await browser.waitUntil(
		async () => (await browser.$$('.modal-container').getElements()).length > 0
	)
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

describe('yes/no goals', function () {
	beforeEach(async function () {
		await resetVault()
	})

	it('answers a goal and an avoidance on their cards, and clears an answer', async function () {
		let content = await writeNote(today.path, [
			'- [ ] Evening',
			'      goal: stretched /yes',
			'      goal: snacks /no',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')

		await expect(
			browser.$('[role="list"][aria-label="Evening"]')
		).toHaveChildren(2)
		// The avoidance reads as the goal it is, and is on track until it slips.
		await expect(
			card('Evening · stretched').$(
				'[aria-label="Answer of Evening · stretched"]'
			)
		).toHaveText('Not yet')
		await expect(
			card('Evening · snacks').$('[aria-label="Answer of Evening · snacks"]')
		).toHaveText('On track')

		await showControls(card('Evening · stretched'))
		await answerButton('Done', 'Evening · stretched').click()
		content = await waitForChange(today.path, content)
		assert.deepStrictEqual(content.split('\n'), [
			'- [ ] Evening',
			'      goal: stretched yes/yes',
			'      goal: snacks /no',
			'',
		])
		await expect(answerButton('Done', 'Evening · stretched')).toHaveAttribute(
			'aria-pressed',
			'true'
		)
		await expect(
			card('Evening · stretched').$(
				'[aria-label="Answer of Evening · stretched"]'
			)
		).toHaveText('Done')

		// Slipped writes yes: the snack happened.
		await showControls(card('Evening · snacks'))
		await answerButton('Slipped', 'Evening · snacks').click()
		content = await waitForChange(today.path, content)
		assert.deepStrictEqual(content.split('\n'), [
			'- [ ] Evening',
			'      goal: stretched yes/yes',
			'      goal: snacks yes/no',
			'',
		])
		await expect(
			card('Evening · snacks').$('[aria-label="Answer of Evening · snacks"]')
		).toHaveText('Slipped')
		await expect(card('Evening · snacks')).toHaveElementClass('is-over')

		// Clicking the answer again clears it.
		await showControls(card('Evening · snacks'))
		await answerButton('Slipped', 'Evening · snacks').click()
		content = await waitForChange(today.path, content)
		assert.deepStrictEqual(content.split('\n'), [
			'- [ ] Evening',
			'      goal: stretched yes/yes',
			'      goal: snacks /no',
			'',
		])
		await expect(
			card('Evening · snacks').$('[aria-label="Answer of Evening · snacks"]')
		).toHaveText('On track')
	})

	it('asks every unanswered yes/no goal when its task is ticked, avoidances included', async function () {
		// A goal with a result, already recorded so the tick asks nothing of it.
		await writeNote(today.path, [
			'- [ ] Evening',
			'      goal: pages 30/30',
			'      goal: stretched /yes',
			'      goal: snacks /no',
		])
		await obsidianPage.openFile(today.path)
		await openDailyView('Tracker')
		// Only the amount has a bar: yes/no goals stay out of the tracker.
		const bars = browser.$('ul[aria-label="Goals"]')
		await expect(bars).toHaveChildren(1)
		await browser.$('input[aria-label="Mark Evening done"]').click()

		const first = await topModal()
		await expect(first.$('.modal-title')).toHaveText('Evening · stretched')
		await expect(first.$('button.mod-cta')).toHaveText('Done')
		await first.$('button=Not done').click()

		const second = await topModal()
		await expect(second.$('.modal-title')).toHaveText('Evening · snacks')
		await expect(second.$('button.mod-cta')).toHaveText('Kept')
		await second.$('button=Kept').click()

		await browser.waitUntil(
			async () =>
				(await obsidianPage.read(today.path)).includes('snacks no/no'),
			{ timeoutMsg: 'the answers were not written' }
		)
		assert.deepStrictEqual((await obsidianPage.read(today.path)).split('\n'), [
			'- [x] Evening',
			'      goal: pages 30/30',
			'      goal: stretched no/yes',
			'      goal: snacks no/no',
			'',
		])
	})

	it('adds a goal to avoid, two slips a week allowed, from the Add goal card', async function () {
		const content = await writeNote(today.path, ['- [ ] Evening'])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await browser.$('button=Add goal').click()

		const taskPicker = browser.$('.prompt')
		await expect(taskPicker.$('input')).toHaveAttribute(
			'placeholder',
			'Set a goal for which task?'
		)
		await browser.keys([...'Evening'])
		await expect(
			taskPicker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Evening'))
		await browser.keys('Enter')

		const metricInput = browser.$(
			'.prompt input[placeholder^="Which goal for Evening?"]'
		)
		await expect(metricInput).toBeDisplayed()
		await browser.keys([...'snacks'])
		await expect(browser.$('.prompt .suggestion-item.is-selected')).toHaveText(
			'New goal "snacks"…'
		)
		await browser.keys('Enter')

		const form = await topModal()
		await expect(form.$('.modal-title')).toHaveText('New goal for Evening')
		await expect(form.$('input[aria-label="Goal name"]')).toHaveValue('snacks')
		const type = form.$('select[aria-label="Type"]')
		await type.selectByAttribute('value', 'check')
		await expect(type).toHaveValue('check')
		const direction = form.$('select[aria-label="Goal"]')
		await expect(direction).toHaveValue('do')
		await direction.selectByAttribute('value', 'avoid')
		await expect(direction).toHaveValue('avoid')

		// A new goal starts on every day.
		const often = form.$('select[aria-label="How often"]')
		await expect(often).toHaveValue('day')
		await often.selectByAttribute('value', 'week')
		await expect(often).toHaveValue('week')

		const count = form.$('input[aria-label="Slips allowed"]')
		await expect(count).toBeDisplayed()
		await count.setValue('2')
		await expect(count).toHaveValue('2')
		await form.$('button=Add goal').click()

		const written = await waitForChange(today.path, content)
		assert.deepStrictEqual(written.split('\n'), [
			'- [ ] Evening',
			'      goal: snacks /no 2x @week',
			'',
		])
		await expect(card('Evening · snacks (this week)')).toBeDisplayed()
	})

	it('adds a goal on a yes/no metric in use from a form asking only how often', async function () {
		await writeNote('2026-08-01.md', [
			'- [ ] Morning',
			'      goal: stretched yes/yes',
		])
		await browser.waitUntil(() =>
			browser.executeObsidian(({ plugins }) =>
				plugins.obsidianTaskTimeTracker.vaultTasks
					.metrics()
					.some((metric) => metric.metric === 'stretched')
			)
		)
		const content = await writeNote(today.path, ['- [ ] Evening'])
		await obsidianPage.openFile(today.path)
		await openDailyView('Goals')
		await browser.$('button=Add goal').click()

		const taskPicker = browser.$('.prompt')
		await expect(taskPicker.$('input')).toHaveAttribute(
			'placeholder',
			'Set a goal for which task?'
		)
		await browser.keys([...'Evening'])
		await expect(
			taskPicker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Evening'))
		await browser.keys('Enter')

		const metricInput = browser.$(
			'.prompt input[placeholder^="Which goal for Evening?"]'
		)
		await expect(metricInput).toBeDisplayed()
		await browser.keys([...'stretched'])
		const existing = browser.$('.prompt').$('.suggestion-item*=yes/no')
		await expect(existing).toHaveText(expect.stringContaining('stretched'))
		await existing.click()

		// The metric's name and type are settled: the form has neither.
		const form = await topModal()
		await expect(form.$('.modal-title')).toHaveText(
			'Goal "stretched" for Evening'
		)
		await expect(form.$('.setting-item-name')).toHaveText('Goal')
		const direction = form.$('select[aria-label="Goal"]')
		await expect(direction).toHaveValue('do')
		const often = form.$('select[aria-label="How often"]')
		await expect(often).toHaveValue('day')
		await often.selectByAttribute('value', 'week')
		await expect(often).toHaveValue('week')

		const count = form.$('input[aria-label="Days"]')
		await expect(count).toBeDisplayed()
		await count.setValue('3')
		await expect(count).toHaveValue('3')
		await form.$('button=Add goal').click()

		const written = await waitForChange(today.path, content)
		assert.deepStrictEqual(written.split('\n'), [
			'- [ ] Evening',
			'      goal: stretched /yes 3x @week',
			'',
		])
		await expect(card('Evening · stretched (this week)')).toBeDisplayed()
	})

	it('merges two yes/no goals in Manage goals, a slip on either line kept', async function () {
		const path = '2026-08-02.md'
		const before = await writeNote(path, [
			'- [ ] Evening',
			'      goal: snacks no/no',
			'      goal: sweets yes/no',
		])
		await browser.waitUntil(
			() =>
				browser.executeObsidian(
					({ plugins }, path) =>
						plugins.obsidianTaskTimeTracker.vaultTasks
							.notes()
							.some(
								(note) =>
									note.path === path &&
									note.tasks.some((task) => task.goals.length === 2)
							),
					path
				),
			{ timeoutMsg: 'the index did not pick the goals up' }
		)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:manage-metrics'
		)
		const panel = browser.$(
			'.task-time-tracker-manager-modal [aria-labelledby="task-time-tracker-manager-tab-metrics"]'
		)
		await expect(panel.$('table')).toBeDisplayed()
		// A yes/no goal has no unit and counts its yes out of its lines.
		// Rows: snacks, sweets (one task each, by name), then the time goals.
		// Cells: select, swatch, icon, goal, unit, total shows, tasks, total.
		await expect(panel.$('tbody')).toHaveChildren(3)
		await expect(panel.$('tbody tr:nth-child(2) td:nth-of-type(4)')).toHaveText(
			'sweets'
		)
		await expect(panel.$('tbody tr:nth-child(2) td:nth-of-type(5)')).toHaveText(
			'yes/no'
		)
		await expect(panel.$('tbody tr:nth-child(2) td:nth-of-type(8)')).toHaveText(
			'1 of 1 yes'
		)

		await panel.$('input[aria-label="Select snacks"]').click()
		await panel.$('input[aria-label="Select sweets"]').click()
		await expect(panel).toHaveText(expect.stringContaining('2 selected'))
		await panel.$('button=Merge…').click()

		const confirm = await topModal()
		await expect(confirm.$('.modal-title')).toHaveText('Merge 2 goals')
		const mergeButton = confirm.$('button=Merge')
		await expect(mergeButton).toBeDisabled()
		await confirm.$('select').selectByVisibleText('snacks')
		await confirm.$('input[type="text"]').setValue('snacks')
		await expect(mergeButton).toBeEnabled()
		await mergeButton.click()
		await waitForChange(path, before)

		// Kept on one line, slipped on the other: a slip.
		assert.strictEqual(
			await obsidianPage.read(path),
			['- [ ] Evening', '      goal: snacks yes/no', ''].join('\n')
		)
	})
})
