import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { restoreTimeOfDay, setTimeOfDay } from './support/clock'
import { selectDailyViewTab } from './support/dailyView'
import { dayNote, isoDateTime } from './support/days'
import { setSidebarWidth } from './support/goalRows'
import { holdNotes, releaseNotes } from './support/heldNotes'
import { clickNoticeButton, noticeWith } from './support/notices'
import { resetVault } from './support/vault'

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Every test runs at noon, here and in the page. The notes go hours back
 * from now, which right after midnight is another day: the clocks landed on
 * the wrong evening (ten tests failed at 00:24, six at 02:25), and one
 * running since the day before asks when it stopped (2026-12-30).
 */
let toNoon = 0
const fromNow = (minutes: number) =>
	new Date(Date.now() + toNoon + minutes * 60000)
/** `HH:MM` some minutes before now. */
const ago = (minutes: number) => {
	const at = fromNow(-minutes)
	return `${pad(at.getHours())}:${pad(at.getMinutes())}`
}

/** The points of the loader's last facet once placed (core/manage/hourglass.ts). */
const LAST_FACET = '75,135 120,135 120,105 120,105'

let today = dayNote(0)
const head = () => [
	'---',
	`day_start: ${isoDateTime(fromNow(-5 * 60))}`,
	`day_end: ${isoDateTime(fromNow(3 * 60))}`,
	'---',
]
const tasks = () => [
	'- [ ] Write report',
	'      goal: 3h',
	'      estimate: 2h30m',
	`      clock: ${ago(280)} - ${ago(150)}`,
	`      clock: ${ago(30)} - now`,
	'- [ ] Read papers',
	'      estimate: 2h',
	'- [ ] Groceries',
]

/** The note's task lines, without its frontmatter and running times. */
async function taskLines(): Promise<string[]> {
	const content = await obsidianPage.read(today.path)
	return content
		.split('---\n')
		.slice(2)
		.join('---\n')
		.trim()
		.split('\n')
		.filter((line) => !line.includes('clock:'))
}

async function waitForLines(expected: string[]) {
	await browser.waitUntil(
		async () => JSON.stringify(await taskLines()) === JSON.stringify(expected),
		{ timeoutMsg: 'the note did not change as expected' }
	)
	assert.deepStrictEqual(await taskLines(), expected)
}

/**
 * Set the tab's end of day some minutes from now. Through the DOM: which
 * keys a time field takes depends on the machine's locale (12 or 24 hours).
 */
async function setEndOfDay(minutes: number) {
	const field = browser.$('input[aria-label="End of day"]')
	await expect(field).toBeDisplayed()
	const time = ago(-minutes)
	await browser.execute(
		(el, time) => {
			const input = el as unknown as HTMLInputElement
			input.focus()
			input.value = time
			input.blur()
			// A window without the focus sends no blur of its own.
			input.dispatchEvent(new FocusEvent('blur'))
		},
		await field.getElement(),
		time
	)
	await expect(field).toHaveValue(time)
}

/** Write the note's own end of day some minutes from now. */
async function writeDayEnd(minutes: number) {
	const content = await obsidianPage.read(today.path)
	const end = isoDateTime(fromNow(minutes))
	await obsidianPage.write(
		today.path,
		content.replace(/^day_end: .*$/m, `day_end: ${end}`)
	)
}

