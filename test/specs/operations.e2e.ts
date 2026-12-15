import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'
import { obsidianPage } from 'wdio-obsidian-service'
import { hoverForTooltip, waitForNoTooltip } from './support/tooltip'
import { resetVault } from './support/vault'

/**
 * Bulk operations driven through the real UI (row buttons, selection bar,
 * confirmations, chip editor) on the fixture vault, asserting the exact
 * markdown written. Every
 * UI transition is asserted too, so a recorded trace shows each state — with
 * positive matchers only: the trace recorder renders `.not` ones as failed.
 */

const MODAL = '.task-time-tracker-manager-modal'

async function openManager() {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:manage-tasks'
	)
	const modal = browser.$(MODAL)
	await expect(modal).toBeDisplayed()
	await expect(modal.$('table')).toBeDisplayed()
	return modal
}

/** The last opened modal, i.e. the one on top of the stack. */
async function topModal() {
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

/** The modal that just opened, checked by its title. */
async function expectModal(title: string) {
	const modal = await topModal()
	await expect(modal.$('.modal-title')).toHaveText(title)
	return modal
}

async function clickButton(scope: ChainablePromiseElement, text: string) {
	const button = scope.$(`button=${text}`)
	await expect(button).toBeEnabled()
	await button.click()
}

/**
 * The exact task names the manager lists, in table order — the precise,
 * positive way to say what a bulk operation left behind. Single-element
 * matchers only: the trace recorder does not capture element-array ones.
 */
async function expectTaskNames(
	manager: ChainablePromiseElement,
	names: string[]
) {
	await expect(manager.$('tbody')).toHaveChildren(names.length)
	for (const [index, name] of names.entries()) {
		await expect(
			manager.$(`tbody tr:nth-child(${index + 1}) .name`)
		).toHaveText(name)
	}
}

/** Name and total time of a table row (1-based, in table order). */
async function expectRow(
	manager: ChainablePromiseElement,
	row: number,
	name: string,
	total: string
) {
	await expect(manager.$(`tbody tr:nth-child(${row}) .name`)).toHaveText(name)
	// Cells: select, swatch, name, notes, last used, total, menu.
	await expect(
		manager.$(`tbody tr:nth-child(${row}) td:nth-of-type(6)`)
	).toHaveText(total)
}

/** Wait for the bulk run to land in the file. */
async function waitForChange(path: string, before: string) {
	await browser.waitUntil(
		async () => (await obsidianPage.read(path)) !== before,
		{ timeout: 10000, timeoutMsg: `${path} was not rewritten` }
	)
}

async function closeModals() {
	for (let i = 0; i < 4; i++) {
		const open = await browser.$$('.modal-container').getElements()
		if (open.length === 0) break
		await browser.keys('Escape')
		await browser.pause(100)
	}
}

describe('bulk operations', function () {
	beforeEach(async function () {
		await closeModals()
		await resetVault()
	})

	it('renames a task, merging into an existing line of the new name', async function () {
		const before = await obsidianPage.read('2026-08-02.md')
		const manager = await openManager()
		await browser.$('button[aria-label="Rename Deep wok"]').click()

		const prompt = await expectModal('Rename "Deep wok"')
		const input = prompt.$('input[type="text"]')
		await expect(input).toHaveValue('Deep wok')
		await input.setValue('Deep work')
		await expect(input).toHaveValue('Deep work')
		await clickButton(prompt, 'Rename')

		const confirm = await expectModal('Rename "Deep wok"')
		await expect(confirm).toHaveText(
			expect.stringContaining('Rename "Deep wok" to "Deep work" across 2 notes')
		)
		await clickButton(confirm, 'Rename')
		await waitForChange('2026-08-02.md', before)
		// "Deep wok" folded into "Deep work".
		await expectTaskNames(manager, [
			'Email',
			'Task A',
			'Task B',
			'Deep work',
			'Workout',
		])

		expect(await obsidianPage.read('2026-08-02.md')).toBe(
			[
				'- [ ] Deep work #focus',
				'      clock: 09:00 - 09:45',
				'      clock: 10:00 - 10:20',
				'- [ ] Task A #project',
				'      clock: 11:00 - 11:30',
				'- [ ] Task B',
				'      clock: 11:30 - 12:00',
				'',
			].join('\n')
		)
	})

	it('merges selected tasks, joining touching and overlapping clocks', async function () {
		const before = await obsidianPage.read('2026-08-03.md')
		const manager = await openManager()
		// 1h each: 30m + 30m on Task A, 30m + 30m on Task B.
		await expectRow(manager, 2, 'Task A', '1h 00m')
		await expectRow(manager, 3, 'Task B', '1h 00m')
		await browser.$('input[aria-label="Select Task A"]').click()
		await browser.$('input[aria-label="Select Task B"]').click()
		await expect(manager).toHaveText(expect.stringContaining('2 selected'))
		await clickButton(manager, 'Merge…')

		const confirm = await expectModal('Merge 2 tasks')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				'Merge "Task A", "Task B" into the surviving name'
			)
		)
		const mergeButton = confirm.$('button=Merge')
		await expect(mergeButton).toBeDisabled()
		await confirm.$('select').selectByVisibleText('Task A')
		await confirm.$('input[type="text"]').setValue('Task A')
		await expect(mergeButton).toBeEnabled()
		await mergeButton.click()
		await waitForChange('2026-08-03.md', before)
		// "Task B" folded into "Task A".
		await expectTaskNames(manager, [
			'Email',
			'Task A',
			'Deep work',
			'Deep wok',
			'Workout',
		])
		// Not 2h: the touching clocks (11:00–11:30 + 11:30–12:00) join into
		// one hour and the overlapping ones (09:00–09:30 + 09:15–09:45) into
		// 45 minutes, so the merged task carries 1h 45m.
		await expectRow(manager, 2, 'Task A', '1h 45m')

		expect(await obsidianPage.read('2026-08-02.md')).toBe(
			[
				'- [ ] Deep work #focus',
				'      clock: 09:00 - 09:45',
				'- [ ] Deep wok #project',
				'      clock: 10:00 - 10:20',
				'- [ ] Task A #project',
				'      clock: 11:00 - 12:00',
				'',
			].join('\n')
		)
		expect(await obsidianPage.read('2026-08-03.md')).toBe(
			[
				'- [ ] Task A #project',
				'      clock: 09:00 - 09:45',
				'- [ ] Email',
				'',
			].join('\n')
		)
	})

	it('merges tasks with goals, combining the same metric and the time goals', async function () {
		await obsidianPage.write(
			'2026-08-02.md',
			[
				'- [ ] Deep work #focus',
				'      clock: 09:00 - 09:45',
				'- [ ] Deep wok #project',
				'      clock: 10:00 - 10:20',
				'- [ ] Task A #project',
				'      goal: pages 3/10',
				'      clock: 11:00 - 11:30',
				'- [ ] Task B',
				'      goal: pages 2/5',
				'      clock: 11:30 - 12:00',
				'',
			].join('\n')
		)
		const before = [
			'- [ ] Task A #project',
			'      goal: 1h',
			'      plan: 09:00 - 10:00',
			'      clock: 09:00 - 09:30',
			'- [ ] Task B #project',
			'      goal: 30m',
			'      goal: calories 200 kcal',
			'      plan: 14:00 - 15:00',
			'      plan: 10:00 - 10:30',
			'      clock: 09:15 - 09:45',
			'- [ ] Email',
			'',
		].join('\n')
		await obsidianPage.write('2026-08-03.md', before)
		// The preview reads the index: wait for it to hold the goals written.
		await browser.waitUntil(
			() =>
				browser.executeObsidian(
					({ plugins }) =>
						plugins.obsidianTaskTimeTracker.vaultTasks
							.occurrences('Task B')
							.reduce((sum, { task }) => sum + task.goals.length, 0) === 3
				),
			{ timeoutMsg: 'the index did not pick the goals up' }
		)

		const manager = await openManager()
		await browser.$('input[aria-label="Select Task A"]').click()
		await browser.$('input[aria-label="Select Task B"]').click()
		await expect(manager).toHaveText(expect.stringContaining('2 selected'))
		await clickButton(manager, 'Merge…')

		const confirm = await expectModal('Merge 2 tasks')
		// Pages on the 2nd and the time goals on the 3rd: two lines each.
		await expect(confirm).toHaveText(
			expect.stringContaining('4 goals will be combined on 2 days.')
		)
		await expect(confirm).toHaveText(
			expect.stringContaining('1 plan line removed by joining')
		)
		const mergeButton = confirm.$('button=Merge')
		await expect(mergeButton).toBeDisabled()
		await confirm.$('select').selectByVisibleText('Task A')
		await confirm.$('input[type="text"]').setValue('Task A')
		await expect(mergeButton).toBeEnabled()
		await mergeButton.click()
		await waitForChange('2026-08-03.md', before)
		await expectTaskNames(manager, [
			'Email',
			'Task A',
			'Deep work',
			'Deep wok',
			'Workout',
		])

		// Pages add up (3 + 2 of 10 + 5); calories, on Task B only, moves over.
		assert.strictEqual(
			(await obsidianPage.read('2026-08-02.md'))
				.split('\n')
				.slice(4)
				.join('\n'),
			[
				'- [ ] Task A #project',
				'      goal: pages 5/15',
				'      clock: 11:00 - 12:00',
				'',
			].join('\n')
		)
		// Two "at least" time goals add up: 1h + 30m.
		assert.strictEqual(
			await obsidianPage.read('2026-08-03.md'),
			[
				'- [ ] Task A #project',
				'      goal: 1h30m',
				'      goal: calories 200 kcal',
				// Slots that touch become one, as clocks do.
				'      plan: 09:00 - 10:30',
				'      plan: 14:00 - 15:00',
				'      clock: 09:00 - 09:45',
				'- [ ] Email',
				'',
			].join('\n')
		)
	})

	it('deletes a task from every note after typing its name', async function () {
		const before = await obsidianPage.read('2026-08-01.md')
		const manager = await openManager()
		await browser.$('input[aria-label="Select Email"]').click()
		await expect(manager).toHaveText(expect.stringContaining('1 selected'))
		await clickButton(manager, 'Delete…')

		const confirm = await expectModal('Delete "Email"')
		await expect(confirm).toHaveText(
			expect.stringContaining('Delete "Email" from 2 notes')
		)
		// The ritual: the button only enables once the exact name is typed.
		const deleteButton = confirm.$('button=Delete')
		await expect(deleteButton).toBeDisabled()
		await confirm.$('input[type="text"]').setValue('Email')
		await expect(deleteButton).toBeEnabled()
		await deleteButton.click()
		await waitForChange('2026-08-01.md', before)
		await expectTaskNames(manager, [
			'Task A',
			'Task B',
			'Deep work',
			'Deep wok',
			'Workout',
		])

		expect(await obsidianPage.read('2026-08-01.md')).toBe(
			[
				'- [ ] Deep work #project',
				'      clock: 09:00 - 10:30',
				'- [x] Workout #routine',
				'      clock: 07:00 - 07:45',
				'',
			].join('\n')
		)
		expect(await obsidianPage.read('2026-08-03.md')).toBe(
			[
				'- [ ] Task A #project',
				'      clock: 09:00 - 09:30',
				'- [ ] Task B #project',
				'      clock: 09:15 - 09:45',
				'',
			].join('\n')
		)
	})

	/** Write the note with the user's own line under Task B, once indexed. */
	async function writeUserLine(): Promise<{ path: string; before: string }> {
		const path = '2026-08-03.md'
		const before = [
			'- [ ] Task A #project',
			'      clock: 09:00 - 09:30',
			'- [ ] Task B',
			'    - ask Anne first',
			'      clock: 09:15 - 09:45',
			'- [ ] Email',
			'',
		].join('\n')
		await obsidianPage.write(path, before)
		await browser.waitUntil(
			() =>
				browser.executeObsidian(({ plugins }) =>
					plugins.obsidianTaskTimeTracker.vaultTasks
						.occurrences('Task B')
						.some(({ task }) => task.userLines.length > 0)
				),
			{ timeoutMsg: 'the index did not pick the line up' }
		)
		return { path, before }
	}

	it('moves what the user wrote under a merged task along with it', async function () {
		const { path, before } = await writeUserLine()
		const manager = await openManager()
		await browser.$('input[aria-label="Select Task A"]').click()
		await browser.$('input[aria-label="Select Task B"]').click()
		await expect(manager).toHaveText(expect.stringContaining('2 selected'))
		await clickButton(manager, 'Merge…')

		const confirm = await expectModal('Merge 2 tasks')
		await confirm.$('select').selectByVisibleText('Task A')
		await confirm.$('input[type="text"]').setValue('Task A')
		await expect(confirm.$('button=Merge')).toBeEnabled()
		await confirm.$('button=Merge').click()
		await waitForChange(path, before)
		assert.strictEqual(
			await obsidianPage.read(path),
			[
				'- [ ] Task A #project',
				'      clock: 09:00 - 09:45',
				'    - ask Anne first',
				'- [ ] Email',
				'',
			].join('\n')
		)
	})

	it('keeps what the user wrote under a deleted task, under a bullet', async function () {
		const { path, before } = await writeUserLine()
		const manager = await openManager()
		await browser.$('input[aria-label="Select Task B"]').click()
		await expect(manager).toHaveText(expect.stringContaining('1 selected'))
		await clickButton(manager, 'Delete…')

		const confirm = await expectModal('Delete "Task B"')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				'What you wrote under 1 task line stays, under a plain bullet.'
			)
		)
		await confirm.$('input[type="text"]').setValue('Task B')
		await expect(confirm.$('button=Delete')).toBeEnabled()
		await confirm.$('button=Delete').click()
		await waitForChange(path, before)
		assert.strictEqual(
			await obsidianPage.read(path),
			[
				'- [ ] Task A #project',
				'      clock: 09:00 - 09:30',
				'- Task B',
				'    - ask Anne first',
				'- [ ] Email',
				'',
			].join('\n')
		)
	})

	it('sets the tags of every line through the chip editor', async function () {
		const before = await obsidianPage.read('2026-08-01.md')
		const manager = await openManager()
		await browser.$('button[aria-label="Change tags of Deep work"]').click()

		// Drifting: #project on the 1st note, #focus on the 2nd, so both
		// chips show their coverage.
		const editor = await expectModal('Tags of "Deep work"')
		const chips = editor.$$('.task-time-tracker-chip')
		await expect(chips).toBeElementsArrayOfSize(2)
		await expect(
			editor.$$('.task-time-tracker-chip-coverage')
		).toBeElementsArrayOfSize(2)

		await editor.$('button[aria-label="Remove #project"]').click()
		await expect(editor.$$('.task-time-tracker-chip')).toBeElementsArrayOfSize(
			1
		)

		const input = editor.$('.task-time-tracker-chips-input')
		await input.setValue('deep')
		await browser.keys('Enter')
		await expect(editor.$$('.task-time-tracker-chip')).toBeElementsArrayOfSize(
			2
		)
		await expect(editor).toHaveText(expect.stringContaining('#deep'))
		await clickButton(editor, 'Apply')

		const confirm = await expectModal('Tags of "Deep work"')
		await expect(confirm).toHaveText(
			expect.stringContaining(
				'Set the tags of "Deep work" to "#focus", "#deep"'
			)
		)
		await clickButton(confirm, 'Apply')
		await waitForChange('2026-08-01.md', before)
		await expect(manager.$('table')).toHaveText(
			expect.stringContaining('#deep')
		)

		expect((await obsidianPage.read('2026-08-01.md')).split('\n')[0]).toBe(
			'- [ ] Deep work #focus #deep'
		)
		expect((await obsidianPage.read('2026-08-02.md')).split('\n')[0]).toBe(
			'- [ ] Deep work #focus #deep'
		)
	})
	it("shows a task's inherited color, and goes back to it from its own", async function () {
		const saved = await browser.executeObsidian(({ plugins }) => {
			const { taskColors, tagMappings } =
				plugins.obsidianTaskTimeTracker.settings
			return { taskColors, tagMappings }
		})
		const setColors = (values: typeof saved) =>
			browser.executeObsidian(async ({ plugins }, values) => {
				const plugin = plugins.obsidianTaskTimeTracker
				Object.assign(plugin.settings, values)
				await plugin.saveSettings()
			}, values)
		await setColors({
			taskColors: {},
			tagMappings: [{ tag: '#project', color: 'var(--color-blue)' }],
		})
		try {
			const manager = await openManager()
			const swatch = manager.$('button[aria-label="Set color of Task A"]')
			const expectOrigin = async (origin: string) => {
				// Off the swatch first: the tooltip is read as the pointer enters.
				await manager.$('.modal-title').moveTo()
				await waitForNoTooltip()
				await hoverForTooltip(swatch)
				await expect(browser.$('.tooltip')).toHaveText(
					expect.stringContaining(origin)
				)
			}
			const pick = async (choice: string) => {
				await swatch.click()
				const entry = browser.$(`.menu-item-title=${choice}`)
				await expect(entry).toBeDisplayed()
				await entry.click()
			}

			await expectOrigin('Blue, from #project')
			await pick('Red')
			await expectOrigin("Own color, replaces #project's")
			await pick("Use #project's color")
			await expectOrigin('Blue, from #project')
		} finally {
			await setColors(saved)
		}
	})
})
