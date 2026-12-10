import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { openDailyView } from './support/dailyView'
import { openSettings, settingItem } from './support/settings'
import { resetVault } from './support/vault'

/**
 * Weekly goals in the Goals tab, on two notes of the week of Monday
 * 17 August 2026: the card's day field and the week's total, the day's
 * result kept on the daily line, handed to the weekly one when the daily
 * goal goes, and a weekly goal added with the Per choice. Each test asserts
 * the exact note written.
 */

const monday = '2026-08-17.md'
const wednesday = '2026-08-19.md'
const week = `week of ${new Date(2026, 7, 17).toLocaleDateString(undefined, {
	day: 'numeric',
	month: 'short',
})}`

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

async function topModal() {
	await browser.waitUntil(
		async () => (await browser.$$('.modal-container').getElements()).length > 0
	)
	const containers = await browser.$$('.modal-container').getElements()
	return containers[containers.length - 1]!.$('.modal')
}

async function closeSettings(mainWindow: string) {
	await browser.switchToWindow(mainWindow)
	await browser.executeObsidian(({ app }) => {
		const setting = Reflect.get(app, 'setting') as { close(): void }
		setting.close()
	})
	await browser.waitUntil(
		async () => (await browser.getWindowHandles()).length === 1
	)
}

const weekly = `Run · distance (${week})`
const card = (name: string) =>
	browser.$(`[role="listitem"][aria-label="${name}"]`)
const field = (label: string) => browser.$(`input[aria-label="${label}"]`)