describe('Plan tab', function () {
	beforeEach(async function () {
		await resetVault()
		// A sheet left by the previous test stays with the view, its zoom and
		// scroll with the note; closing the view saves them.
		await browser.executeObsidian(({ app }) => {
			app.workspace.detachLeavesOfType('task-time-tracker-daily-view')
		})
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.planViews = {}
			plugin.settings.planCompressed = false
			plugin.settings.ignoredPlanSuggestions = []
			plugin.settings.ignoredPlanWarnings = []
			await plugin.saveSettings()
		})
		today = dayNote(0)
		toNoon = new Date().setHours(12, 0) - Date.now()
		await setTimeOfDay('12:00')
		await obsidianPage.write(today.path, [...head(), ...tasks()].join('\n'))
		await obsidianPage.openFile(today.path)
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:open-plan-tab'
		)
		await selectDailyViewTab('Plan')
		await expect(browser.$('.hourglass')).toBeDisplayed()
	})

	afterEach(restoreTimeOfDay)

	/** Open the menu of Read papers' layer, check its entries, pick `choice`. */
	async function chooseFromLayerMenu(choice: string) {
		// Write report is over its estimate already: only Read papers is left.
		const actions = browser.$(
			'button[aria-label="Estimate actions for Read papers"]'
		)
		await expect(actions).toBeDisplayed()
		await actions.click()
		const menu = browser.$('.menu')
		const groups = [
			['Complete task', 'Show task tracker'],
			[
				'Migrate estimate…',
				'Move to tomorrow',
				'Estimate warnings…',
				'Show estimate line',
				'Delete estimate',
			],
		]
		for (const [at, titles] of groups.entries()) {
			const group = menu.$$('.menu-group')[at]!
			await expect(group).toHaveChildren(titles.length)
			for (const [index, title] of titles.entries()) {
				await expect(group.$(`.menu-item:nth-child(${index + 1})`)).toHaveText(
					title
				)
			}
		}
		await menu.$(`.menu-item*=${choice}`).click()
	}

	it('goes to the estimate line from its layer’s menu', async function () {
		await chooseFromLayerMenu('Show estimate line')
		const cursorLine = () =>
			browser.executeObsidian(({ app }) => {
				const editor = app.workspace.activeEditor?.editor
				return editor ? editor.getLine(editor.getCursor().line) : null
			})
		await browser.waitUntil(
			async () => (await cursorLine())?.trim() === 'estimate: 2h',
			{ timeoutMsg: 'the note did not open at the estimate line' }
		)
		assert.strictEqual((await cursorLine())?.trim(), 'estimate: 2h')
	})

	it('migrates an estimate to another task, then undoes it', async function () {
		await chooseFromLayerMenu('Migrate estimate…')
		const picker = browser.$('.prompt')
		await expect(picker).toBeDisplayed()
		await expect(picker.$('input')).toHaveAttribute(
			'placeholder',
			'Migrate the estimate of Read papers to…'
		)
		await browser.keys([...'Write rep'])
		const row = picker.$('.suggestion-item*=Write report')
		await expect(row).toBeDisplayed()
		await row.click()

		// Write report had 2h30m of its own: 2h30m + 2h.
		const notice = noticeWith(
			'Moved the 2h 00m estimate of "Read papers" to "Write report", now 4h 30m.'
		)
		await expect(notice).toBeDisplayed()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 4h30m',
			'- [ ] Read papers',
			'- [ ] Groceries',
		])
		await expect(
			browser.$('button[aria-label="Estimate actions for Write report"]')
		).toBeDisplayed()

		await clickNoticeButton(notice, 'Undo')
		await waitForLines(tasks().filter((line) => !line.includes('clock:')))
	})

	it('completes a task from its layer’s menu', async function () {
		await chooseFromLayerMenu('Complete task')
		await waitForLines(
			tasks()
				.filter((line) => !line.includes('clock:'))
				.map((line) => line.replace('[ ] Read papers', '[x] Read papers'))
		)
		// Nothing is left of any estimate: the report is over its own.
		await browser.waitUntil(
			async () =>
				!(await browser
					.$('button[aria-label="Estimate actions for Read papers"]')
					.isExisting())
		)
	})

	it('stops the clock of a running task it completes', async function () {
		await obsidianPage.write(
			today.path,
			[
				...head(),
				'- [ ] Read papers',
				'      estimate: 2h',
				`      clock: ${ago(30)} - now`,
			].join('\n')
		)
		await expect(
			browser.$('.hourglass').$('.amount*=1h 30m of')
		).toBeDisplayed()
		await chooseFromLayerMenu('Complete task')
		await waitForLines(['- [x] Read papers', '      estimate: 2h'])
		assert.doesNotMatch(await obsidianPage.read(today.path), /- now/)
	})

	it('shows a task’s row in the Tracker from its layer’s menu', async function () {
		await chooseFromLayerMenu('Show task tracker')
		await expect(browser.$('[role="tab"][aria-selected="true"]')).toHaveText(
			'Tracker'
		)
		const row = browser.$('[role="tabpanel"] li[aria-current="true"]')
		await expect(row).toBeDisplayed()
		await expect(row).toHaveText(expect.stringContaining('Read papers'))
		// The next press anywhere takes the mark away.
		await browser.$('#plan-title').click()
		await browser.waitUntil(async () => !(await row.isExisting()))
	})

	it('tops up an estimate from a warning', async function () {
		const warnings = browser.$('button*=warning')
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await warnings.click()
		await expect(
			browser.$('[role="dialog"][aria-label="Warnings"]')
		).toBeDisplayed()
		const fix = browser.$('button=Top up to 3h 00m')
		await expect(fix).toBeDisplayed()
		await fix.click()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 3h',
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Groceries',
		])
		await expect(browser.$('button*=warning')).toHaveText(
			expect.stringContaining('No warnings')
		)
	})

	it('plans a task behind pace from its warning, its suggestion not ignored', async function () {
		await obsidianPage.write(
			today.path,
			[...head(), '- [ ] Run', '      goal: 1h @week'].join('\n')
		)
		// The earlier days of the vault have no Run: behind from the first day.
		const warnings = browser.$('button*=warning')
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await expect(browser.$('button*=suggestion')).toHaveText(
			expect.stringContaining('1 suggestion')
		)
		await warnings.click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await expect(sheet).toHaveText(
			expect.stringContaining('Run: weekly goal behind pace')
		)
		const add = sheet.$('button=Add with 1h 00m')
		await expect(add).toBeDisplayed()
		await add.click()
		await waitForLines([
			'- [ ] Run',
			'      goal: 1h @week',
			'      estimate: 1h',
		])
		await expect(warnings).toHaveText(expect.stringContaining('No warnings'))
	})

	it('looks for a tag’s tasks from the warning on its goal', async function () {
		await obsidianPage.write(
			dayNote(-7).path,
			['- [ ] Swim #sport', '      clock: 09:00 - 09:20'].join('\n')
		)
		const [open, ...rest] = head()
		await obsidianPage.write(
			today.path,
			[
				open,
				'tag_goals:',
				"  - '#sport 2h'",
				...rest,
				'- [ ] Run #sport',
				'      estimate: 30m',
				'- [ ] Read papers',
				'      estimate: 15m',
			].join('\n')
		)
		const warnings = browser.$('button*=warning')
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await warnings.click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await expect(sheet).toHaveText(
			expect.stringContaining('#sport: daily goal of 2h 00m won’t be reached')
		)
		await sheet.$('button=Edit estimates').click()

		const search = browser.$('input[aria-label="Task to plan"]')
		await expect(search).toBeFocused()
		await expect(search).toHaveValue('#sport ', { trim: false })
		// The note's task, then the other notes': only those with the tag.
		const list = browser.$('[role="listbox"][aria-label="Suggestions"]')
		await expect(list.$$('[role="option"]')[0]!).toHaveText(
			expect.stringMatching(/^Run/)
		)
		await expect(list.$('[role="option"]*=Swim')).toBeDisplayed()
		const names = await list
			.$$('[role="option"]')
			.map(async (option) => (await option.getText()).split('\n')[0])
		assert.ok(!names.some((name) => name?.includes('Read papers')))

		await browser.keys('Enter')
		await expect(browser.$('.modal-title')).toHaveText('Plan Run')
		const field = browser.$('.modal input[type="text"]')
		await expect(field).toHaveValue('30m')
		await field.setValue('2h')
		await browser.keys('Enter')
		await waitForLines([
			'- [ ] Run #sport',
			'      estimate: 2h',
			'- [ ] Read papers',
			'      estimate: 15m',
		])
		await expect(warnings).toHaveText(expect.stringContaining('No warnings'))
	})

	it('makes a day over capacity fit from its warning', async function () {
		const full = [
			'- [ ] Write report',
			'      estimate: 4h',
			'- [ ] Read papers',
			'      estimate: 2h',
		]
		await obsidianPage.write(today.path, [...head(), ...full].join('\n'))
		const warnings = browser.$('button*=warning')
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await warnings.click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await expect(sheet).toBeDisplayed()

		const later = sheet.$('button*=End day later, at')
		await expect(later).toBeDisplayed()
		await later.click()
		await expect(sheet.$('p')).toHaveText('The plan fits your day.')
		await expect(browser.$('.hourglass .time-left')).toHaveText(
			expect.stringMatching(/^6h 0[45]m/)
		)
		assert.deepStrictEqual(await taskLines(), full)

		// A press outside the sheet closes it.
		await browser.$('button[aria-label="Reset the end of day"]').click()
		await expect(warnings).toHaveText(expect.stringContaining('1 warning'))
		await warnings.click()
		await expect(sheet).toBeDisplayed()
		const shorten = sheet.$('button*=Shorten estimates by')
		await expect(shorten).toBeDisplayed()
		await shorten.click()
		await expect(sheet.$('p')).toHaveText('The plan fits your day.')
		// The minutes depend on when the test runs: up to 5 of them stay free.
		await expect(browser.$('.hourglass .time-left')).toHaveText(
			expect.stringMatching(/^(3h 00m|2h 5[89]m)/)
		)
	})

	it('plans a suggested task with its estimate', async function () {
		await browser.$('button*=suggestion').click()
		await expect(
			browser.$('[role="dialog"][aria-label="Suggestions"]')
		).toBeDisplayed()
		// A new task, with no history: 30 minutes.
		const plan = browser.$('button[aria-label="Add Groceries"]')
		await expect(plan).toBeDisplayed()
		await expect(
			browser.$('input[aria-label="Estimate of Groceries"]')
		).toHaveValue('30m')
		await plan.click()
		// The new layer pulses, for under two seconds.
		await browser.waitUntil(
			() =>
				browser.execute(() =>
					document
						.getAnimations()
						.some(({ id }) => id === 'task-time-tracker-pulse')
				),
			{ interval: 50, timeoutMsg: 'the added layer did not pulse' }
		)
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Groceries',
			'      estimate: 30m',
		])
	})

	/** Wait for a task's layer to lie whole between the view's top and the sheet. */
	async function expectClearOfSheet(task: string, title: string) {
		const sheet = browser.$(`[role="dialog"][aria-label="${title}"]`)
		const measure = () =>
			browser.execute(
				(name, title) => {
					const field = document.querySelector(
						`input[aria-label="Estimate of ${name}"]:not([role="dialog"] *)`
					)
					const layer = field?.closest('.label')?.getBoundingClientRect()
					const view = document
						.querySelector('.plan-scroller')!
						.getBoundingClientRect()
					const sheet = document
						.querySelector(`[role="dialog"][aria-label="${title}"]`)!
						.getBoundingClientRect()
					return layer
						? {
								above: layer.top - view.top,
								below: sheet.top - layer.bottom,
							}
						: null
				},
				task,
				title
			)
		await browser.waitUntil(
			async () => {
				const room = await measure()
				return room !== null && room.above >= 0 && room.below >= 0
			},
			{ timeoutMsg: `the layer of ${task} is not in sight` }
		)
		await expect(sheet).toBeDisplayed()
		const room = await measure()
		assert.ok(room && room.above >= 0 && room.below >= 0)
	}

	it('brings an added layer in sight, clear of the suggestions', async function () {
		const others = ['Email', 'Laundry', 'Stretch', 'Cooking', 'Reading']
		await obsidianPage.write(
			today.path,
			[...head(), ...tasks(), ...others.map((name) => `- [ ] ${name}`)].join(
				'\n'
			)
		)
		await browser.$('button*=suggestion').click()
		const add = browser.$('button[aria-label="Add Email"]')
		await expect(add).toBeDisplayed()
		await add.click()
		// 30 minutes: too thin for its field until the view zooms in.
		await expectClearOfSheet('Email', 'Suggestions')
		await browser.$('button[aria-label="Add Laundry"]').click()
		await expectClearOfSheet('Laundry', 'Suggestions')
	})

	it('brings a layer changed by a warning in sight, clear of the warnings', async function () {
		const goals = ['Email', 'Laundry', 'Stretch', 'Cooking']
		await obsidianPage.write(
			today.path,
			[
				...head(),
				...goals.flatMap((name) => [
					`- [ ] ${name}`,
					'      goal: 40m',
					'      estimate: 10m',
				]),
			].join('\n')
		)
		await browser.$('button*=warning').click()
		const fix = browser.$('button=Top up to 40m')
		await expect(fix).toBeDisplayed()
		await fix.click()
		await expect(browser.$('button*=warning')).toHaveText(
			expect.stringContaining('3 warnings')
		)
		await expectClearOfSheet('Email', 'Warnings')
	})

	it('writes the estimate typed in a suggestion only once it is added', async function () {
		const open = browser.$('button*=suggestion')
		const sheet = browser.$('[role="dialog"][aria-label="Suggestions"]')
		const field = browser.$('input[aria-label="Estimate of Groceries"]')
		const before = await taskLines()
		await open.click()
		await expect(sheet).toBeDisplayed()
		await field.click()
		await browser.keys('50m')
		await browser.keys('Tab')
		await expect(field).toHaveValue('50m')

		// A press outside closes the sheet, and forgets what was typed.
		await browser.$('.hourglass .cap').click()
		await expect(open).toHaveAttribute('aria-pressed', 'false')
		await expect(browser.$('.plan-room')).toHaveChildren(1)
		assert.deepStrictEqual(await taskLines(), before)

		await open.click()
		await expect(sheet).toBeDisplayed()
		await expect(field).toHaveValue('30m')
		await field.click()
		await browser.keys('50m')
		await expect(field).toHaveValue('50m')
		await browser.$('button[aria-label="Add Groceries"]').click()
		await waitForLines([...before, '      estimate: 50m'])
	})

	it('adds a suggestion on Enter in its estimate, once it can be read', async function () {
		const before = await taskLines()
		await browser.$('button*=suggestion').click()
		const field = browser.$('input[aria-label="Estimate of Groceries"]')
		await expect(field).toHaveValue('30m')
		await field.click()
		await browser.keys([...'soon', 'Enter'])
		// Refused: the estimate is back, and nothing was written.
		await expect(field).toHaveValue('30m')
		assert.deepStrictEqual(await taskLines(), before)

		await browser.execute(
			(el) => (el as unknown as HTMLInputElement).select(),
			await field.getElement()
		)
		await browser.keys([...'50m', 'Enter'])
		await waitForLines([...before, '      estimate: 50m'])
	})

	it('pulses an added layer in the bottom bulb when its estimate is used up', async function () {
		await obsidianPage.write(
			today.path,
			[
				...head(),
				'- [ ] Read papers',
				'      estimate: 2h',
				'- [ ] Groceries',
				`      clock: ${ago(240)} - ${ago(150)}`,
			].join('\n')
		)
		await browser.$('button*=suggestion').click()
		const add = browser.$('button[aria-label="Add Groceries"]')
		await expect(add).toBeDisplayed()
		await add.click()
		// An hour and a half spent, of the 30 minutes suggested.
		await browser.waitUntil(
			() =>
				browser.execute(() => {
					const neck = document
						.querySelector('.hourglass .collar')!
						.getBoundingClientRect().bottom
					const pulsing = document
						.getAnimations()
						.filter(({ id }) => id === 'task-time-tracker-pulse')
						.map(({ effect }) =>
							effect instanceof KeyframeEffect ? effect.target : null
						)
					return (
						pulsing.length === 1 &&
						(pulsing[0]?.getBoundingClientRect().top ?? 0) > neck
					)
				}),
			{ interval: 50, timeoutMsg: 'the layer did not pulse in the bottom bulb' }
		)
		await expect(
			browser.$('.hourglass').$('.amount*=1h 30m of 30m')
		).toBeDisplayed()
	})

	it('changes an estimate typed in its layer', async function () {
		const field = browser.$('input[aria-label="Estimate of Read papers"]')
		await expect(field).toHaveValue('2h')
		await field.click()
		await browser.keys('45m')
		await expect(field).toHaveValue('45m')
		await browser.keys('Enter')
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 45m',
			'- [ ] Groceries',
		])
	})

	it('shows the estimate a drag gives before it ends', async function () {
		const field = browser.$('input[aria-label="Estimate of Read papers"]')
		const edge = browser.$(
			'button[aria-label="Resize what is left of Read papers"]'
		)
		await expect(field).toHaveValue('2h')
		await browser
			.action('pointer')
			.move({ origin: edge })
			.down()
			.move({ origin: 'pointer', y: -12, duration: 100 })
			.perform(true)
		// How much 12 pixels are depends on the window: more than 2h anyway.
		await expect(field).toHaveValue(expect.stringMatching(/^2h\d+m$/))
		const shown = await field.getValue()
		assert.ok((await taskLines()).includes('      estimate: 2h'))

		await browser.action('pointer').up().perform()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			`      estimate: ${shown}`,
			'- [ ] Groceries',
		])
	})

	/** A finger lands on the edge of Read papers, rests, then moves up. */
	async function swipeEdge(rest: number, up: number) {
		const edge = browser.$(
			'button[aria-label="Resize what is left of Read papers"]'
		)
		await browser.execute(
			(el) =>
				(el as unknown as HTMLElement).scrollIntoView({ block: 'center' }),
			await edge.getElement()
		)
		await expect(edge).toBeDisplayedInViewport()
		await browser
			.action('pointer', { parameters: { pointerType: 'touch' } })
			.move({ origin: edge })
			.down()
			.pause(rest)
			.move({ origin: 'pointer', y: -up, duration: 200 })
			.up()
			.perform()
	}
	const scrolled = () =>
		browser.execute(
			() => document.querySelector('.plan-scroller')?.scrollTop ?? 0
		)

	it('scrolls when a finger swipes from the edge of a layer', async function () {
		const zoomIn = browser.$('button[aria-label="Zoom in"]')
		await zoomIn.click()
		await zoomIn.click()
		const lines = await taskLines()
		await swipeEdge(0, 0)
		const before = await scrolled()
		await swipeEdge(0, 60)
		await browser.waitUntil(async () => (await scrolled()) > before + 20, {
			timeoutMsg: 'the swipe did not scroll the hourglass',
		})
		await expect(
			browser.$('input[aria-label="Estimate of Read papers"]')
		).toHaveValue('2h')
		assert.deepStrictEqual(await taskLines(), lines)
	})

	it('drags the edge of a layer after a long press on a touch screen', async function () {
		const zoomIn = browser.$('button[aria-label="Zoom in"]')
		await zoomIn.click()
		await zoomIn.click()
		await swipeEdge(0, 0)
		const before = await scrolled()
		await swipeEdge(600, 60)
		const field = browser.$('input[aria-label="Estimate of Read papers"]')
		await expect(field).toHaveValue(
			expect.stringMatching(/^(2h\d+m|[3-9]h.*)$/)
		)
		const shown = await field.getValue()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			`      estimate: ${shown}`,
			'- [ ] Groceries',
		])
		assert.strictEqual(await scrolled(), before)
	})

	it('shows the hourglass and tips while it reads the notes', async function () {
		await holdNotes(today.path)
		try {
			const progress = browser.$('.plan-tab [role="progressbar"]')
			await expect(progress).toBeDisplayed()
			await expect(progress).toHaveText('Reading your notes…')
			await expect(browser.$('.plan-tab [aria-label="Tip"]')).toBeDisplayed()
			// The loader's last look: every facet is at its place in the glass.
			await browser.execute(() => {
				const frame = () => {
					const facets = document.querySelectorAll('.notes-loading .facet')
					if (facets.length === 0) return
					const last = facets[facets.length - 1]
					Reflect.set(window, 'lastFacet', last?.getAttribute('points'))
					requestAnimationFrame(frame)
				}
				frame()
			})
		} finally {
			await releaseNotes()
		}
		await expect(browser.$('.hourglass')).toBeDisplayed()
		assert.strictEqual(
			await browser.execute((): unknown => Reflect.get(window, 'lastFacet')),
			LAST_FACET
		)
	})

	it('names a 1-minute task of an 18-hour day once zoomed in', async function () {
		await obsidianPage.write(
			today.path,
			[
				'---',
				`day_start: ${isoDateTime(fromNow(-60))}`,
				`day_end: ${isoDateTime(fromNow(17 * 60))}`,
				'---',
				'- [ ] Water plants',
				'      estimate: 1m',
			].join('\n')
		)
		const zoomIn = browser.$('button[aria-label="Zoom in"]')
		await expect(browser.$('.plan-range')).toBeDisplayed()
		for (let press = 0; press < 40 && (await zoomIn.isEnabled()); press++) {
			await zoomIn.click()
		}
		await expect(zoomIn).toBeDisabled()
		const name = browser.$('.hourglass').$('span=Water plants')
		await expect(name).toExist()
		// Not WebDriver's own scrolling, which turns the wheel from the middle.
		await browser.execute(
			(el) =>
				(el as unknown as HTMLElement).scrollIntoView({ block: 'center' }),
			await name.getElement()
		)
		await expect(name).toBeDisplayedInViewport()
	})

	it('keeps its header on one row in a sidebar of the default width', async function () {
		const assertOneRow = async () => {
			const middles = await browser.execute(() =>
				// The time tracked shows only once the day is over.
				Array.from(
					document.querySelectorAll(
						'.plan-bounds, .plan-tracked, .plan-tools, .zoom-buttons'
					)
				).map((part) => {
					const rect = part.getBoundingClientRect()
					return rect.top + rect.height / 2
				})
			)
			assert.ok(
				Math.max(...middles) - Math.min(...middles) <= 1,
				`the parts are centered at ${middles.join(', ')}`
			)
		}
		await assertOneRow()
		// A moved end of day adds its Reset.
		await setEndOfDay(240)
		const reset = browser.$('button[aria-label="Reset the end of day"]')
		await expect(reset).toBeDisplayed()
		await assertOneRow()
		await reset.click()
		// The Reset is gone: only the start and end of day are left.
		await expect(browser.$('.plan-bounds')).toHaveChildren(1)
		await assertOneRow()
		await writeDayEnd(-10)
		await expect(browser.$('.hourglass .day-ended')).toHaveText(
			expect.stringMatching(/^Day ended \d\d:\d\d$/)
		)
		await assertOneRow()
	})

	it('fits the whole day again after zooming', async function () {
		const hourglass = browser.$('.hourglass')
		const fitted = await hourglass.getSize('height')
		const zoomIn = browser.$('button[aria-label="Zoom in"]')
		await zoomIn.click()
		await zoomIn.click()
		assert.ok((await hourglass.getSize('height')) > fitted)
		await browser.$('button[aria-label="Fit the day"]').click()
		await expect(hourglass).toHaveHeight(fitted)
	})

	it('compresses the time gone, free and left, for taller layers', async function () {
		const hourglass = browser.$('.hourglass')
		const gone = hourglass.$('.gone')
		const papers = hourglass.$(
			'.label.left-over:has([aria-label="Estimate of Read papers"])'
		)
		const compress = browser.$('button[aria-label="Compress empty space"]')
		const toScale = browser.$('button[aria-label="Show empty space to scale"]')
		const height = await hourglass.getSize('height')
		const before = await papers.getSize('height')
		await expect(gone).toHaveText(/^5h 0\dm gone$/)
		await expect(hourglass.$('.time-left')).toHaveText(/^(3h 00m|2h 59m) left$/)

		await compress.click()
		await expect(toScale).toBeDisplayed()
		await expect(gone).toHaveHeight(48)
		await expect(gone).toHaveText(/^5h 0\dm gone$/)
		await expect(hourglass.$('.time-left')).toHaveText(
			/^(3h 00m|2h 5[89]m) left$/
		)
		await expect(hourglass).toHaveHeight(height)
		const taller = await papers.getSize('height')
		await expect(hourglass.$('.free')).toHaveHeight(26)
		await expect(hourglass.$('.free')).toHaveText(/^(1h 00m|59m|58m) free$/)
		// Both bulbs held 8 hours: the same height now holds 7 in all, the hour
		// free left out, less the three rows.
		assert.ok(
			taller > 1.5 * before && taller < 2.3 * before + 1,
			`from ${before} to ${taller} pixels`
		)

		// The choice is kept with the view closed.
		await selectDailyViewTab('Tracker')
		await selectDailyViewTab('Plan')
		await expect(gone).toHaveHeight(48)
		await toScale.click()
		await expect(compress).toBeDisplayed()
		await expect(hourglass).toHaveHeight(height)
	})

	it('remembers the zoom and scroll of each note', async function () {
		const yesterday = dayNote(-1)
		await obsidianPage.write(
			yesterday.path,
			['- [x] Old task', '      clock: 09:00 - 10:00'].join('\n')
		)
		const hourglass = browser.$('.hourglass')
		const zoomIn = browser.$('button[aria-label="Zoom in"]')
		const zoomOut = browser.$('button[aria-label="Zoom out"]')
		const scrollTop = () =>
			browser.execute(
				() => document.querySelector('.plan-scroller')?.scrollTop ?? -1
			)
		const savedViews = () =>
			browser.executeObsidian(
				({ plugins }) => plugins.obsidianTaskTimeTracker.settings.planViews
			)
		const expectScroll = async (expected: number) => {
			await browser
				.waitUntil(async () => Math.abs((await scrollTop()) - expected) <= 1)
				.catch(() => undefined)
			const found = await scrollTop()
			assert.ok(
				Math.abs(found - expected) <= 1,
				`scrolled to ${found}, not ${expected}`
			)
		}
		const fitted = await hourglass.getSize('height')

		// Two steps of 1.25, then a scroll the zoom alone does not lead to.
		await zoomIn.click()
		await expect(zoomIn).toBeEnabled()
		await zoomIn.click()
		const zoomed = await hourglass.getSize('height')
		assert.ok(zoomed > fitted)
		await browser.execute(() => {
			document.querySelector('.plan-scroller')?.scrollTo(0, 40)
		})
		await expectScroll(40)

		// Left before the view is saved on its own: changing the note saves it.
		await browser.$('button[aria-label="Previous note"]').click()
		await expect(browser.$('.hourglass')).toHaveText(/Old task/)
		// A day over has no search nor bottom bar: more room than today, which
		// its whole hourglass fills without scrolling.
		await browser.waitUntil(
			() =>
				browser.execute(() => {
					const view = document.querySelector('.plan-scroller')
					return view !== null && view.scrollHeight <= view.clientHeight
				}),
			{ timeoutMsg: 'the day before did not open whole' }
		)
		// Opening a note is no choice of a view for it.
		const views = await savedViews()
		assert.deepStrictEqual(Object.keys(views), [today.path])
		assert.strictEqual(views[today.path]?.zoom, 1.25 ** 2)

		await browser.$('button[aria-label="Next note"]').click()
		await expect(hourglass).toHaveHeight(zoomed)
		await expectScroll(40)

		// Another tab in between removes the hourglass altogether.
		await selectDailyViewTab('Tracker')
		await selectDailyViewTab('Plan')
		await expect(hourglass).toHaveHeight(zoomed)
		await expectScroll(40)

		// Fit the day is remembered as well, over the zoom before it.
		await browser.$('button[aria-label="Fit the day"]').click()
		await expect(hourglass).toHaveHeight(fitted)
		await selectDailyViewTab('Tracker')
		await selectDailyViewTab('Plan')
		await expect(hourglass).toHaveHeight(fitted)
		await expect(zoomOut).toBeEnabled()
	})

	it('zooms with a two-finger pinch, around the fingers', async function () {
		// A layer of about 22 pixels, whatever the window: one line, its name a
		// span. The neck and the caps take 136 pixels, the bulbs 8 hours each.
		const hourglass = browser.$('.hourglass')
		const bulbHeight = async () =>
			((await hourglass.getSize('height')) - 136) / 2
		const minutes = Math.round((22 * 8 * 60) / (await bulbHeight()))
		await obsidianPage.write(
			today.path,
			[...head(), '- [ ] Read papers', `      estimate: ${minutes}m`].join('\n')
		)
		const small = hourglass.$('span=Read papers')
		await expect(small).toBeDisplayed()
		const boxOf = async (element: typeof small) =>
			browser.execute(
				(el) => {
					const rect = (el as unknown as HTMLElement).getBoundingClientRect()
					return {
						left: Math.round(rect.left),
						right: Math.round(rect.right),
						y: Math.round(rect.top + rect.height / 2),
					}
				},
				await element.getElement()
			)
		const from = await boxOf(small)
		// Measured with the note the pinch zooms: the view around the hourglass
		// may take another height with another note, as it did on CI, where the
		// tab bar lost a line with the plan's warning (2026-12-23).
		const bulb = await bulbHeight()

		// Both fingers land on the name, which the zoom replaces with the
		// taller layer's own: the pinch must outlive it.
		const spread = from.right - from.left - 10
		const finger = (x: number, move: number) =>
			browser
				.action('pointer', { parameters: { pointerType: 'touch' } })
				.move({ x, y: from.y })
				.down()
				.pause(50)
				.move({ x: x + move, y: from.y, duration: 300 })
				.up()
		// Twice as far apart, to the right: the name is by the left wall.
		await browser.actions([
			finger(from.left + 5, 0),
			finger(from.left + 5 + spread, spread),
		])

		await browser.waitUntil(
			async () =>
				Math.abs((await hourglass.getSize('height')) - 136 - 4 * bulb) <= 2,
			{ timeoutMsg: 'the bulbs did not double' }
		)
		const large = hourglass.$('div=Read papers')
		await expect(large).toBeDisplayed()
		// The layer stayed under the fingers, whatever its new text's place.
		const layer = await browser.execute(
			(el) => {
				const rect = (el as unknown as HTMLElement)
					.closest('.label')!
					.getBoundingClientRect()
				return { top: rect.top, bottom: rect.bottom }
			},
			await large.getElement()
		)
		assert.ok(
			Math.abs((layer.top + layer.bottom) / 2 - from.y) <= 2,
			`the layer went from ${from.y} to ${layer.top}–${layer.bottom}`
		)
	})

	it('tells the time spent against the estimate, and how far it missed', async function () {
		await obsidianPage.write(
			today.path,
			[
				...head(),
				'- [x] Write report',
				'      estimate: 1h',
				`      clock: ${ago(240)} - ${ago(150)}`,
				'- [x] Read papers',
				'      estimate: 2h',
				`      clock: ${ago(150)} - ${ago(60)}`,
			].join('\n')
		)
		const hourglass = browser.$('.hourglass')
		await expect(hourglass.$('.amount=1h 30m of 1h')).toBeDisplayed()
		await expect(hourglass.$('span=+30m')).toBeDisplayed()
		await expect(hourglass.$('.amount=1h 30m of 2h')).toBeDisplayed()
		await expect(hourglass.$('span=−30m')).toBeDisplayed()
		// In percent of the estimates, 1h and 2h; then back to minutes.
		await browser.$('button[aria-label="Show accuracy in percent"]').click()
		await expect(hourglass.$('span=+50%')).toBeDisplayed()
		await expect(hourglass.$('span=−25%')).toBeDisplayed()
		await browser.$('button[aria-label="Show accuracy in minutes"]').click()
		await expect(hourglass.$('span=+30m')).toBeDisplayed()
		await expect(hourglass.$('span=−30m')).toBeDisplayed()
		await expect(
			browser.$('button[aria-label="Show accuracy in percent"]')
		).toBeDisplayed()
		// The line is at 1h of the report's 1h 30m, two thirds of the width. The
		// papers' 1h 30m of 2h reach half of it.
		const gaps = await browser.execute(() =>
			Array.from(document.querySelectorAll('.hourglass .gap'))
				.map((gap) => {
					const { left, right } = gap.getBoundingClientRect()
					const glass = gap.closest('.glass')!.getBoundingClientRect()
					const part = (x: number) =>
						Math.round(((x - glass.left) / glass.width) * 100)
					return [part(left), part(right)]
				})
				.sort(([a = 0], [b = 0]) => a - b)
		)
		assert.deepEqual(gaps, [
			[50, 67],
			[67, 100],
		])
	})

	it('gives a badge to an estimate met to the minute, once the task is ticked', async function () {
		const note = (mark: string) =>
			[
				...head(),
				`- [${mark}] Write report`,
				'      estimate: 1h30m',
				`      clock: ${ago(240)} - ${ago(150)}`,
				'- [x] Read papers',
				'      estimate: 1h',
				`      clock: ${ago(150)} - ${ago(60)}`,
			].join('\n')
		const hourglass = browser.$('.hourglass')
		const badge = hourglass.$('[aria-label="Exact estimate"]')
		await obsidianPage.write(today.path, note(' '))
		await expect(hourglass.$('.amount=1h 30m of 1h30m')).toBeDisplayed()
		await expect(hourglass.$('span=+30m')).toBeDisplayed()
		// Still open, the report could take longer.
		assert.equal(await badge.isExisting(), false)

		await obsidianPage.write(today.path, note('x'))
		await expect(badge).toBeDisplayed()
		await badge.moveTo()
		await expect(browser.$('.tooltip')).toHaveText(
			'Exact estimate\nSpot on! The task took as long as you estimated.'
		)
		// The unit is that of the misses alone.
		await browser.$('button[aria-label="Show accuracy in percent"]').click()
		await expect(hourglass.$('span=+50%')).toBeDisplayed()
		await expect(badge).toBeDisplayed()
		await browser.$('button[aria-label="Show accuracy in minutes"]').click()
		await expect(hourglass.$('span=+30m')).toBeDisplayed()
	})

	it('tells which tasks ran alongside one, and marks the estimates', async function () {
		await obsidianPage.write(
			today.path,
			[
				...head(),
				'- [x] Podcast',
				'      estimate: 2h',
				`      clock: ${ago(240)} - ${ago(120)}`,
				'- [x] Write report',
				`      clock: ${ago(240)} - ${ago(150)}`,
				'- [x] Read papers',
				`      clock: ${ago(150)} - ${ago(120)}`,
			].join('\n')
		)
		const shared = browser.$('.hourglass').$('[aria-label="drawn as 1h 00m"]')
		await expect(shared).toHaveText('drawn as 1h 00m')
		await shared.moveTo()
		// All of its two hours were shared with one task: half are its height.
		await expect(browser.$('.tooltip')).toHaveText(
			[
				'Ran with 2 other tasks',
				'Time shared with other tasks is split between them',
				'Write report 1h 30m',
				'Read papers 30m',
			].join('\n')
		)
		await expect(
			browser.$('.hourglass').$('[aria-label="Estimate"]')
		).toBeDisplayed()
	})

	it('tells the time a layer is drawn as below its time once it has room', async function () {
		await obsidianPage.write(
			today.path,
			[
				...head(),
				'- [x] Podcast',
				'      estimate: 2h',
				`      clock: ${ago(240)} - ${ago(120)}`,
				'- [x] Write report',
				`      clock: ${ago(240)} - ${ago(60)}`,
			].join('\n')
		)
		// Wide enough for both times on one line, even where they need not be.
		const width = await setSidebarWidth(440)
		try {
			const hourglass = browser.$('.hourglass')
			const amount = hourglass.$('.amount=2h 00m of 2h')
			const drawn = hourglass.$('[aria-label="drawn as 1h 00m"]')
			await expect(amount).toBeDisplayed()
			await expect(drawn).toHaveText('drawn as 1h 00m')
			// Too thin for a line more: both times are side by side.
			assert.equal(await drawn.getLocation('y'), await amount.getLocation('y'))
			const zoomIn = browser.$('button[aria-label="Zoom in"]')
			for (let press = 0; press < 4; press++) await zoomIn.click()
			await expect(drawn).toHaveText('drawn as 1h 00m')
			await browser.waitUntil(
				async () =>
					(await drawn.getLocation('y')) > (await amount.getLocation('y')),
				{ timeoutMsg: 'the time drawn as did not go below the time spent' }
			)
			assert.equal(await drawn.getLocation('x'), await amount.getLocation('x'))
		} finally {
			await setSidebarWidth(width)
		}
	})

	it('sets the sand short of the estimate apart on dark colors too', async function () {
		const setColors = (colors: Record<string, string>) =>
			browser.executeObsidian(({ plugins }, colors) => {
				const plugin = plugins.obsidianTaskTimeTracker
				plugin.settings.taskColors = colors
				return plugin.saveSettings()
			}, colors)
		await setColors({ 'Read papers': '#101018', Podcast: '#e8d44d' })
		try {
			await obsidianPage.write(
				today.path,
				[
					...head(),
					'- [x] Read papers',
					'      estimate: 2h',
					`      clock: ${ago(240)} - ${ago(180)}`,
					'- [x] Podcast',
					'      estimate: 2h',
					`      clock: ${ago(180)} - ${ago(120)}`,
				].join('\n')
			)
			await expect(browser.$('.hourglass .dim')).toExist()
			/** Lightness of each dim part, by the color of its sand. */
			const lightness = await browser.execute(() =>
				Object.fromEntries(
					Array.from(
						document.querySelectorAll<HTMLElement>('.hourglass .dim')
					).map((dim) => [
						dim.parentElement!.style.getPropertyValue('--sand'),
						Number(
							/^lch\(([\d.]+)/.exec(getComputedStyle(dim).backgroundColor)?.[1]
						),
					])
				)
			)
			// #101018 has a lightness of 5, #e8d44d of 84.
			assert.ok(lightness['#101018']! > 20, JSON.stringify(lightness))
			assert.ok(lightness['#e8d44d']! < 60, JSON.stringify(lightness))
		} finally {
			await setColors({})
		}
	})

	it('shows the icon of a task’s tag beside its name', async function () {
		await browser.executeObsidian(({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.tagMappings = [{ tag: '#project', icon: 'lucide-star' }]
			return plugin.saveSettings()
		})
		await obsidianPage.write(
			today.path,
			[...head(), '- [ ] Read papers #project', '      estimate: 2h'].join('\n')
		)
		await expect(
			browser.$('.hourglass').$('div=Read papers').$('svg.lucide-star')
		).toBeDisplayed()
		await browser.executeObsidian(({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.tagMappings = []
			return plugin.saveSettings()
		})
	})

	it('names a running task without an estimate above the neck', async function () {
		await obsidianPage.write(
			today.path,
			[
				...head(),
				'- [ ] Read papers',
				'      estimate: 2h',
				'- [ ] Email',
				`      clock: ${ago(30)} - now`,
			].join('\n')
		)
		const name = browser.$('.hourglass .in-neck')
		await expect(name).toBeDisplayed()
		await expect(name).toHaveText('Email')
	})

	it('lets the sand of every running task fall, each in its strand', async function () {
		const report = '- [ ] Write report\n      estimate: 4h'
		const papers = '- [ ] Read papers\n      estimate: 4h'
		const email = '- [ ] Email'
		const started = `\n      clock: ${ago(90)} - now`
		await obsidianPage.write(
			today.path,
			[...head(), report + started, papers, email].join('\n')
		)
		const strands = () => browser.$$('.hourglass .stream').length
		await browser.waitUntil(async () => (await strands()) === 1, {
			timeoutMsg: 'not one strand',
		})

		await obsidianPage.write(
			today.path,
			[...head(), report + started, papers + started, email + started].join(
				'\n'
			)
		)
		await browser.waitUntil(async () => (await strands()) === 3, {
			timeoutMsg: 'not three strands',
		})
		// Email has no sand above: its name is over its own strand.
		const neck = browser.$('.hourglass .in-neck')
		await expect(neck).toHaveChildren(3)
		await expect(neck.$('div.label:nth-child(3)')).toHaveText('Email')
	})

	it('plans a task found in the search with its usual time', async function () {
		// The same weekday last week: 20 minutes on a task today's note lacks.
		await obsidianPage.write(
			dayNote(-7).path,
			['- [ ] Water plants #home', '      clock: 09:00 - 09:20'].join('\n')
		)
		const search = browser.$('input[aria-label="Task to plan"]')
		await search.click()
		await browser.keys('water')
		const option = browser.$('[role="option"][aria-selected="true"]')
		await expect(option).toHaveText(
			expect.stringMatching(/Water plants[\s\S]*usually 20m/)
		)
		await browser.keys('Enter')

		await expect(browser.$('.modal-title')).toHaveText('Plan Water plants')
		const field = browser.$('.modal input[type="text"]')
		await expect(field).toHaveValue('20m')
		await browser.keys('Enter')
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 2h',
			'- [ ] Groceries',
			'- [ ] Water plants #home',
			'      estimate: 20m',
		])
	})

	it('estimates a task from the command, adding it when the note lacks it', async function () {
		// The same weekday last week: 20 minutes on a task today's note lacks.
		await obsidianPage.write(
			dayNote(-7).path,
			['- [ ] Water plants #home', '      clock: 09:00 - 09:20'].join('\n')
		)
		const estimate = async (query: string, name: string, offered: string) => {
			await browser.executeObsidianCommand(
				'obsidian-task-time-tracker:estimate-task'
			)
			const picker = browser.$('.prompt')
			await expect(picker).toBeDisplayed()
			await browser.keys([...query])
			await expect(picker.$('.suggestion-item.is-selected')).toHaveText(
				expect.stringContaining(name)
			)
			await browser.keys('Enter')
			await expect(browser.$('.modal-title')).toHaveText(`Plan ${name}`)
			await expect(browser.$('.modal input[type="text"]')).toHaveValue(offered)
		}

		// The estimate it has, selected: typing replaces it.
		await estimate('papers', 'Read papers', '2h')
		await browser.keys([...'1h30', 'Enter'])
		const changed = [
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'      estimate: 1h30m',
			'- [ ] Groceries',
		]
		await waitForLines(changed)

		// Its usual time on the weekday, for a task of another note.
		await estimate('water', 'Water plants', '20m')
		await browser.keys('Enter')
		await waitForLines([
			...changed,
			'- [ ] Water plants #home',
			'      estimate: 20m',
		])
	})

	it('accepts every suggestion at once, in order, as one change', async function () {
		// The fixture's notes would count as history on their weekdays, and
		// suggest tasks of their own.
		for (const day of ['01', '02', '03']) {
			await obsidianPage.delete(`2026-08-${day}.md`)
		}
		await obsidianPage.write(
			dayNote(-7).path,
			['- [ ] Water plants #home', '      clock: 09:00 - 09:20'].join('\n')
		)
		const before = [
			'- [ ] Groceries',
			'- [ ] Stretch',
			'      goal: 15m',
			'- [x] Walk dog',
		]
		await obsidianPage.write(today.path, [...head(), ...before].join('\n'))

		const suggestions = browser.$('button*=suggestion')
		await expect(suggestions).toHaveText(
			expect.stringContaining('3 suggestions')
		)
		await suggestions.click()
		await expect(
			browser.$('[role="dialog"][aria-label="Suggestions"]')
		).toBeDisplayed()
		await browser.$('button=Accept all').click()
		await waitForLines([
			'- [ ] Groceries',
			'      estimate: 30m',
			'- [ ] Stretch',
			'      goal: 15m',
			'      estimate: 15m',
			'- [x] Walk dog',
			// Usual on this weekday: added with its tag and usual time.
			'- [ ] Water plants #home',
			'      estimate: 20m',
		])
		await expect(suggestions).toHaveText(
			expect.stringContaining('No suggestions')
		)

		await clickNoticeButton(noticeWith('Planned 3 tasks for 1h 05m'), 'Undo')
		await waitForLines(before)
	})

	it('ignores a suggestion until ignored ones are reset', async function () {
		await browser.$('button*=suggestion').click()
		const plan = browser.$('button[aria-label="Add Groceries"]')
		await expect(plan).toBeDisplayed()
		await browser.$('button[aria-label="Ignore Groceries"]').click()
		const reset = browser.$('button[aria-label="Reset ignored suggestions"]')
		await expect(reset).toHaveText('Reset')
		const line = browser.$('[role="group"][aria-label="Groceries"]')
		await expect(line).toHaveText(expect.stringContaining('ignored for today'))
		// Every button fits, even in the narrow sidebar.
		const overflow = await browser.execute(() => {
			const sheet = document.querySelector('[role="dialog"].plan-sheet')
			return sheet ? sheet.scrollWidth - sheet.clientWidth : null
		})
		assert.strictEqual(overflow, 0)
		await reset.click()
		await expect(plan).toBeDisplayed()
	})

	it('ignores a warning until ignored ones are reset', async function () {
		const toggle = browser.$('button*=warning')
		await expect(toggle).toHaveText(expect.stringContaining('1 warning'))
		await toggle.click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await expect(sheet).toBeDisplayed()
		const fix = sheet.$('button=Top up to 3h 00m')
		await expect(fix).toBeDisplayed()
		const ignore = sheet.$('button[aria-label^="Ignore: Write report"]')
		await expect(ignore).toBeDisplayed()
		// The cross in the card's top right corner, the fix in its bottom right.
		const corners = await browser.execute(
			(cross, fix) => {
				const card = cross.parentElement!.getBoundingClientRect()
				const { top, right } = cross.getBoundingClientRect()
				const button = fix.getBoundingClientRect()
				return [
					top - card.top,
					card.right - right,
					card.bottom - button.bottom,
					card.right - button.right,
				].map((gap) => gap >= 0 && gap <= 12)
			},
			await ignore.getElement(),
			await fix.getElement()
		)
		assert.deepStrictEqual(corners, [true, true, true, true])

		await ignore.click()
		const line = sheet.$('[role="group"]')
		await expect(line).toHaveText(expect.stringContaining('ignored for today'))
		await expect(toggle).toHaveText(expect.stringContaining('No warnings'))
		const reset = sheet.$('button[aria-label="Reset ignored warnings"]')
		await expect(reset).toHaveText('Reset')
		await reset.click()
		await expect(fix).toBeDisplayed()
		await expect(toggle).toHaveText(expect.stringContaining('1 warning'))
	})

	it('always ignores a suggestion, until it is shown again', async function () {
		const toggle = browser.$('button*=suggestion')
		await toggle.click()
		const sheet = browser.$('[role="dialog"][aria-label="Suggestions"]')
		const add = sheet.$('button[aria-label="Add Groceries"]')
		const ignore = sheet.$('button[aria-label="Ignore Groceries"]')
		const line = sheet.$('[role="group"][aria-label="Groceries"]')
		await expect(add).toBeDisplayed()
		await ignore.click()
		await expect(line).toHaveText(expect.stringContaining('ignored for today'))
		await line.$('button=Undo').click()
		await expect(add).toBeDisplayed()

		await ignore.click()
		await line.$('button*=Always').click()
		await expect(line).toHaveText(expect.stringContaining('always ignored'))
		const list = sheet.$('button*=Always ignored (1)')
		await expect(list).toHaveAttribute('aria-expanded', 'false')

		// The line goes with the sheet, the list stays to bring it back.
		await toggle.click()
		await toggle.click()
		await expect(list).toBeDisplayed()
		assert.strictEqual(await line.isExisting(), false)
		await list.click()
		await expect(list).toHaveAttribute('aria-expanded', 'true')
		await sheet.$('button[aria-label="Show again: Groceries"]').click()
		await expect(add).toBeDisplayed()
	})

	it('always ignores a warning, until it is shown again', async function () {
		const toggle = browser.$('button*=warning')
		await toggle.click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		const fix = sheet.$('button=Top up to 3h 00m')
		await expect(fix).toBeDisplayed()
		await sheet.$('button[aria-label^="Ignore: Write report"]').click()
		const label = 'Write report: daily goal not reached'
		const line = sheet.$(`[role="group"][aria-label="${label}"]`)
		await expect(line).toHaveText(expect.stringContaining('ignored for today'))
		await line.$('button*=Always').click()
		await expect(line).toHaveText(expect.stringContaining('always ignored'))
		await expect(toggle).toHaveText(expect.stringContaining('No warnings'))

		await toggle.click()
		await toggle.click()
		await expect(sheet.$('p')).toHaveText('No other warnings.')
		const list = sheet.$('button*=Always ignored (1)')
		await list.click()
		await expect(list).toHaveAttribute('aria-expanded', 'true')
		await sheet.$(`button[aria-label="Show again: ${label}"]`).click()
		await expect(fix).toBeDisplayed()
		await expect(toggle).toHaveText(expect.stringContaining('1 warning'))
	})

	it('explains the suggestions and warnings of an empty note', async function () {
		// The fixture's notes would suggest their own tasks on their weekdays.
		for (const day of ['01', '02', '03']) {
			await obsidianPage.delete(`2026-08-${day}.md`)
		}
		await obsidianPage.write(today.path, head().join('\n'))

		const suggestions = browser.$('button*=suggestion')
		await expect(suggestions).toHaveText(
			expect.stringContaining('No suggestions')
		)
		await suggestions.click()
		const suggestionSheet = browser.$(
			'[role="dialog"][aria-label="Suggestions"]'
		)
		await expect(suggestionSheet.$('p')).toHaveText('Nothing to suggest yet.')
		await suggestionSheet.$('[role="img"]').moveTo()
		await expect(browser.$('.tooltip')).toHaveText(
			'Suggestions are based on your goals, your tracking habits and the day of the week.'
		)

		await browser.$('button*=warning').click()
		const warningSheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await expect(warningSheet.$('p')).toHaveText('Nothing planned yet.')
		await warningSheet.$('[role="img"]').moveTo()
		await expect(
			browser.$('.tooltip*=Warnings tell you when your plan')
		).toBeDisplayed()
	})

	it('ignores a day over capacity for the day only', async function () {
		// 1h left for the 2h of Read papers.
		await writeDayEnd(60)
		await browser.$('button*=warning').click()
		const sheet = browser.$('[role="dialog"][aria-label="Warnings"]')
		await sheet.$('button[aria-label^="Ignore: Over capacity"]').click()
		const line = sheet.$('[role="group"][aria-label="Over capacity"]')
		await expect(line).toHaveText(expect.stringContaining('ignored for today'))
		assert.deepStrictEqual(
			await line.$$('button').map((button) => button.getText()),
			['Undo']
		)
	})

	it('removes an estimate from its layer’s menu', async function () {
		await browser
			.$('.hourglass')
			.$('div=Read papers')
			.click({ button: 'right' })
		const remove = browser.$('.menu-item*=Delete estimate')
		await expect(remove).toBeDisplayed()
		await remove.click()
		await waitForLines([
			'- [ ] Write report',
			'      goal: 3h',
			'      estimate: 2h30m',
			'- [ ] Read papers',
			'- [ ] Groceries',
		])
	})

	it('moves the end of day for the tab only', async function () {
		const written = await obsidianPage.read(today.path)
		const left = browser.$('.hourglass .time-left')
		await expect(left).toHaveText(expect.stringMatching(/^(3h 00m|2h 59m)/))
		await setEndOfDay(240)
		await expect(left).toHaveText(expect.stringMatching(/^(4h 00m|3h 59m)/))
		assert.strictEqual(await obsidianPage.read(today.path), written)

		const reset = browser.$('button[aria-label="Reset the end of day"]')
		await expect(reset).toBeDisplayed()
		await reset.click()
		await expect(left).toHaveText(expect.stringMatching(/^(3h 00m|2h 5[89]m)/))
	})

	it('undoes and redoes the end of day in the order of the other changes', async function () {
		const written = await obsidianPage.read(today.path)
		const left = browser.$('.hourglass .time-left')
		const undo = browser.$('button[aria-label^="Undo"]')
		const redo = browser.$('button[aria-label^="Redo"]')
		// Through the DOM: the notice of the undo before covers the buttons.
		const press = async (button: typeof undo) =>
			browser.execute((el) => el.click(), await button.getElement())
		await setEndOfDay(240)
		await expect(left).toHaveText(expect.stringMatching(/^(4h 00m|3h 59m)/))
		await expect(undo).toHaveAttribute(
			'aria-label',
			expect.stringMatching(/^Undo: end of day planned at \d\d:\d\d$/)
		)
		await chooseFromLayerMenu('Delete estimate')
		await expect(undo).toHaveAttribute(
			'aria-label',
			'Undo: estimate removed from "Read papers"'
		)
		await browser.$('button[aria-label="Reset the end of day"]').click()
		await expect(left).toHaveText(expect.stringMatching(/^(3h 00m|2h 5[89]m)/))
		await expect(undo).toHaveAttribute(
			'aria-label',
			'Undo: planned end of day reset'
		)

		await press(undo)
		await expect(left).toHaveText(expect.stringMatching(/^(4h 00m|3h 5[89]m)/))
		await press(undo)
		await waitForLines(tasks().filter((line) => !line.includes('clock:')))
		await expect(left).toHaveText(expect.stringMatching(/^(4h 00m|3h 5[89]m)/))
		await press(undo)
		await expect(left).toHaveText(expect.stringMatching(/^(3h 00m|2h 5[89]m)/))
		assert.strictEqual(await obsidianPage.read(today.path), written)

		await expect(redo).toHaveAttribute(
			'aria-label',
			expect.stringMatching(/^Redo: end of day planned at \d\d:\d\d$/)
		)
		await press(redo)
		await expect(left).toHaveText(expect.stringMatching(/^(4h 00m|3h 5[89]m)/))
	})

	it('remembers the end of day set in the tab until the note has one', async function () {
		const reset = browser.$('button[aria-label="Reset the end of day"]')
		const left = browser.$('.hourglass .time-left')
		await setEndOfDay(240)
		await expect(reset).toBeDisplayed()

		// The plugin starts again from its saved data, as with Obsidian.
		await obsidianPage.disablePlugin('obsidian-task-time-tracker')
		await obsidianPage.enablePlugin('obsidian-task-time-tracker')
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:open-plan-tab'
		)
		await expect(left).toHaveText(expect.stringMatching(/^(4h 00m|3h 59m)/))
		await expect(reset).toBeDisplayed()

		// An end of day written since is the day's own.
		await writeDayEnd(120)
		await expect(left).toHaveText(expect.stringMatching(/^(2h 00m|1h 59m)/))
		// The start and end of day, without the Reset.
		await expect(browser.$('.plan-bounds')).toHaveChildren(1)
	})

	it('keeps time flowing past an estimated end, until the note has one', async function () {
		await setEndOfDay(-10)
		await expect(browser.$('.hourglass .time-left')).toHaveText(
			expect.stringMatching(/^0m/)
		)
		// Five hours since the start of day, ten minutes past its estimated end.
		await expect(browser.$('.hourglass .gone')).toHaveText(
			expect.stringMatching(/^5h 0[0-2]m gone/)
		)
		await expect(browser.$('.hourglass .stream')).toExist()
		await expect(browser.$('button*=suggestion')).toBeDisplayed()

		await writeDayEnd(-5)
		await expect(browser.$('.hourglass .day-ended')).toHaveText(
			expect.stringMatching(/^Day ended \d\d:\d\d$/)
		)
		// The header, the hourglass and the button planning the next day: no
		// search, warnings nor suggestions.
		await expect(browser.$('.plan-tab')).toHaveChildren(3)
		await expect(browser.$('.plan-bar')).toHaveText('Plan tomorrow')
		// Ended for good: the times alone, no field nor Reset to move the end.
		await expect(browser.$('.plan-range')).toHaveChildren(1)
		await expect(browser.$('.plan-range strong')).toHaveText(ago(5))
	})

	it('lets untracked time flow while no clock runs', async function () {
		await obsidianPage.write(
			today.path,
			[...head(), '- [ ] Read papers', '      estimate: 2h'].join('\n')
		)
		await expect(browser.$('.hourglass .in-neck')).toHaveText('Untracked')
		await expect(browser.$('.hourglass .stream')).toExist()
	})

	it('reviews a day that is over', async function () {
		const past = dayNote(-1)
		await obsidianPage.write(
			past.path,
			[
				'---',
				`day_start: ${past.date}T09:00:00`,
				`day_end: ${past.date}T12:00:00`,
				'---',
				'- [x] Write report',
				'      estimate: 1h',
				'      clock: 09:00 - 11:00',
			].join('\n')
		)
		await obsidianPage.openFile(past.path)
		await expect(browser.$('.plan-tracked')).toHaveText(
			expect.stringMatching(/^2h 00m/)
		)
		const hourglass = browser.$('.hourglass')
		await expect(hourglass.$('div=Write report')).toBeDisplayed()
		// Everything planned is done: the neck stays open, the label above it.
		await expect(hourglass.$('.run-out .day-ended')).toHaveText(
			'Day ended 12:00'
		)
		// The sand keeps its heap, though nothing falls any more.
		await expect(hourglass.$('.slice[style*="clip-path"]')).toBeDisplayed()
		// 09:00 to 12:00 with two hours tracked.
		await expect(hourglass).toHaveText(
			expect.stringMatching(/Untracked\s*1h 00m/)
		)

		// Without an end in the note, the day runs until its last clock.
		const content = await obsidianPage.read(past.path)
		await obsidianPage.write(past.path, content.replace(/^day_end: .*\n/m, ''))
		await expect(browser.$('.plan-range strong')).toHaveText('11:00')
		await expect(browser.$('.plan-tracked')).toHaveText(
			expect.stringMatching(/^2h 00m/)
		)
	})

	it('closes the neck of a day that is over on the sand not done', async function () {
		const past = dayNote(-1)
		await obsidianPage.write(
			past.path,
			[
				'---',
				`day_start: ${past.date}T09:00:00`,
				`day_end: ${past.date}T17:00:00`,
				'---',
				'- [ ] Write report',
				'      estimate: 4h',
				'      clock: 09:00 - 11:00',
				'- [ ] Read papers',
				'      estimate: 1h',
			].join('\n')
		)
		await obsidianPage.openFile(past.path)
		const hourglass = browser.$('.hourglass')
		await expect(hourglass.$('.collar .day-ended')).toHaveText(
			'Day ended 17:00'
		)
		// 2h left of the report's 4h, and the hour of papers never started.
		await expect(hourglass.$('span=3h 00m not done')).toBeDisplayed()

		// Ticked, the tasks have nothing left to do: the neck opens.
		const content = await obsidianPage.read(past.path)
		await obsidianPage.write(past.path, content.replace(/- \[ \]/g, '- [x]'))
		await expect(hourglass.$('.run-out .day-ended')).toHaveText(
			'Day ended 17:00'
		)
	})

	it('tells how the estimate turned out once its task is ticked', async function () {
		await selectDailyViewTab('Tracker')
		await browser
			.$('input[aria-label="Done: stop and tick Write report"]')
			.click()
		// 2h10m, then half an hour: 2h40m for 2h30m, a minute more if one passed.
		const notice = noticeWith('longer than estimated')
		await expect(notice).toBeDisplayed()
		await expect(notice).toHaveText(
			expect.stringMatching(
				/^"Write report" took [78]% longer than estimated: 2h4[01]m of 2h30m\.$/
			)
		)
	})

	it('keeps the estimate label on its line, within the sidebar', async function () {
		const mark = browser.$('.hourglass').$('div=Estimate')
		const measure = async () => {
			await expect(mark).toBeDisplayed()
			return browser.execute(
				(el) => {
					const label = (el as unknown as HTMLElement).getBoundingClientRect()
					const line = document
						.querySelector('.hourglass .estimate-line')
						?.getBoundingClientRect()
					const view = document
						.querySelector('.plan-scroller')
						?.getBoundingClientRect()
					if (!line || !view) throw new Error('No estimate line')
					return {
						offCenter: Math.abs(
							(label.left + label.right) / 2 - (line.left + line.right) / 2
						),
						above: line.top - label.bottom,
						room: view.right - label.right,
					}
				},
				await mark.getElement()
			)
		}
		const normal = await measure()
		assert.ok(normal.offCenter <= 1.5, `${normal.offCenter}px off the line`)
		assert.ok(
			normal.above >= 2 && normal.above <= 8,
			`${normal.above}px above the line`
		)
		assert.ok(normal.room >= 0, `${-normal.room}px past the sidebar`)

		// Narrower than the hourglass can be: the label gives way, not cut.
		const setWidth = (width: string) =>
			browser.execute((value) => {
				const room = document.querySelector<HTMLElement>('.plan-room')
				if (room) room.style.width = value
			}, width)
		await setWidth('235px')
		await expect(browser.$('.plan-room')).toHaveWidth(235)
		await browser.waitUntil(async () => (await measure()).room >= 0, {
			timeoutMsg: 'The label is past the narrow view',
		})
		await setWidth('')
	})
})