describe('period goals', function () {
	beforeEach(async function () {
		await resetVault()
	})

	async function openWednesday(lines: string[]): Promise<string> {
		await writeNote(monday, [
			'- [x] Run',
			'      [goal::distance 12/30 km @week]',
		])
		const content = await writeNote(wednesday, lines)
		await obsidianPage.openFile(wednesday)
		await openDailyView('Goals')
		return content
	}

	it("steps the day's result on the daily line, the week adding it up", async function () {
		const content = await openWednesday([
			'- [x] Run',
			'      [goal::distance 10/5 km]',
			'      [goal::distance /30 km @week]',
		])
		await expect(card(weekly)).toBeDisplayed()
		await expect(card(weekly).$('.title')).toHaveText(`distance · ${week}`)
		// The day's 10 in the field, the week's 12 + 10 beside it.
		await expect(field(`Result of ${weekly}`)).toHaveValue('10')
		await expect(card(weekly).$('.period-total')).toHaveText('· week 22')

		await card(weekly).$(`button[aria-label="Increase ${weekly}"]`).click()
		const written = await waitForChange(wednesday, content)
		assert.deepStrictEqual(written.split('\n'), [
			'- [x] Run',
			'      [goal::distance 11/5 km]',
			'      [goal::distance /30 km @week]',
			'',
		])
		await expect(field(`Result of ${weekly}`)).toHaveValue('11')
		await expect(card(weekly).$('.period-total')).toHaveText('· week 23')
		await expect(field('Result of Run · distance')).toHaveValue('11')
	})

	it("hands the day's result to the weekly line when the daily goal goes", async function () {
		const content = await openWednesday([
			'- [x] Run',
			'      [goal::distance 10/5 km]',
			'      [goal::distance /30 km @week]',
		])
		await card('Run · distance')
			.$('button[aria-label="Actions for Run · distance"]')
			.click()
		const deleteItem = browser.$(
			'.menu-item-title=Delete goal (this note only)'
		)
		await expect(deleteItem).toBeDisplayed()
		await deleteItem.click()

		const written = await waitForChange(wednesday, content)
		assert.deepStrictEqual(written.split('\n'), [
			'- [x] Run',
			'      [goal::distance 10/30 km @week]',
			'',
		])
		await expect(field(`Result of ${weekly}`)).toHaveValue('10')
		await expect(card(weekly).$('.period-total')).toHaveText('· week 22')
	})

	it('adds a weekly time goal beside the daily one with the Per choice', async function () {
		const content = await openWednesday(['- [x] Run', '      [goal::30m]'])
		await browser.$('button=Add goal').click()
		const taskPicker = browser.$('.prompt')
		await expect(taskPicker.$('input')).toHaveAttribute(
			'placeholder',
			'Set a goal for which task?'
		)
		await browser.keys([...'Run'])
		await expect(
			taskPicker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Run'))
		await browser.keys('Enter')
		await expect(
			browser.$('.prompt input[placeholder^="Which goal for Run?"]')
		).toBeDisplayed()
		await browser.keys([...'Time'])
		await expect(browser.$('.prompt .suggestion-item.is-selected')).toHaveText(
			expect.stringContaining('Time')
		)
		await browser.keys('Enter')

		const prompt = await topModal()
		await expect(prompt.$('.modal-title')).toHaveText('Time goal for Run')
		const per = prompt.$('select')
		await expect(per).toHaveValue('day')
		await per.selectByVisibleText('Week')
		await expect(per).toHaveValue('week')
		await prompt.$('input[type="text"]').setValue('3h')
		await expect(prompt.$('input[type="text"]')).toHaveValue('3h')
		await prompt.$('button=OK').click()

		const written = await waitForChange(wednesday, content)
		assert.deepStrictEqual(written.split('\n'), [
			'- [x] Run',
			'      [goal::30m]',
			'      [goal::3h @week]',
			'',
		])
		await expect(card(`Run · time (${week})`)).toBeDisplayed()
	})

	it("shows one tracker bar per metric, the day's, telling the week in its tooltip", async function () {
		await writeNote(monday, [
			'- [x] Run',
			'      [goal::distance 12/30 km @week]',
		])
		await writeNote(wednesday, [
			'- [x] Run',
			'      [goal::distance 10/5 km]',
			'      [goal::distance /30 km @week]',
		])
		await obsidianPage.openFile(wednesday)
		await openDailyView('Tracker')
		const bars = browser.$('ul[aria-label="Goals"]')
		await expect(bars).toHaveChildren(1)
		// 12 on Monday and 10 on Wednesday make the week's 22.
		await expect(
			bars.$(
				'button[aria-label="🎯 distance · 10 / 5 km · 100% · this week 22 / 30 km"]'
			)
		).toBeDisplayed()
	})

	it('regroups the week when its first day changes in the settings', async function () {
		// Sunday the 16th belongs to the week of Monday the 10th, or starts the week of Wednesday the 19th.
		await writeNote('2026-08-16.md', [
			'- [x] Run',
			'      [goal::distance 5/30 km @week]',
		])
		await openWednesday(['- [x] Run', '      [goal::distance 10/30 km @week]'])
		await expect(card(weekly).$('.period-total')).toHaveText('· week 22')

		const mainWindow = await browser.getWindowHandle()
		await openSettings()
		const firstDay = settingItem('First day of the week').$('select')
		await expect(firstDay).toHaveValue('monday')
		await firstDay.selectByVisibleText('Sunday')
		await expect(firstDay).toHaveValue('sunday')
		await closeSettings(mainWindow)

		const sundayWeek = `Run · distance (week of ${new Date(2026, 7, 16).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })})`
		// 5 on Sunday, 12 on Monday and 10 today.
		await expect(card(sundayWeek).$('.period-total')).toHaveText('· week 27')

		await openSettings()
		await settingItem('First day of the week')
			.$('select')
			.selectByVisibleText('Monday')
		await expect(settingItem('First day of the week').$('select')).toHaveValue(
			'monday'
		)
		await closeSettings(mainWindow)
	})

	it('groups the goals by period, each heading counting those reached', async function () {
		await openWednesday([
			'- [x] Run',
			'      [goal::distance 10/5 km]',
			'      [goal::distance /30 km @week]',
		])
		const groupBy = browser.$('select[aria-label="Group goals by"]')
		await groupBy.selectByVisibleText('Period')
		await expect(groupBy).toHaveValue('period')
		const titles = browser.$$('h3.group-title')
		await expect(titles[0]).toHaveText('That day · 1 of 1 reached')
		await expect(titles[1]).toHaveText(
			`${week.charAt(0).toUpperCase()}${week.slice(1)} · 0 of 1 reached`
		)
		await groupBy.selectByAttribute('value', 'task')
		await expect(groupBy).toHaveValue('task')
	})
})
